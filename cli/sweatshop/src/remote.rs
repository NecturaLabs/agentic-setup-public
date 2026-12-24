//! Following other computers: this program sends itself over SSH and listens to what it says there.

use crate::config::Remote;
use crate::estimate::Estimate;
use crate::floor::LOST;
use crate::limits::Limit;
use crate::machine::Agent;
use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::io::{self, BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

/// One line of a collector.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Word {
    /// The time there.
    pub now: f64,
    /// Everyone at work there.
    pub agents: Vec<Agent>,
    /// What is used of the harnesses' limits there.
    #[serde(default)]
    pub limits: Vec<Limit>,
    /// What was said there of whole projects.
    #[serde(default)]
    pub estimates: Vec<Estimate>,
}

/// How the following of a computer ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Ended {
    /// The connection broke or fell silent, so another try may go well.
    Broken,
    /// The program cannot run there.
    CannotStart,
}

/// What this program's own part there exits with when it cannot run, and what a shell exits with for
/// a program that is missing or not to be run.
const CANNOT_START: [i32; 4] = [64, 65, 126, 127];
/// The first word may take this long: the connection is made and the program sent before it.
const FIRST: Duration = Duration::from_secs(90);

/// What runs there without a copy of its own: it takes this program from its input into a temporary
/// file, which is deleted however it ends. The question comes first, since `head` may read too far.
fn receiver(size: usize) -> String {
    let same = same_kind();
    // No single quote and no backslash in here: the whole of it is one quoted word, for any login shell.
    let script = format!(
        "[ \"$(uname -sm)\" = \"{same}\" ] || {{ echo \"agent-sweatshop: that computer is not {same}: \
         install agent-sweatshop there and name it as its program\" >&2; exit 64; }}; \
         IFS= read -r asked || exit 1; f=$(mktemp) || exit 1; \
         trap \"rm -f $f\" EXIT; trap \"exit 1\" HUP INT TERM; \
         head -c {size} >\"$f\"; [ \"$(wc -c <\"$f\")\" -eq {size} ] || exit 1; \
         chmod 700 \"$f\" && \"$f\" --version >/dev/null || {{ echo \"agent-sweatshop: a copy of this program \
         does not run there: install it there and name it as its program\" >&2; exit 65; }}; \
         printf %s \"$asked\" | nice -n 10 \"$f\" collect --asked --passing-through"
    );
    format!("exec sh -c '{script}'")
}

/// This program, also when its file was replaced since it started.
fn own_program() -> io::Result<Vec<u8>> {
    let own = if cfg!(target_os = "linux") {
        PathBuf::from("/proc/self/exe")
    } else {
        std::env::current_exe()?
    };
    std::fs::read(own)
}

/// This system and processor as `uname -sm` calls them.
const fn same_kind() -> &'static str {
    if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        "Linux x86_64"
    } else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
        "Linux aarch64"
    } else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        "Darwin arm64"
    } else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        "Darwin x86_64"
    } else {
        "of the same kind" // no uname says this, so it asks for an installed copy
    }
}

/// `~/…` and `$HOME/…` at the start of a word, since no shell reads the words.
fn at_home(word: &str) -> OsString {
    let tail = word
        .strip_prefix("~/")
        .or_else(|| word.strip_prefix("$HOME/"));
    let home = std::env::home_dir().unwrap_or_default();
    tail.map_or_else(|| PathBuf::from(word), |tail| home.join(tail))
        .into()
}

/// Every connection that is open, so that none outlives this program.
static LINES: Mutex<Vec<Child>> = Mutex::new(Vec::new());

fn lines() -> MutexGuard<'static, Vec<Child>> {
    LINES.lock().unwrap_or_else(PoisonError::into_inner)
}

fn end(mut child: Child) -> Option<i32> {
    // It may have ended by itself; either way nothing is left to do about an error here.
    drop(child.kill());
    child.wait().ok()?.code()
}

/// End every connection.
pub fn hang_up() {
    let all = std::mem::take(&mut *lines());
    for child in all {
        end(child);
    }
}

/// Follow one computer until the connection ends or falls silent, and say how and why it ended.
/// `asked` is one line of JSON.
pub fn follow(remote: &Remote, asked: &str, hear: impl FnMut(Word)) -> (Ended, String) {
    match call(remote, asked) {
        Ok((pid, output)) => listen(pid, output, hear),
        Err(error) => (Ended::Broken, error.to_string()),
    }
}

/// Reach the computer and start the program there.
fn call(remote: &Remote, asked: &str) -> io::Result<(u32, ChildStdout)> {
    let (command, program) = if let Some(installed) = &remote.program {
        (format!("{installed} collect --asked"), Vec::new())
    } else {
        let program = own_program()?;
        (receiver(program.len()), program)
    };
    let mut words = remote.ssh.iter().map(|word| at_home(word));
    let ssh = words
        .next()
        .ok_or_else(|| io::Error::other("no command to reach it"))?;
    let mut child = Command::new(ssh)
        .args(words)
        .arg(command)
        .envs(&remote.env)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()?;
    let (pid, input, output) = (child.id(), child.stdin.take(), child.stdout.take());
    lines().push(child);
    if let Some(mut input) = input {
        let asked = format!("{asked}\n");
        // A computer that hangs takes nothing, and whoever listens to it gives up in time. One that
        // refuses hangs up early, and its exit code says why.
        thread::spawn(move || {
            drop(
                input
                    .write_all(asked.as_bytes())
                    .and_then(|()| input.write_all(&program)),
            );
        });
    }
    let output = output.ok_or_else(|| io::Error::other("it says nothing"))?;
    Ok((pid, output))
}

fn listen(pid: u32, output: ChildStdout, mut hear: impl FnMut(Word)) -> (Ended, String) {
    let (tell, told) = mpsc::channel();
    thread::spawn(move || {
        for said in BufReader::new(output).lines() {
            let Ok(said) = said else { return };
            // A login message there is no word from the collector.
            if let Ok(word) = serde_json::from_str::<Word>(&said)
                && tell.send(word).is_err()
            {
                return;
            }
        }
    });
    let mut most = FIRST;
    let is_silent = loop {
        match told.recv_timeout(most) {
            Ok(word) => {
                most = Duration::from_secs_f64(LOST);
                hear(word);
            }
            Err(error) => break error == RecvTimeoutError::Timeout,
        }
    };
    let child = lines().extract_if(.., |child| child.id() == pid).next();
    let code = child.and_then(|mut child| {
        if !is_silent {
            // Its output ended, so it is about to end as well, with a code that says why.
            for _ in 0..20 {
                if let Ok(Some(status)) = child.try_wait() {
                    return status.code();
                }
                thread::sleep(Duration::from_millis(100));
            }
        }
        end(child)
    });
    match code {
        _ if is_silent => (Ended::Broken, "it fell silent".to_owned()),
        Some(code) if CANNOT_START.contains(&code) => (
            Ended::CannotStart,
            format!("the program cannot run there (exit code {code})"),
        ),
        _ => (Ended::Broken, "the connection ended".to_owned()),
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn the_receiver_leaves_nothing_behind() {
        let folder = tempfile::tempdir().unwrap();
        let run = |size: usize, sent: &str| {
            let mut child = Command::new("sh")
                .args(["-c", &receiver(size)])
                .env("TMPDIR", folder.path())
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            child
                .stdin
                .take()
                .unwrap()
                .write_all(sent.as_bytes())
                .unwrap();
            let done = child.wait_with_output().unwrap();
            assert_eq!(std::fs::read_dir(folder.path()).unwrap().count(), 0);
            (done.status.code(), String::from_utf8(done.stdout).unwrap())
        };
        // A stand-in for the program, which says what it was asked.
        let good = "#!/bin/sh\n[ \"$1\" = --version ] || cat\n";
        let asked = r#"{"agents":[{"job":"It's \"quoted\""}]}"#;
        assert_eq!(
            run(good.len(), &format!("{asked}\n{good}")),
            (Some(0), asked.to_owned())
        );
        let bad = "#!/nowhere/sh\n";
        assert_eq!(run(bad.len(), &format!("{{}}\n{bad}")).0, Some(65));
        assert_eq!(run(good.len() + 9, &format!("{{}}\n{good}")).0, Some(1)); // cut off on its way
    }
}
