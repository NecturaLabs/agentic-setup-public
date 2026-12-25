//! Running in the background, and asking the one that runs.

use crate::floor::Snapshot;
use serde_json::{Value, json};
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::Duration;

/// Variables that the service needs from the shell that starts it.
const PASSED: [&str; 6] = [
    "AGENT_SWEATSHOP_CONFIG",
    "XDG_CONFIG_HOME",
    "CLAUDE_CONFIG_DIR",
    "CODEX_HOME",
    "XDG_STATE_HOME",
    "SSH_AUTH_SOCK",
];
const PATIENCE: Duration = Duration::from_secs(3);
const STEP: Duration = Duration::from_millis(100);
/// The header of this program's own requests. A website cannot send it: the browser would ask this
/// server first, and gets no leave.
pub const OWN: &str = "X-Agent-Sweatshop";

/// Say something in the service's log.
pub fn note(words: &str) {
    // A log that cannot be written is no reason to stop.
    drop(writeln!(io::stderr(), "{words}"));
}

/// The state of the sweatshop that answers on `port`, if one does.
pub fn ask(port: u16) -> Option<Snapshot> {
    serde_json::from_value(told(port)?).ok()
}

/// Whether a sweatshop answers on `port`, of this version or any other.
pub fn is_running(port: u16) -> bool {
    told(port).is_some()
}

fn told(port: u16) -> Option<Value> {
    let reply = request(port, "GET", "/state").ok()?;
    let state: Value = serde_json::from_str(reply.split_once("\r\n\r\n")?.1).ok()?;
    (state["app"] == "agent-sweatshop").then_some(state)
}

fn request(port: u16, method: &str, path: &str) -> io::Result<String> {
    let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port))?;
    stream.set_read_timeout(Some(PATIENCE))?;
    write!(
        stream,
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{OWN}: 1\r\n\r\n"
    )?;
    let mut reply = String::new();
    stream.read_to_string(&mut reply)?;
    Ok(reply)
}

/// What a hook at the start of a session answers, in the form that Claude Code documents.
pub fn reminder() -> Value {
    json!({ "hookSpecificOutput": {
        "hookEventName": "SessionStart",
        "additionalContext": "The agents' sweatshop is running, so your person follows your progress on its page. \
            Keep your tasks as Markdown tick boxes, `- [ ]` and `- [x]`, in `checklist.md` in your session's scratchpad \
            folder: one short line in plain words for each task, ticked as soon as it is done. A to-do tool of your \
            harness does as well. Without either, the page shows 0 of ? for you. If you write a progress file for the \
            sweatshop (`done`, `of`, `now`), also name your tasks in it, as the lists `did` and `next`. \
            If you lead the work on this project, also tell how long all of it takes yet, not only your tasks: count its \
            open work (issues, plan, checklists), take the pace from its commits, as the estimate-time skill does, and run \
            `agent-sweatshop estimate --done 34 --of 120 --hours 6-9 --basis \"5 issues an hour since Monday\"` in its \
            folder, now and again whenever the figures have moved. Never guess: without a measured pace leave it out.",
    }})
}

/// The address of some projects, or of all of them.
pub fn address(port: u16, projects: &[String]) -> String {
    let mut address = format!("http://127.0.0.1:{port}/");
    for (place, project) in projects.iter().enumerate() {
        address.push_str(if place == 0 { "?project=" } else { "&project=" });
        address.push_str(&crate::encoded(project));
    }
    address
}

/// Start it in the background, and wait until it answers.
pub fn start(port: u16) -> io::Result<()> {
    if is_running(port) {
        return Ok(());
    }
    // Found out here, since what starts in the background can tell nobody.
    if let Err(error) = TcpListener::bind((Ipv4Addr::LOCALHOST, port)) {
        return Err(io::Error::new(
            error.kind(),
            format!("port {port} is not free ({error}); choose another with --port"),
        ));
    }
    let own = if as_unit(port)? {
        None
    } else {
        Some(detached(port)?)
    };
    for _ in 0..50 {
        if is_running(port) {
            return Ok(());
        }
        thread::sleep(STEP);
    }
    // Nothing of it may come up later, unasked.
    if let Some(mut child) = own {
        child.kill()?;
        child.wait()?;
    } else {
        end_unit(port);
    }
    let words =
        format!("nothing answers on port {port}; `agent-sweatshop serve --port {port}` says why");
    Err(io::Error::other(words))
}

fn unit(port: u16) -> String {
    format!("agent-sweatshop-{port}.service")
}

/// End the service that systemd keeps for this port, also one that waits to be started again; false without one.
fn end_unit(port: u16) -> bool {
    if !cfg!(target_os = "linux") {
        return false;
    }
    let systemd = |words: &[&str]| {
        let mut command = Command::new("systemctl");
        command.arg("--user").args(words).arg(unit(port));
        command.stderr(Stdio::null()).output()
    };
    let state = systemd(&["show", "--property=ActiveState", "--value"]);
    let state = state.map(|told| String::from_utf8_lossy(&told.stdout).trim().to_owned());
    if !state.is_ok_and(|state| ["active", "activating", "reloading"].contains(&state.as_str())) {
        return false;
    }
    systemd(&["stop"]).is_ok_and(|done| done.status.success())
}

/// Where systemd runs a person's services, one of them: it outlives the terminal or app that asked,
/// and comes back after a crash. False where there is none.
fn as_unit(port: u16) -> io::Result<bool> {
    if !cfg!(target_os = "linux") {
        return Ok(false);
    }
    let mut command = Command::new("systemd-run");
    command.args([
        "--user",
        "--quiet",
        "--collect",
        "--description=The agents' sweatshop, a local live page",
    ]);
    command.args([
        "--property=Restart=on-failure",
        // What it says itself with this code, such as a taken port, does not mend by trying again.
        "--property=RestartPreventExitStatus=1",
        "--property=RestartSec=2",
        "--property=Nice=10",
    ]);
    command.arg(format!("--unit={}", unit(port)));
    for name in PASSED {
        if let Ok(value) = std::env::var(name) {
            command.arg(format!("--setenv={name}={value}"));
        }
    }
    command
        .arg("--")
        .arg(std::env::current_exe()?)
        .args(["serve", "--port", &port.to_string()]);
    Ok(command
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success()))
}

/// Anywhere else, a process of its own that the end of this terminal does not reach.
fn detached(port: u16) -> io::Result<Child> {
    let mut command = Command::new(std::env::current_exe()?);
    command.args(["serve", "--port", &port.to_string()]);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    #[cfg(windows)]
    {
        /// `CREATE_NO_WINDOW` and `CREATE_NEW_PROCESS_GROUP`, from Windows' process creation flags.
        const APART: u32 = 0x0800_0000 | 0x0000_0200;
        std::os::windows::process::CommandExt::creation_flags(&mut command, APART);
    }
    command.spawn()
}

/// Ask it to end, and wait until it has; false when none ran.
pub fn stop(port: u16) -> io::Result<bool> {
    if !is_running(port) {
        return Ok(end_unit(port));
    }
    // It can be gone before its answer has been read, so only the port tells whether it has ended.
    let asked = request(port, "POST", "/stop");
    for _ in 0..50 {
        if TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err() {
            return Ok(true);
        }
        thread::sleep(STEP);
    }
    asked?;
    Err(io::Error::other(format!(
        "the sweatshop on port {port} does not end"
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_names_its_projects() {
        assert_eq!(address(8799, &[]), "http://127.0.0.1:8799/");
        let projects = ["my app".to_owned(), "b&c".to_owned()];
        assert_eq!(
            address(1, &projects),
            "http://127.0.0.1:1/?project=my%20app&project=b%26c"
        );
    }
}
