//! Following other computers: this program sends itself over SSH and listens to what it says there.

use crate::config::Remote;
use crate::limits::Limit;
use crate::machine::Agent;
use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::io::{self, BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};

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
}

/// What runs there without a copy of its own: it takes this program from its input into a temporary
/// file, which the program deletes as soon as it runs. Nothing stays behind.
fn receiver(size: usize) -> String {
    let same = same_kind();
    format!(
        "[ \"$(uname -sm)\" = \"{same}\" ] || {{ echo 'agent-sweatshop: that computer is not {same}: \
         install agent-sweatshop there and name it as its program' >&2; exit 64; }}; \
         f=$(mktemp) && head -c {size} >\"$f\" && chmod 700 \"$f\" && \
         exec nice -n 10 \"$f\" collect --asked --passing-through"
    )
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

/// The SSH process, stopped when it goes out of scope.
#[derive(Debug)]
struct Line(Child);

impl Drop for Line {
    fn drop(&mut self) {
        // It may have ended by itself; either way nothing is left to do about an error here.
        drop(self.0.kill());
        drop(self.0.wait());
    }
}

/// Follow one computer until the connection ends. `asked` is one line of JSON.
pub fn follow(remote: &Remote, asked: &str, mut hear: impl FnMut(Word)) -> io::Result<()> {
    let (command, program) = if let Some(installed) = &remote.program {
        (format!("{installed} collect --asked"), Vec::new())
    } else {
        let program = std::fs::read(std::env::current_exe()?)?;
        (receiver(program.len()), program)
    };
    let mut words = remote.ssh.iter().map(|word| at_home(word));
    let ssh = words
        .next()
        .ok_or_else(|| io::Error::other("no command to reach it"))?;
    let child = Command::new(ssh)
        .args(words)
        .arg(command)
        .envs(&remote.env)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()?;
    let mut line = Line(child);
    if let Some(mut input) = line.0.stdin.take() {
        input.write_all(&program)?;
        input.write_all(asked.as_bytes())?;
        input.write_all(b"\n")?;
    }
    let output = line
        .0
        .stdout
        .take()
        .ok_or_else(|| io::Error::other("it says nothing"))?;
    for said in BufReader::new(output).lines() {
        // A login message there is no word from the collector.
        if let Ok(word) = serde_json::from_str(&said?) {
            hear(word);
        }
    }
    Err(io::Error::other("the connection ended"))
}
