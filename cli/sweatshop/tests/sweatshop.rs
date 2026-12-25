//! The program as people use it: a real server, real files that grow, and a client that listens.

use serde_json::{Value, json};
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Output, Stdio};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tempfile::TempDir;

/// How long a test waits for what must happen.
const PATIENCE: Duration = Duration::from_secs(20);

/// A computer of its own: a home with nothing in it but what a test writes.
struct Home {
    folder: TempDir,
    port: u16,
    server: Option<Child>,
    _claim: TcpListener,
}

impl Home {
    fn new() -> Self {
        // Below the ports that a system gives out by itself, which may go to another test's connection. The port after
        // it stays taken as long as this home lives, so that no other test, of this run or another one, comes to the
        // same. Nothing listens at the port itself to try it: a program that another test starts at that moment has a
        // copy of every open socket for an instant, and would keep it taken.
        let first = std::process::id() % 5000;
        let (port, claim) = (0..5000)
            .find_map(|more| {
                let port = u16::try_from(20_000 + (first + more) % 5000 * 2).unwrap();
                let claim = TcpListener::bind((Ipv4Addr::LOCALHOST, port + 1)).ok()?;
                let is_free = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err();
                is_free.then_some((port, claim))
            })
            .expect("a free port");
        Self {
            folder: tempfile::tempdir().unwrap(),
            port,
            server: None,
            _claim: claim,
        }
    }

    fn command(&self, words: &[&str]) -> Command {
        let mut command = Command::new(env!("CARGO_BIN_EXE_agent-sweatshop"));
        let home = self.folder.path();
        command
            .args(words)
            .args(["--port", &self.port.to_string()])
            .env("HOME", home)
            .env("USERPROFILE", home)
            .env("CLAUDE_CONFIG_DIR", home.join("claude"))
            .env("CODEX_HOME", home.join("codex"))
            .env("XDG_STATE_HOME", home.join("state"))
            .env("AGENT_SWEATSHOP_CONFIG", home.join("config.json"));
        command
    }

    fn run(&self, words: &[&str]) -> Output {
        self.command(words).output().unwrap()
    }

    fn serve(&mut self) {
        let server = self.command(&["serve"]).stderr(Stdio::null()).spawn();
        self.server = Some(server.unwrap());
        let since = Instant::now();
        while TcpStream::connect((Ipv4Addr::LOCALHOST, self.port)).is_err() {
            assert!(since.elapsed() < PATIENCE, "the server does not answer");
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    /// Announces a session of Claude Code that runs in `/nowhere/Atlas`, and gives its transcript.
    fn session(&self, id: &str, title: &str) -> PathBuf {
        let claude = self.folder.path().join("claude");
        let folder = claude.join("projects").join("atlas");
        fs::create_dir_all(claude.join("sessions")).unwrap();
        fs::create_dir_all(&folder).unwrap();
        // This test's own process stands in for the harness: it runs as long as the test does.
        let about = json!({
            "pid": std::process::id(), "sessionId": id, "cwd": "/nowhere/Atlas", "name": title, "status": "busy",
        });
        let place = claude.join("sessions").join(format!("{id}.json"));
        fs::write(place, about.to_string()).unwrap();
        folder.join(format!("{id}.jsonl"))
    }

    fn ask(&self, request: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, self.port)).unwrap();
        stream.set_read_timeout(Some(PATIENCE)).unwrap();
        stream.write_all(request.as_bytes()).unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        answer
    }

    fn get(&self, path: &str, headers: &str) -> String {
        let port = self.port;
        self.ask(&format!(
            "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{headers}\r\n"
        ))
    }

    /// Listens to the page's events until one of them passes `test`.
    fn listen(&self, mut act: impl FnMut(&Value) -> bool) {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, self.port)).unwrap();
        stream.set_read_timeout(Some(PATIENCE)).unwrap();
        let host = format!("Host: 127.0.0.1:{}", self.port);
        write!(stream, "GET /events HTTP/1.1\r\n{host}\r\n\r\n").unwrap();
        let since = Instant::now();
        for line in BufReader::new(stream).lines() {
            assert!(since.elapsed() < PATIENCE, "it was never told");
            if let Some(state) = line.unwrap().strip_prefix("data: ")
                && act(&serde_json::from_str(state).unwrap())
            {
                return;
            }
        }
        panic!("the events ended");
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        if let Some(server) = &mut self.server {
            drop(server.kill());
            drop(server.wait());
        }
    }
}

/// A line of a transcript: the agent uses a tool.
fn uses(tool: &str, input: &Value) -> String {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    let row = json!({
        "type": "assistant", "cwd": "/nowhere/Atlas", "effort": "high",
        "timestamp": stamp(now.as_secs()),
        "message": {
            "id": format!("m{}", now.as_nanos()), "model": "claude-opus-5-6", "stop_reason": "tool_use",
            "content": [{ "type": "tool_use", "id": format!("t{}", now.as_nanos()), "name": tool, "input": input }],
        },
    });
    format!("{row}\n")
}

/// Seconds since 1970 as transcripts write them.
fn stamp(seconds: u64) -> String {
    // From Howard Hinnant's `civil_from_days`, for days after 1970.
    let days = seconds / 86_400 + 719_468;
    let era = days / 146_097;
    let of_era = days % 146_097;
    let year = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year + year / 4 - year / 100);
    let shifted = (5 * of_year + 2) / 153;
    let day = of_year - (153 * shifted + 2) / 5 + 1;
    let month = if shifted < 10 {
        shifted + 3
    } else {
        shifted - 9
    };
    let year = year + era * 400 + u64::from(month <= 2);
    let (hour, minute, second) = (seconds / 3600 % 24, seconds / 60 % 60, seconds % 60);
    format!("{year}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.000Z")
}

fn append(file: &PathBuf, words: &str) {
    let mut file = OpenOptions::new().append(true).open(file).unwrap();
    file.write_all(words.as_bytes()).unwrap();
}

#[test]
fn an_open_page_hears_of_new_work_at_once() {
    let mut home = Home::new();
    let transcript = home.session("one", "Star map");
    let steps = json!({ "todos": [
        { "content": "Plan it", "status": "completed" },
        { "content": "Draw the planets", "status": "in_progress" },
        { "content": "Check it", "status": "pending" },
    ]});
    fs::write(&transcript, uses("TodoWrite", &steps)).unwrap();
    home.serve();

    let mut wrote: Option<Instant> = None;
    home.listen(|state| {
        let agent = &state["agents"][0];
        if let Some(wrote) = wrote {
            if agent["text"] != "Editing orbit.rs" {
                return false;
            }
            let took = wrote.elapsed();
            assert!(took < Duration::from_secs(2), "it took {took:?}");
            return true;
        }
        if agent["quest"]["of"] == 3 {
            assert_eq!(agent["project"], "Atlas");
            assert_eq!(agent["name"], "Star map");
            assert_eq!(agent["model"], "claude-opus-5-6");
            assert_eq!(agent["effort"], "high");
            assert_eq!(agent["quest"]["done"], 1);
            append(
                &transcript,
                &uses("Edit", &json!({ "file_path": "/x/orbit.rs" })),
            );
            wrote = Some(Instant::now());
        }
        false
    });
}

#[test]
fn a_limit_is_told_with_the_harness_it_belongs_to() {
    let mut home = Home::new();
    let read = uses("Read", &json!({ "file_path": "/x/orbit.rs" }));
    fs::write(home.session("one", "Star map"), read).unwrap();
    let state = json!({ "cachedUsageUtilization": { "fetchedAtMs": 1_000, "utilization": { "limits": [
        { "group": "weekly", "percent": 84, "resets_at": "9999-01-01T00:00:00+00:00", "scope": null },
    ]}}});
    fs::write(
        home.folder.path().join("claude/.claude.json"),
        state.to_string(),
    )
    .unwrap();
    home.serve();
    home.listen(|state| {
        let limit = &state["limits"][0];
        state["agents"][0]["harness"] == "claude"
            && limit["harness"] == "claude"
            && limit["used"] == 0.84
            && limit["machine"] == "here"
    });
}

#[test]
fn an_estimate_of_a_whole_project_reaches_the_page_and_the_next_one_replaces_it() {
    let mut home = Home::new();
    let read = uses("Read", &json!({ "file_path": "/x/orbit.rs" }));
    fs::write(home.session("one", "Star map"), read).unwrap();
    // The page's own name for the folder counts as well.
    let config = json!({ "projects": { "ATLAS": "Star atlas" } });
    fs::write(home.folder.path().join("config.json"), config.to_string()).unwrap();
    home.serve();
    home.listen(|state| state["agents"][0]["project"] == "Star atlas");
    // In any case of its letters.
    let tell = |project: &str, words: &[&str]| {
        home.run(&[&["estimate", "--project", project], words].concat())
    };
    let basis = ["--basis", "5 an hour, password: hunter2"];
    let first = [
        &["--done", "34", "--of", "120", "--hours", "6-9"],
        &basis[..],
    ]
    .concat();
    let answer = tell("atlas", &first);
    assert!(answer.status.success());
    let words = String::from_utf8(answer.stdout).unwrap();
    assert!(
        words.contains("34 of 120 done, 6 to 9 hours left"),
        "{words}"
    );
    assert!(!words.contains("nobody"), "{words}");
    home.listen(|state| {
        let told = &state["estimates"][0];
        assert!(!told["basis"].to_string().contains("hunter2"));
        told["project"] == "Star atlas" && told["done"] == 34 && told["high"] == 32_400.0
    });
    assert!(
        tell("Atlas", &["--done", "120", "--of", "120"])
            .status
            .success()
    );
    home.listen(|state| state["estimates"][0]["done"] == 120);
    let list = String::from_utf8(home.run(&["status"]).stdout).unwrap();
    assert!(list.contains("120 of 120 done, all done"), "{list}");
    // What makes no sense is refused, and what nobody would see is said.
    assert!(
        !tell("Atlas", &["--done", "5", "--of", "9"])
            .status
            .success()
    );
    let other = tell("Comet", &["--done", "1", "--of", "2", "--hours", "3"]);
    let words = String::from_utf8(other.stdout).unwrap();
    assert!(
        words.contains("nobody on the page works on Comet"),
        "{words}"
    );
}

#[cfg(unix)]
#[test]
fn agents_of_two_computers_never_take_each_others_place() {
    let mut home = Home::new();
    let read = uses("Read", &json!({ "file_path": "/x/orbit.rs" }));
    fs::write(home.session("one", "Star map"), &read).unwrap();
    // The other computer is this one with files of its own, reached by a plain shell.
    let there = Home::new();
    fs::write(there.session("one", "Sign-in page"), &read).unwrap();
    let config = json!({ "machines": { "studio": {
        "label": "studio-pc", "ssh": ["sh", "-c"], "program": env!("CARGO_BIN_EXE_agent-sweatshop"),
        "env": { "CLAUDE_CONFIG_DIR": there.folder.path().join("claude") },
    }}});
    fs::write(home.folder.path().join("config.json"), config.to_string()).unwrap();
    home.serve();

    home.listen(|state| {
        let agents = state["agents"].as_array().unwrap();
        if agents.len() < 2 {
            return false;
        }
        let machine = |name: &str| {
            let agent = agents.iter().find(|agent| agent["name"] == name).unwrap();
            (agent["id"].clone(), agent["machine"].clone())
        };
        let (own, other) = (machine("Star map"), machine("Sign-in page"));
        assert_eq!((own.1, other.1), (json!("here"), json!("studio")));
        assert_ne!(own.0, other.0);
        assert_eq!(state["machines"]["studio"]["label"], "studio-pc");
        true
    });
}

/// The program reaches a computer without a copy of its own, and leaves none there.
#[cfg(unix)]
#[test]
fn it_sends_itself_and_leaves_nothing_behind() {
    let mut home = Home::new();
    let there = Home::new();
    let read = uses("Read", &json!({ "file_path": "/x/orbit.rs" }));
    fs::write(there.session("one", "Sign-in page"), &read).unwrap();
    let drop_off = there.folder.path().join("tmp");
    fs::create_dir(&drop_off).unwrap();
    let config = json!({ "machines": { "studio": { "ssh": ["sh", "-c"],
        "env": { "CLAUDE_CONFIG_DIR": there.folder.path().join("claude"), "TMPDIR": drop_off },
    }}});
    fs::write(home.folder.path().join("config.json"), config.to_string()).unwrap();
    home.serve();
    home.listen(|state| state["agents"][0]["name"] == "Sign-in page");
    assert_eq!(fs::read_dir(&drop_off).unwrap().count(), 0);
}

#[test]
fn a_taken_port_is_said_and_nothing_starts() {
    let home = Home::new();
    let _taken = TcpListener::bind((Ipv4Addr::LOCALHOST, home.port)).unwrap();
    // It accepts nothing, so asking who is there takes the patience of the program.
    let answer = home.run(&["start"]);
    assert!(!answer.status.success());
    let words = String::from_utf8(answer.stderr).unwrap();
    assert!(words.contains("is not free"), "{words}");
}

#[test]
fn a_project_goes_by_its_own_name_and_a_discreet_page_quotes_nobody() {
    let mut home = Home::new();
    let transcript = home.session("one", "Continue");
    let words = json!({"type": "user", "cwd": "/nowhere/Atlas", "timestamp": "2026-01-31T12:00:00Z",
        "message": {"content": "Please draw every planet of the map"}});
    let read = uses("Read", &json!({ "file_path": "/x/orbit.rs" }));
    fs::write(&transcript, format!("{words}\n{read}")).unwrap();
    let config = json!({ "projects": {"Atlas": "Star Atlas"}, "discreet": true });
    fs::write(home.folder.path().join("config.json"), config.to_string()).unwrap();
    home.serve();
    home.listen(|state| {
        let agent = &state["agents"][0];
        assert_eq!(agent["project"], "Star Atlas");
        assert_eq!(agent["name"], "Star Atlas agent");
        assert_eq!(agent["job"], "Its tasks should show up soon");
        true
    });
    assert_eq!(home.run(&["stop"]).stdout, b"stopped\n");
    home.server.take().unwrap().wait().unwrap();
    let config = json!({ "projects": {"Atlas": "Star Atlas"}, "agents": [{"project": "Star Atlas", "name": "Star map"}] });
    fs::write(home.folder.path().join("config.json"), config.to_string()).unwrap();
    home.serve();
    home.listen(|state| {
        let agent = &state["agents"][0];
        assert_eq!(agent["name"], "Star map");
        assert_eq!(agent["job"], "Please draw every planet of the map");
        true
    });
}

#[test]
fn a_helper_of_codex_stands_with_its_session() {
    let mut home = Home::new();
    let folder = home.folder.path().join("codex/sessions/2026/01/31");
    fs::create_dir_all(&folder).unwrap();
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    let write = |id: &str, about: Value| {
        let first =
            json!({ "timestamp": stamp(now.as_secs()), "type": "session_meta", "payload": about });
        let begun = json!({ "timestamp": stamp(now.as_secs()), "type": "event_msg",
            "payload": {"type": "task_started"} });
        let file = folder.join(format!("rollout-2026-01-31T12-00-00-{id}.jsonl"));
        fs::write(file, format!("{first}\n{begun}\n")).unwrap();
    };
    write("a", json!({"id": "a", "cwd": "/nowhere/Atlas"}));
    write(
        "b",
        json!({"id": "b", "cwd": "/nowhere/Atlas", "parent_thread_id": "a", "agent_nickname": "Kepler"}),
    );
    home.serve();
    home.listen(|state| {
        let agents = state["agents"].as_array().unwrap();
        let find = |id: &str| agents.iter().find(|agent| agent["id"] == id);
        let (Some(leader), Some(helper)) = (find("a"), find("b")) else {
            return false;
        };
        assert_eq!(
            (&leader["parent"], &helper["parent"]),
            (&Value::Null, &json!("a"))
        );
        assert_eq!(helper["name"], "Kepler");
        true
    });
}

#[test]
fn only_this_computers_own_pages_get_an_answer() {
    let mut home = Home::new();
    home.serve();
    let port = home.port;
    let ok = home.get("/", "Sec-Fetch-Site: none\r\n");
    assert!(ok.starts_with("HTTP/1.1 200"), "{ok}");
    assert!(ok.contains("default-src 'none'; script-src 'self'"));
    for request in [
        "GET /state HTTP/1.1\r\nHost: elsewhere.example\r\n\r\n".to_owned(),
        format!("GET /state HTTP/1.1\r\nHost: elsewhere.example:{port}\r\n\r\n"),
        "GET /state HTTP/1.1\r\n\r\n".to_owned(),
        format!("GET /state HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nHost: elsewhere.example\r\n\r\n"),
        format!(
            "GET /state HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nSec-Fetch-Site: cross-site\r\n\r\n"
        ),
        // To end it takes the header that a website may not send.
        format!("POST /stop HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n"),
        format!(
            "GET /stop HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Agent-Sweatshop: 1\r\nSec-Fetch-Site: cross-site\r\n\r\n"
        ),
    ] {
        let answer = home.ask(&request);
        assert!(answer.starts_with("HTTP/1.1 403"), "{request}{answer}");
    }
    for path in ["/../Cargo.toml", "/%2e%2e/Cargo.toml", "/config.json"] {
        let answer = home.get(path, "");
        assert!(answer.starts_with("HTTP/1.1 404"), "{path}: {answer}");
    }
    assert!(home.get("/state", "").starts_with("HTTP/1.1 200"));
}

#[test]
fn what_an_agent_writes_cannot_become_part_of_the_page() {
    let mut home = Home::new();
    let transcript = home.session("one", "</script><script>alert(1)</script>");
    fs::write(
        &transcript,
        uses("Read", &json!({ "file_path": "/x/<b>.rs" })),
    )
    .unwrap();
    home.serve();
    home.listen(|state| state["agents"][0]["id"] == "one");
    let page = home.get("/", "");
    assert!(page.contains("\\u003cscript>alert(1)"), "it is not there");
    assert!(!page.contains("<script>alert"));
}

#[test]
fn the_reminder_speaks_only_while_it_runs_and_stop_ends_it() {
    let mut home = Home::new();
    let quiet = home.run(&["remind"]);
    assert!(quiet.status.success());
    assert_eq!(quiet.stdout, b"");
    assert!(!home.run(&["status"]).status.success());

    home.serve();
    let answer: Value = serde_json::from_slice(&home.run(&["remind"]).stdout).unwrap();
    let hook = &answer["hookSpecificOutput"];
    assert_eq!(hook["hookEventName"], "SessionStart");
    let words = hook["additionalContext"].as_str().unwrap();
    assert!(words.contains("checklist.md"));
    assert!(home.run(&["status"]).status.success());

    assert_eq!(home.run(&["stop"]).stdout, b"stopped\n");
    let ended = home.server.take().unwrap().wait().unwrap();
    assert!(ended.success(), "{ended}");
    assert_eq!(home.run(&["stop"]).stdout, b"not running\n");
}

#[test]
fn a_server_of_another_version_can_be_stopped() {
    let home = Home::new();
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, home.port)).unwrap();
    let old = std::thread::spawn(move || {
        loop {
            let (mut stream, _) = listener.accept().unwrap();
            let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
            let request = lines.next().unwrap().unwrap();
            lines.find(|line| line.as_ref().unwrap().is_empty());
            // It tells nothing but who it is.
            let body = r#"{"app":"agent-sweatshop"}"#;
            let size = body.len();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {size}\r\nConnection: close\r\n\r\n{body}"
            )
            .unwrap();
            if request.starts_with("POST /stop") {
                return;
            }
        }
    });
    let answer = home.run(&["stop"]);
    assert_eq!(answer.stdout, b"stopped\n");
    old.join().unwrap();
}

/// On Windows its end can reset the connection before the answer has been read.
#[test]
fn a_server_that_is_gone_before_it_answers_has_stopped() {
    let home = Home::new();
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, home.port)).unwrap();
    let server = std::thread::spawn(move || {
        loop {
            let (mut stream, _) = listener.accept().unwrap();
            let mut method = [0; 4];
            stream.read_exact(&mut method).unwrap();
            if &method == b"POST" {
                // Closing with the rest there and unread resets the connection.
                std::thread::sleep(Duration::from_millis(100));
                return;
            }
            let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
            lines.find(|line| line.as_ref().unwrap().is_empty());
            let body = r#"{"app":"agent-sweatshop"}"#;
            write!(stream, "HTTP/1.1 200 OK\r\n\r\n{body}").unwrap();
        }
    });
    let answer = home.run(&["stop"]);
    assert_eq!(answer.stdout, b"stopped\n");
    server.join().unwrap();
}

/// Every release carries one version: the plugin's, this program's and its lockfile's.
#[test]
fn it_has_the_version_of_the_repository() {
    let package = include_str!("../../../package.json");
    let version = concat!("\"version\": \"", env!("CARGO_PKG_VERSION"), "\"");
    assert!(package.contains(version), "package.json is not {version}");
}
