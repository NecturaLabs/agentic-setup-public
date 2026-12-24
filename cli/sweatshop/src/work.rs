//! What a tool call is about, in plain words.
//!
//! A command is never repeated: it may hold a key or a private address. The page shows the
//! description its agent wrote, or a sentence from here. Of a command itself only the name of its
//! program and the first line of a commit's message are told.

use crate::short;
use regex_lite::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;

/// The longest line about one tool call, in characters.
const LINE: usize = 110;

/// The kinds of work that the page can show.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// Reads, searches or looks something up.
    Read,
    /// Writes or edits files.
    Write,
    /// Builds, checks or installs.
    Build,
    /// Runs tests.
    Test,
    /// Commits or publishes.
    Ship,
    /// Between two tool calls.
    Think,
    /// Waits for a run or for its helpers.
    Wait,
    /// Needs an answer from its person.
    Ask,
    /// Nothing heard for a while, though it has not finished.
    Quiet,
    /// Finished its turn and waits for its person.
    Rest,
    /// Finished for good.
    Done,
}

struct Shell {
    kind: Kind,
    words: &'static str,
    commands: Regex,
}

// Git with the options that may stand before its subcommand: "git stash push" publishes nothing.
const COMMITS: &str =
    r#"\bgit(?:\s+-[Cc]\s+(?:'[^']*'|"[^"]*"|\S+)|\s+--?[\w-]+(?:=\S+)?)*\s+commit(?:\s|$|[;&|)])"#;
const PUSHES: &str =
    r#"\bgit(?:\s+-[Cc]\s+(?:'[^']*'|"[^"]*"|\S+)|\s+--?[\w-]+(?:=\S+)?)*\s+push(?:\s|$|[;&|)])"#;
const PUBLISHES: &str = r#"\bgit(?:\s+-[Cc]\s+(?:'[^']*'|"[^"]*"|\S+)|\s+--?[\w-]+(?:=\S+)?)*\s+push(?:\s|$|[;&|)])|\bgh pr (?:create|merge)\b"#;

// The first that matches wins.
const SHELL: [(Kind, &str, &str); 10] = [
    (Kind::Ship, "Saving its work", COMMITS),
    (Kind::Ship, "Publishing its work", PUBLISHES),
    (
        Kind::Test,
        "Running the tests",
        r"\b(?:pytest|vitest|jest|ctest|playwright test|(?:cargo|go|dotnet|swift|deno|bun|npm|pnpm|yarn|make)(?: run)? (?:nextest|test)\S*)|\btests?/\S+\.(?:sh|py)\b",
    ),
    (
        Kind::Build,
        "Checking the code",
        r"\b(?:clippy|ruff|eslint|biome|mypy|pyright|tsc|shellcheck|golangci-lint|lint\S*|fmt)\b",
    ),
    (
        Kind::Build,
        "Installing what it needs",
        r"\b(?:uv sync|(?:npm|pnpm|yarn|bun|pip3?|cargo) (?:install|add|ci))\b",
    ),
    (
        Kind::Build,
        "Building the project",
        r"\b(?:cargo build|go build|dotnet build|cmake|ninja|make|gradlew?|xcodebuild|docker build|(?:npm|pnpm|yarn|bun) run build)\b",
    ),
    (
        Kind::Wait,
        "Waiting for something to finish",
        r"^\s*(?:sleep|wait)\b",
    ),
    (
        Kind::Write,
        "Editing files",
        r#"(?:^|[^>&-])>{1,2}\s*[\w./~$"'-]|\b(?:tee|sed\s+-\S*i|patch|apply_patch)\b"#,
    ),
    (
        Kind::Read,
        "Looking at the changes",
        r"\bgit\b[^;|&\n]*\s(?:diff|log|show|status|blame)\b",
    ),
    (Kind::Read, "Searching the code", r"\b(?:rg|grep|fd|find)\b"),
];

/// The file names of progress files and checklists.
const PROGRESS_NAME: &str =
    r"(?:quest-[\w.-]+\.json|(?:checklist|todo|TODO|tasks|progress)[\w-]*\.md)";
/// The same with the folders before it, as a word of a command.
const PROGRESS_FOLDERS: &str = r#"[^\s'"`;|&<>()=]*"#;

/// A pattern written in this file. The tests build every one, so none is ever left out.
fn pattern(text: &str) -> Option<Regex> {
    let built = Regex::new(text);
    debug_assert!(built.is_ok(), "{text}");
    built.ok()
}

static COMMANDS: LazyLock<Vec<Shell>> = LazyLock::new(|| {
    let row = |(kind, words, text)| {
        Some(Shell {
            kind,
            words,
            commands: pattern(text)?,
        })
    };
    SHELL.into_iter().filter_map(row).collect()
});
static COMMIT: LazyLock<Option<Regex>> = LazyLock::new(|| pattern(COMMITS));
static PUSH: LazyLock<Option<Regex>> = LazyLock::new(|| pattern(PUSHES));
static TRIAL: LazyLock<Option<Regex>> = LazyLock::new(|| pattern(r"\s--dry-run\b"));
// Only what belongs to the commit itself: the file that a later command writes on the same line may hold a key.
static SUBJECT: LazyLock<Option<Regex>> = LazyLock::new(|| {
    pattern(&format!(
        r#"(?:{COMMITS})[^;|&\n]*?(?:-\w*m\s*(?:"\$\(cat\s+<<-?\s*['"]?\w+['"]?\s*\n\s*([^\n]+)|'([^'\n]+)|"([^"\n$`]+))|(?:-\w*F\s*|--file[\s=])-\s+<<-?\s*['"]?\w+['"]?[^\n]*\n\s*([^\n]+))"#
    ))
});
static NO_EDIT: LazyLock<Option<Regex>> =
    LazyLock::new(|| pattern(r"\d?>+\s*(?:/dev/null|&\d)|2>\S+"));
static MOVES: LazyLock<Option<Regex>> = LazyLock::new(|| {
    pattern(
        r#"^\s*(?:cd\s+(?:'[^']*'|"[^"]*"|[^\s'";&|])+\s*(?:&&|;|\n)\s*|set\s+-\S+[^;&|\n]*(?:&&|;|\n)\s*|\w+=(?:'[^']*'|"[^"$`]*"|[^\s'"$`;&|()\\])*\s*(?:&&|;|\n)\s*)+"#,
    )
});
// A value may hold spaces between quotes. Whatever does not read as one plain word after another names no program.
static PROGRAM: LazyLock<Option<Regex>> = LazyLock::new(|| {
    pattern(
        r#"^\s*(?:\w+=(?:'[^']*'|"[^"$`]*"|[^\s'"$`;&|()\\])*\s+)*(?:sudo\s+)?(?:[\w.~-]*/)*([\w.-]+)(?:\s|$|[;&|)])"#,
    )
});
static WAITS: LazyLock<Option<Regex>> = LazyLock::new(|| pattern("(?i)wait|sleep|monitor|poll"));
static PROGRESS: LazyLock<Option<Regex>> = LazyLock::new(|| pattern(&format!("^{PROGRESS_NAME}$")));
static PATCHED: LazyLock<Option<Regex>> =
    LazyLock::new(|| pattern(r"(?m)^\*\*\* (?:Add|Update) File: (.+?)\s*$"));
static WRITES_PROGRESS: LazyLock<Option<Regex>> = LazyLock::new(|| {
    pattern(&format!(
        r#"(?:>\s*|\btee\s+(?:-\w+\s+)*|\b(?:mv|cp)\s+\S+\s+)['"]?({PROGRESS_FOLDERS}{PROGRESS_NAME})"#
    ))
});

fn is_match(pattern: &LazyLock<Option<Regex>>, text: &str) -> bool {
    pattern
        .as_ref()
        .is_some_and(|pattern| pattern.is_match(text))
}

fn text<'a>(given: &'a Value, keys: &[&str]) -> &'a str {
    keys.iter()
        .find_map(|key| given.get(key)?.as_str())
        .unwrap_or_default()
}

/// The shell command of a call, for the tools that run one.
pub fn command(name: &str, given: &Value) -> Option<String> {
    if !matches!(
        name,
        "Bash" | "PowerShell" | "shell" | "exec_command" | "local_shell"
    ) {
        return None;
    }
    let words = given.get("command").or_else(|| given.get("cmd"))?;
    if let Some(list) = words.as_array() {
        return Some(
            list.iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join(" "),
        );
    }
    words.as_str().map(str::to_owned)
}

/// The kind of work of a shell command, and a sentence on it.
pub fn shell(command: &str) -> (Kind, String) {
    let plain = NO_EDIT.as_ref().map_or_else(
        || command.to_owned(),
        |pattern| pattern.replace_all(command, "").into_owned(),
    );
    if let Some(row) = COMMANDS.iter().find(|row| row.commands.is_match(&plain)) {
        return (row.kind, row.words.to_owned());
    }
    let plain = MOVES.as_ref().map_or_else(
        || plain.as_str().into(),
        |pattern| pattern.replace(&plain, ""),
    );
    let program = PROGRAM
        .as_ref()
        .and_then(|pattern| pattern.captures(&plain)?.get(1));
    let words = program.map_or("a command", |found| found.as_str());
    let words = match words {
        "cat" | "sed" | "head" | "tail" | "less" | "ls" | "wc" | "jq" => "Reading files".to_owned(),
        "python" | "python3" | "node" | "bun" | "deno" | "ruby" | "perl" | "bash" | "sh"
        | "zsh" => "Running a script".to_owned(),
        // Words of the shell itself, and its small tools, say nothing to a person.
        "for" | "while" | "until" | "if" | "case" | "function" | "time" | "timeout" | "test"
        | "true" | "echo" | "printf" | "export" | "source" | "eval" | "exec" | "env" | "nohup"
        | "xargs" | "set" | "a command" => "Running a command".to_owned(),
        _ => format!("Running {}", short(words, 30)),
    };
    (Kind::Read, words)
}

/// Whether a command commits, and whether it pushes.
pub fn ships(command: &str) -> (bool, bool) {
    let is_real = !is_match(&TRIAL, command);
    (
        is_real && is_match(&COMMIT, command),
        is_real && is_match(&PUSH, command),
    )
}

/// The files that a patch in Codex's form adds or changes.
fn patched(patch: &str) -> impl Iterator<Item = &str> {
    let found = PATCHED.as_ref().map(|pattern| pattern.captures_iter(patch));
    found
        .into_iter()
        .flatten()
        .filter_map(|found| Some(found.get(1)?.as_str()))
}

/// Verbs that agents begin the description of a call with. Those of the second list double their last letter.
const VERBS: &str = " add adjust align analyse analyze annotate apply archive ask assemble audit back bench build \
    bump calculate capture change check clean clear clone close collect combine compare compile compute confirm connect \
    convert copy correct count create debug delete describe determine diagnose diff disable display download draft draw \
    edit enable ensure enumerate evaluate examine execute explore export expose extend extract fetch fill filter find finish \
    fix follow format gather generate give handle identify implement import improve inspect install investigate join \
    keep kill launch lint list load locate look make match measure merge mend mount move note open pack parse patch pause \
    peek play prepare print probe profile prove publish pull push query read rebase rebuild record reduce refresh release \
    reload remove rename render reopen repair replace report reproduce reset resolve restart restore resume retry return \
    revert review rewrite sample save search see send serve show simplify sketch sort stage start store study summarise \
    summarize sync take test tidy tighten trace track try tune turn typecheck uninstall unpack update upload use \
    validate verify view wait warm watch wire write ";
const DOUBLED: &str = " begin commit cut dig drop get grep hit log map plan put rerun run scan set ship skip split \
    stop strip submit swap tag trim unzip wrap zip ";

/// "Count" becomes "Counting"; `None` for a word that is no such verb.
fn continuous(word: &str) -> Option<String> {
    let low = format!(" {} ", word.to_lowercase());
    if DOUBLED.contains(&low) {
        let last = word.chars().last()?;
        return Some(format!("{word}{last}ing"));
    }
    if !VERBS.contains(&low) {
        return None;
    }
    let stem = word
        .strip_suffix('e')
        .filter(|stem| !stem.ends_with('e'))
        .unwrap_or(word);
    Some(format!("{stem}ing"))
}

/// "Run the tests and count them" becomes "Running the tests and counting them": what it is doing, not an order.
fn doing(said: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    // A verb stands at the start, and after a comma or an "and" once the first word was one.
    let mut is_start = true;
    let mut is_order = false;
    for (i, word) in said.split_whitespace().enumerate() {
        let plain = word.trim_end_matches([',', ';', '.', ':']);
        let changed = (is_start && (i == 0 || is_order))
            .then(|| continuous(plain))
            .flatten();
        is_order |= i == 0 && changed.is_some();
        let tail = word.get(plain.len()..).unwrap_or_default();
        is_start =
            !tail.is_empty() || matches!(word, "and" | "then") || (is_start && word == "also");
        out.push(changed.map_or_else(|| word.to_owned(), |verb| format!("{verb}{tail}")));
    }
    out.join(" ")
}

/// What a commit says it does: the first line of its message, without the kind of change before it.
pub fn subject(command: &str) -> Option<String> {
    let found = SUBJECT.as_ref()?.captures(command)?;
    let line = found.iter().skip(1).flatten().next()?.as_str().trim();
    let line = match line.split_once(": ") {
        Some((kind, rest)) if kind.len() < 40 && !kind.contains(' ') => rest,
        _ => line,
    };
    let mut letters = line.chars();
    let first = letters.next()?.to_uppercase();
    Some(short(&first.chain(letters).collect::<String>(), LINE))
}

/// The kind of work of any tool call, and one line on it.
pub fn describe(name: &str, given: &Value) -> (Kind, String) {
    let said = text(given, &["description"]);
    let path = if name == "apply_patch" {
        patched(text(given, &["patch"])).next().unwrap_or_default()
    } else {
        text(given, &["file_path", "notebook_path", "path"])
    };
    let file = Path::new(path)
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    let or = |words: &str, other: &str| {
        short(
            if words.trim().is_empty() {
                other
            } else {
                words
            },
            LINE,
        )
    };
    if let Some(command) = command(name, given) {
        let (kind, words) = shell(&command);
        return (kind, or(&doing(said), &words));
    }
    match name {
        "Agent" | "Task" if said.is_empty() => (Kind::Wait, "Waiting for a helper".to_owned()),
        "Agent" | "Task" => (
            Kind::Wait,
            short(&format!("Waiting for a helper: {said}"), LINE),
        ),
        "Write" => (Kind::Write, format!("Writing {}", or(&file, "files"))),
        "Edit" | "MultiEdit" | "NotebookEdit" | "apply_patch" => {
            (Kind::Write, format!("Editing {}", or(&file, "files")))
        }
        "AskUserQuestion" => {
            let asked = given
                .pointer("/questions/0/question")
                .and_then(Value::as_str);
            (
                Kind::Ask,
                or(asked.unwrap_or_default(), "Has a question for you"),
            )
        }
        "ExitPlanMode" => (Kind::Ask, "Wants you to approve its plan".to_owned()),
        "Read" | "NotebookRead" => (Kind::Read, format!("Reading {}", or(&file, "a file"))),
        "Grep" | "Glob" => (Kind::Read, "Searching the code".to_owned()),
        "WebSearch" => (
            Kind::Read,
            format!("Looking up {}", or(text(given, &["query"]), "something")),
        ),
        "WebFetch" => (Kind::Read, "Reading a web page".to_owned()),
        "TodoWrite" | "TaskCreate" | "TaskUpdate" | "update_plan" => {
            (Kind::Think, "Planning its next tasks".to_owned())
        }
        "Skill" => (
            Kind::Read,
            format!(
                "Opening the skill {}",
                or(text(given, &["skill"]), "it needs")
            ),
        ),
        _ => {
            let last = name.rsplit("__").next().unwrap_or(name);
            if is_match(&WAITS, last) {
                return (Kind::Wait, "Waiting for a run to finish".to_owned());
            }
            // What other tools call a description may be the text of a ticket or a letter.
            let said = text(given, &["toolSummary"]);
            (
                Kind::Read,
                or(&doing(said), &format!("Using {}", last.replace('_', " "))),
            )
        }
    }
}

/// The progress file (`quest-NAME.json`, or a checklist in Markdown) that a call writes, if it writes one.
pub fn progress_file(name: &str, given: &Value, folder: &str, home: &Path) -> Option<PathBuf> {
    let is_one = |path: &&str| {
        let name = Path::new(path).file_name().and_then(|name| name.to_str());
        name.is_some_and(|name| is_match(&PROGRESS, name))
    };
    let found = if matches!(name, "Write" | "Edit") {
        Some(text(given, &["file_path"]))
            .filter(is_one)
            .map(str::to_owned)?
    } else if name == "apply_patch" {
        let files = patched(text(given, &["patch"]));
        files.filter(is_one).last().map(str::to_owned)?
    } else {
        let command = command(name, given)?;
        let written = WRITES_PROGRESS.as_ref()?.captures_iter(&command).last();
        let written = written.and_then(|found| Some(found.get(1)?.as_str()));
        written
            .or_else(|| patched(&command).filter(is_one).last())
            .map(str::to_owned)?
    };
    Some(resolve(&found, folder, home))
}

/// The names under which agents keep a checklist among their notes, the likeliest first.
pub const LISTS: [&str; 5] = [
    "checklist.md",
    "todo.md",
    "tasks.md",
    "task.md",
    "progress.md",
];

/// The folder for notes that Claude Code gives a session, when a call names it.
pub fn desk(given: &Value, session: &str) -> Option<PathBuf> {
    let end = format!("/{session}/scratchpad");
    given.as_object()?.values().find_map(|value| {
        let text = value.as_str()?;
        let text = if cfg!(windows) {
            text.replace('\\', "/")
        } else {
            text.to_owned()
        };
        let place = text.find(&end)?;
        let start = text
            .get(..place)?
            .rfind(|letter: char| letter.is_whitespace() || "'\"`=();|&<>".contains(letter))
            .map_or(0, |before| before + 1);
        let path = PathBuf::from(text.get(start..place + end.len())?);
        path.is_absolute().then_some(path)
    })
}

/// One of Antigravity's calls under the names that the others use. It writes each value as JSON in a string.
pub fn from_antigravity(call: &Value) -> (String, Value) {
    let plain = |key: &str| {
        let raw = call["args"][key].as_str()?;
        let text = serde_json::from_str::<String>(raw).unwrap_or_else(|_| raw.to_owned());
        Some(text)
    };
    let name = match call["name"].as_str().unwrap_or_default() {
        "run_command" => "Bash",
        "read_file" | "view_file" => "Read",
        "write_file" | "write_to_file" => "Write",
        "edit_file" | "replace_file_content" | "multi_replace_file_content" => "Edit",
        "grep_search" | "find_by_name" | "list_dir" | "codebase_search" => "Grep",
        "search_web" => "WebSearch",
        "read_url_content" => "WebFetch",
        other => other,
    };
    let given = serde_json::json!({
        "command": plain("CommandLine"),
        "description": plain("toolSummary"),
        "toolSummary": plain("toolSummary"),
        "file_path": plain("Path").or_else(|| plain("TargetFile")).or_else(|| plain("AbsolutePath")),
        "content": plain("Content"),
        "query": plain("query").or_else(|| plain("Query")),
    });
    (name.to_owned(), given)
}

/// An absolute path without `.` and `..`, for one that may start at the home folder or at `folder`.
pub fn resolve(path: &str, folder: &str, home: &Path) -> PathBuf {
    let tail = ["~/", "$HOME/", "${HOME}/"]
        .iter()
        .find_map(|start| path.strip_prefix(start));
    let base = if folder.is_empty() {
        home
    } else {
        Path::new(folder)
    };
    let whole = tail.map_or_else(|| base.join(path), |tail| home.join(tail));
    let mut clean = PathBuf::new();
    for part in whole.components() {
        match part {
            Component::ParentDir => {
                clean.pop();
            }
            Component::CurDir => {}
            _ => clean.push(part),
        }
    }
    clean
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn every_pattern_builds() {
        assert_eq!(COMMANDS.len(), SHELL.len());
        for one in [
            &COMMIT,
            &PUSH,
            &NO_EDIT,
            &MOVES,
            &PROGRAM,
            &WAITS,
            &TRIAL,
            &SUBJECT,
            &PATCHED,
            &PROGRESS,
            &WRITES_PROGRESS,
        ] {
            assert!(one.is_some());
        }
    }

    #[test]
    fn commands_become_plain_words() {
        for (command, kind, words) in [
            ("cd app && git commit -m 'x'", Kind::Ship, "Saving its work"),
            (
                "git -C /a/b push origin main",
                Kind::Ship,
                "Publishing its work",
            ),
            ("cargo test --workspace", Kind::Test, "Running the tests"),
            ("bash tests/run-all.sh", Kind::Test, "Running the tests"),
            ("npm run build", Kind::Build, "Building the project"),
            (
                "cargo clippy -- -D warnings",
                Kind::Build,
                "Checking the code",
            ),
            ("bun install", Kind::Build, "Installing what it needs"),
            ("cat > a.txt <<'E'\nhello\nE", Kind::Write, "Editing files"),
            (
                "sleep 5; echo done",
                Kind::Wait,
                "Waiting for something to finish",
            ),
            (
                "git status 2>/dev/null",
                Kind::Read,
                "Looking at the changes",
            ),
            ("rg name src 2>&1", Kind::Read, "Searching the code"),
            (
                "cd /a/b && X=1; ./tools/capture.sh now",
                Kind::Read,
                "Running capture.sh",
            ),
            (
                "for f in *; do upload $f; done",
                Kind::Read,
                "Running a command",
            ),
            ("python3 -I a.py", Kind::Read, "Running a script"),
            ("cat a.txt >/dev/null", Kind::Read, "Reading files"),
        ] {
            assert_eq!(shell(command), (kind, words.to_owned()), "{command}");
        }
    }

    #[test]
    fn a_command_is_never_repeated() {
        let (_, words) =
            shell("API_KEY=hunter2 /opt/bin/upload --token hunter3 https://host.example");
        assert_eq!(words, "Running upload");
        let (_, words) = describe("Bash", &json!({"command": "upload --token hunter3"}));
        assert_eq!(words, "Running upload");
        for (command, words) in [
            (
                "DB_PASSWORD='correct horse battery' ./migrate",
                "Running migrate",
            ),
            (
                "DB_PASSWORD=\"correct horse battery\" ./migrate",
                "Running migrate",
            ),
            ("P='a; hunter x' && ./migrate", "Running migrate"),
            ("P='a; hunter x' ./migrate", "Running migrate"),
            ("KEY=$(pass show hunter two) ./migrate", "Running a command"),
            (
                "KEY=\"$(pass show hunter two)\" ./migrate",
                "Running a command",
            ),
            ("KEY='it'\\''s hunter two' ./migrate", "Running a command"),
            ("cd '/a; hunter b' && ./migrate", "Running migrate"),
        ] {
            assert_eq!(shell(command).1, words, "{command}");
        }
    }

    #[test]
    fn only_a_commit_tells_its_subject() {
        for command in [
            "git commit && cat > .env <<EOF\nAPI_KEY=hunter2\nEOF",
            "git commit --amend; login -m 'hunter2'",
            "git log --grep commit -m 'hunter2'",
        ] {
            assert_eq!(subject(command), None, "{command}");
        }
        let command = "git commit -m \"fix: x\" && cat > .env <<EOF\nAPI_KEY=hunter2\nEOF";
        assert_eq!(subject(command).as_deref(), Some("X"));
    }

    #[test]
    fn only_git_itself_commits_and_pushes() {
        for (command, commits, pushes) in [
            ("git commit -m x", true, false),
            (
                "git -C '/a b' -c user.name=x commit && git push",
                true,
                true,
            ),
            ("git --no-pager push", false, true),
            ("git stash push -m wip", false, false),
            ("git log --grep commit", false, false),
            ("git commit-tree abc", false, false),
            ("git push --dry-run", false, false),
        ] {
            assert_eq!(ships(command), (commits, pushes), "{command}");
        }
        assert_eq!(shell("git stash push -m wip").1, "Running git");
    }

    #[test]
    fn other_tools_descriptions_are_not_told() {
        let given = json!({"title": "x", "description": "Mrs. Example wrote that"});
        assert_eq!(
            describe("mcp__tracker__create_issue", &given).1,
            "Using create issue"
        );
        let given = json!({"toolSummary": "Look at the list"});
        assert_eq!(describe("list_things", &given).1, "Looking at the list");
    }

    #[test]
    fn a_description_wins_over_the_command() {
        let given = json!({"command": "cargo test", "description": "Run the voice tests"});
        assert_eq!(
            describe("Bash", &given),
            (Kind::Test, "Running the voice tests".to_owned())
        );
    }

    #[test]
    fn a_description_says_what_it_is_doing() {
        for (said, words) in [
            (
                "Count heels and shoe width, measure",
                "Counting heels and shoe width, measuring",
            ),
            (
                "Mend the test, write it down",
                "Mending the test, writing it down",
            ),
            (
                "Run the build and see it",
                "Running the build and seeing it",
            ),
            ("Tests of the new page", "Tests of the new page"),
            ("The list, sort order", "The list, sort order"),
        ] {
            assert_eq!(doing(said), words);
        }
    }

    #[test]
    fn a_commit_tells_what_it_did() {
        let of = |command: &str| subject(command).unwrap_or_default();
        assert_eq!(
            of("git add a && git commit -m 'fix(app): keep the door shut'"),
            "Keep the door shut"
        );
        assert_eq!(
            of("git commit -q -F - <<'E' && git push\nfeat: add a bell\n\nMore.\nE"),
            "Add a bell"
        );
        assert_eq!(
            of("git commit -m \"$(cat <<'EOF'\nadd a bell\nEOF\n)\""),
            "Add a bell"
        );
        assert_eq!(subject("git commit --amend --no-edit"), None);
    }

    #[test]
    fn only_writing_a_progress_file_claims_it() {
        let home = Path::new("/home/me");
        let bash =
            |command: &str| progress_file("Bash", &json!({"command": command}), "/work/app", home);
        assert_eq!(bash("cat ~/notes/quest-voice.json"), None);
        assert_eq!(
            bash(r#"echo '{"done":1,"of":2}' > ~/notes/quest-voice.json"#),
            Some(PathBuf::from("/home/me/notes/quest-voice.json"))
        );
        assert_eq!(
            bash("printf x | tee ../quest-a.json"),
            Some(PathBuf::from("/work/quest-a.json"))
        );
        let write = json!({"file_path": "/tmp/quest-b.json"});
        assert_eq!(
            progress_file("Write", &write, "", home),
            Some(PathBuf::from("/tmp/quest-b.json"))
        );
        assert_eq!(progress_file("Read", &write, "", home), None);
        let spaced = json!({"file_path": "/code/my notes/checklist.md"});
        assert_eq!(
            progress_file("Write", &spaced, "", home),
            Some(PathBuf::from("/code/my notes/checklist.md"))
        );
        let patch = "*** Begin Patch\n*** Update File: src/a.rs\n+x\n*** Add File: my notes/todo.md\n+- [ ] a\n*** End Patch";
        let made = Some(PathBuf::from("/work/app/my notes/todo.md"));
        assert_eq!(
            progress_file("apply_patch", &json!({"patch": patch}), "/work/app", home),
            made
        );
        assert_eq!(bash(&format!("apply_patch <<'E'\n{patch}\nE")), made);
        assert_eq!(
            describe("apply_patch", &json!({"patch": patch})).1,
            "Editing a.rs"
        );
    }
}
