//! One agent's record: the file its harness appends to, read on from where the last look ended.

use crate::limits::{self, Limit};
use crate::work::{self, Kind};
use crate::{capital, short};
use regex_lite::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

/// Bytes read of a record that is met for the first time; after that, only what is added.
const TAIL: u64 = 4_000_000;
/// Bytes at the start of a line that say what kind of row it is.
const HEAD: usize = 400;
/// A silence longer than this, in seconds, with no tool running is no working time.
const IDLE: f64 = 1200.0;
/// The longest sentence quoted from an agent, in characters.
const SENTENCE: usize = 110;
/// The longest step quoted from a to-do list or progress file, in characters.
const STEP: usize = 90;
/// How many of the steps behind and ahead are told.
const AHEAD: usize = 12;

/// Which harness wrote a record.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Harness {
    /// Claude Code, in a terminal, an app or headless.
    #[default]
    Claude,
    /// `OpenAI` Codex.
    Codex,
    /// Google Antigravity, its app or its command line.
    Antigravity,
}

/// How far an agent is, in its own words.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct Progress {
    /// Steps finished.
    pub done: u64,
    /// Steps in all.
    pub of: u64,
    /// The step it is on.
    pub now: String,
    /// The steps it finished, when they are known, the newest at the end; only the last few of them.
    #[serde(default)]
    pub did: Vec<String>,
    /// The steps that come after this one, in order; the first few of them.
    #[serde(default)]
    pub next: Vec<String>,
}

impl Progress {
    /// Progress from a file's contents; `None` unless it has the agreed form.
    pub fn read(told: &Value) -> Option<Self> {
        let of = told.get("of")?.as_u64().filter(|of| *of > 0)?.min(999);
        let done = told.get("done")?.as_u64()?.min(of);
        let step = |told: &Value| short(told.as_str().unwrap_or_default(), STEP);
        let list = |name: &str| told[name].as_array().into_iter().flatten().map(step);
        Some(Self {
            done,
            of,
            now: step(&told["now"]),
            did: latest(list("did").collect()),
            next: list("next").take(AHEAD).collect(),
        })
    }

    /// Progress as an agent's own to-do list tells it; each such call holds the whole list.
    /// The same with every step's words changed by `say`.
    #[must_use]
    pub fn told(self, say: impl Fn(&str) -> String) -> Self {
        let all = |steps: Vec<String>| steps.iter().map(|step| say(step)).collect();
        Self {
            now: say(&self.now),
            did: all(self.did),
            next: all(self.next),
            ..self
        }
    }

    fn of_list(steps: &Value, words: &str) -> Option<Self> {
        let steps = steps.as_array().filter(|steps| !steps.is_empty())?;
        let is = |step: &&Value, status: &str| step["status"] == status;
        let at = steps.iter().position(|step| is(&step, "in_progress"));
        let now = at.and_then(|at| steps.get(at));
        let now = now.and_then(|now| now["activeForm"].as_str().or_else(|| now[words].as_str()));
        let plain = |step: &Value| plain_step(step[words].as_str().unwrap_or_default());
        let did = steps.iter().filter(|step| is(step, "completed"));
        let ahead = steps
            .iter()
            .enumerate()
            .filter(|(i, step)| Some(*i) != at && !is(step, "completed"));
        Some(Self {
            done: u64::try_from(steps.iter().filter(|step| is(step, "completed")).count()).ok()?,
            of: u64::try_from(steps.len()).ok()?,
            now: short(now.unwrap_or_default(), STEP),
            did: latest(did.map(plain).collect()),
            next: ahead.map(|(_, step)| plain(step)).take(AHEAD).collect(),
        })
    }
}

/// The newest of the finished steps.
fn latest(mut did: Vec<String>) -> Vec<String> {
    did.split_off(did.len().saturating_sub(AHEAD))
}

/// The tick boxes of a Markdown checklist as progress, in the form that [`Progress::read`] takes; null without any.
pub fn ticked(text: &str) -> Value {
    static BOX: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"^\s*(?:[-*+]|\d+[.)])\s+\[([ xX~/-])\]\s+(\S.*)$").ok());
    let Some(pattern) = BOX.as_ref() else {
        return Value::Null;
    };
    let (mut done, mut of) = (0_u64, 0_u64);
    let mut did = Vec::new();
    let mut under_way = None;
    let mut ahead = Vec::new();
    let mut is_code = false;
    for line in text.lines() {
        if line.trim_start().starts_with("```") {
            is_code = !is_code;
        }
        let Some(found) = pattern.captures(line).filter(|_| !is_code) else {
            continue;
        };
        let step = found.get(2).map_or("", |step| step.as_str());
        of += 1;
        match found.get(1).map_or(" ", |mark| mark.as_str()) {
            "x" | "X" => {
                done += 1;
                did.push(plain_step(step));
            }
            mark => {
                if mark != " " && under_way.is_none() {
                    under_way = Some(ahead.len());
                }
                ahead.push(step);
            }
        }
    }
    if of == 0 {
        return Value::Null;
    }
    // Without a mark for the step under way it is the first one that is open.
    let now = if ahead.is_empty() {
        String::new()
    } else {
        plain_step(ahead.remove(under_way.unwrap_or_default()))
    };
    let next: Vec<String> = ahead.into_iter().take(AHEAD).map(plain_step).collect();
    serde_json::json!({ "done": done, "of": of, "now": now, "did": latest(did), "next": next })
}

/// What a step is, without the notes behind it: no brackets, no second half. What is left must still say
/// something: "The skill, its evals and docs" stays whole.
fn plain_step(step: &str) -> String {
    /// A step longer than this many characters is cut where a shorter one is not.
    const LONG: usize = 70;
    let whole = sentence(step);
    let is_long = whole.chars().count() > LONG;
    let ends = [
        " (",
        "; ",
        ": ",
        " - ",
        " \u{2013} ",
        " \u{2014} ",
        " \u{2192} ",
        ", ",
    ];
    ends.iter()
        .filter(|end| is_long || **end != ", ")
        .filter_map(|end| whole.find(end))
        .filter_map(|at| whole.get(..at))
        .filter(|start| start.split_whitespace().count() > if is_long { 1 } else { 2 })
        .min_by_key(|start| start.len())
        .map_or_else(|| whole.clone(), str::to_owned)
}

/// Steps finished over working time: what an estimate of the time left is derived from.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
pub struct Pace {
    /// Steps finished since its progress was first heard.
    pub steps: u64,
    /// Seconds of work in that time.
    pub seconds: f64,
}

/// What became of a tool call.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Outcome {
    Good,
    Failed,
    /// It came back, and nothing says how it went.
    Unknown,
}

/// A task of Claude Code's own list, which it makes and changes one by one.
#[derive(Clone, Debug, Default)]
struct Task {
    words: String,
    now: String,
    status: String,
}

/// A tool call that has not come back yet.
#[derive(Clone, Debug)]
pub struct Call {
    id: String,
    /// When it started.
    pub at: f64,
    /// The kind of work.
    pub kind: Kind,
    /// One line on it.
    pub text: String,
    commits: bool,
    subject: Option<String>,
    pushes: bool,
    /// What was asked of the list of tasks: a new one, or a change of one.
    task: Option<Value>,
}

/// What a record has told so far.
#[derive(Debug)]
pub struct Record {
    /// The file.
    pub path: PathBuf,
    /// The session's or the helper's own ID.
    pub id: String,
    /// The session that started this helper.
    pub parent: Option<String>,
    /// Who wrote it.
    pub harness: Harness,
    /// Tool calls under way, oldest first.
    pub open: Vec<Call>,
    /// The time of the newest row.
    pub last: f64,
    /// The time of the first row that was read.
    pub started: f64,
    /// Whether the turn has ended.
    pub ended: bool,
    /// The folder it works in.
    pub folder: String,
    /// The session's title.
    pub title: String,
    /// The first sentence of what it said last, and when.
    pub said: (String, f64),
    /// The first sentence of the last real request of its person.
    pub asked: String,
    /// What the last tool of its did that came back.
    pub did: String,
    /// When its newest tool call started.
    pub last_call: f64,
    /// When a tool last failed, a commit last succeeded and a push last succeeded.
    pub failed: f64,
    /// See `failed`.
    pub saved: f64,
    /// See `failed`.
    pub sent: f64,
    /// What the last commit says, and what it was doing when a tool last failed.
    pub subject: String,
    /// See `subject`.
    pub failing: String,
    /// The model that answers, as its harness names it.
    pub model: String,
    /// How hard it thinks, as its harness names it.
    pub effort: String,
    /// What it told last of its usage limits; only Codex does.
    pub limits: Vec<Limit>,
    /// Commits since the last push.
    pub shelf: u32,
    /// Progress from its to-do list.
    pub todo: Option<Progress>,
    tasks: BTreeMap<u64, Task>,
    /// Progress files that are its own, with the time it last wrote each.
    pub quests: BTreeMap<PathBuf, f64>,
    /// The folder its harness gave it for notes, once it was seen to use it.
    pub desk: Option<PathBuf>,
    /// Every progress file it ever wrote.
    pub wrote: BTreeSet<PathBuf>,
    /// Its progress over time: when it was told, and the steps done by then.
    pub history: Vec<(f64, u64)>,
    /// Seconds without any work since the first of those.
    pub idle: f64,
    /// When the process behind it was found gone.
    pub gone: f64,
    home: PathBuf,
    at: Option<u64>,
    rest: Vec<u8>,
    is_mid_line: bool,
    message: String,
}

impl Record {
    /// A record nothing was read of yet.
    pub fn new(
        path: PathBuf,
        id: String,
        parent: Option<String>,
        harness: Harness,
        home: &Path,
    ) -> Self {
        Self {
            path,
            id,
            parent,
            harness,
            open: Vec::new(),
            last: 0.0,
            started: 0.0,
            ended: false,
            folder: String::new(),
            title: String::new(),
            said: (String::new(), 0.0),
            asked: String::new(),
            did: String::new(),
            last_call: 0.0,
            failed: 0.0,
            saved: 0.0,
            subject: String::new(),
            failing: String::new(),
            sent: 0.0,
            model: String::new(),
            effort: String::new(),
            limits: Vec::new(),
            shelf: 0,
            todo: None,
            tasks: BTreeMap::new(),
            quests: BTreeMap::new(),
            desk: None,
            wrote: BTreeSet::new(),
            history: Vec::new(),
            idle: 0.0,
            gone: 0.0,
            home: home.to_owned(),
            at: None,
            rest: Vec::new(),
            is_mid_line: false,
            message: String::new(),
        }
    }

    /// Take in what was added since the last look.
    pub fn read(&mut self) -> io::Result<()> {
        let size = std::fs::metadata(&self.path)?.len();
        let at = match self.at {
            Some(at) if at <= size => at,
            _ => {
                // new, or started over
                self.rest.clear();
                self.is_mid_line = size > TAIL;
                size.saturating_sub(TAIL)
            }
        };
        self.at = Some(at);
        if at == size {
            return Ok(());
        }
        let mut file = File::open(&self.path)?;
        file.seek(SeekFrom::Start(at))?;
        let read = file.take(size - at).read_to_end(&mut self.rest)?;
        self.at = Some(at + u64::try_from(read).unwrap_or_default());
        let Some(end) = self.rest.iter().rposition(|byte| *byte == b'\n') else {
            return Ok(());
        };
        let rest = self.rest.split_off(end + 1);
        let whole = std::mem::replace(&mut self.rest, rest);
        let cut = usize::from(std::mem::take(&mut self.is_mid_line)); // its start was not read
        for line in whole.split(|byte| *byte == b'\n').skip(cut) {
            if self.is_wanted(line)
                && let Ok(row) = serde_json::from_slice::<Value>(line)
            {
                match self.harness {
                    Harness::Claude => self.take_claude(&row),
                    Harness::Codex => self.take_codex(&row),
                    Harness::Antigravity => self.take_antigravity(&row),
                }
            }
        }
        Ok(())
    }

    /// Most of a record's bytes are copies of requests; those lines are not worth parsing.
    fn is_wanted(&self, line: &[u8]) -> bool {
        let head = line.get(..HEAD).unwrap_or(line);
        let holds = |bytes: &[u8], word: &[u8]| bytes.windows(word.len()).any(|part| part == word);
        match self.harness {
            Harness::Claude => {
                !holds(head, br#""type":"api-request"#)
                    && [
                        br#""type":"assistant""#.as_slice(),
                        br#""type":"user""#,
                        br#""type":"custom-title""#,
                        br#""type":"ai-title""#,
                    ]
                    .iter()
                    .any(|word| holds(line, word))
            }
            Harness::Antigravity => true,
            Harness::Codex => [
                br#""session_meta""#.as_slice(),
                br#""turn_context""#,
                br#""response_item""#,
                br#""event_msg""#,
            ]
            .iter()
            .any(|word| holds(head, word)),
        }
    }

    fn begin(&mut self, id: &str, name: &str, given: &Value, at: f64) {
        let (kind, text) = work::describe(name, given);
        let command = work::command(name, given);
        let (commits, pushes) = command.as_deref().map(work::ships).unwrap_or_default();
        let plan = match name {
            "TodoWrite" => Progress::of_list(&given["todos"], "content"),
            "update_plan" => Progress::of_list(&given["plan"], "step"),
            _ => None,
        };
        if let Some(plan) = plan {
            self.plan(plan, at);
        }
        if self.desk.is_none() && self.parent.is_none() {
            self.desk = work::desk(given, &self.id);
        }
        if let Some(path) = work::progress_file(name, given, &self.folder, &self.home) {
            if let Some(done) = written_steps(given) {
                self.tell_progress(at, done);
            }
            self.wrote.insert(path.clone());
            self.quests.insert(path, at);
        }
        self.open.retain(|call| call.id != id);
        self.open.push(Call {
            id: id.to_owned(),
            at,
            kind,
            text,
            commits,
            subject: command
                .as_deref()
                .filter(|_| commits)
                .and_then(work::subject),
            pushes,
            task: matches!(name, "TaskCreate" | "TaskUpdate").then(|| given.clone()),
        });
        self.last_call = self.last_call.max(at);
        self.ended = false;
    }

    fn plan(&mut self, plan: Progress, at: f64) {
        self.tell_progress(at, plan.done);
        self.todo = Some(plan);
    }

    /// Take in a change of its list of tasks. The number of a new one is only in the answer.
    fn take_task(&mut self, given: &Value, answer: &str, at: f64) {
        static NUMBER: LazyLock<Option<Regex>> = LazyLock::new(|| Regex::new(r"Task #(\d+)").ok());
        let told = given["taskId"]
            .as_str()
            .map(str::to_owned)
            .or_else(|| given["taskId"].as_u64().map(|id| id.to_string()));
        let is_new = told.is_none();
        let made = || {
            Some(
                NUMBER
                    .as_ref()?
                    .captures(answer)?
                    .get(1)?
                    .as_str()
                    .to_owned(),
            )
        };
        let Some(id) = told.or_else(made).and_then(|id| id.parse::<u64>().ok()) else {
            return;
        };
        if given["status"] == "deleted" {
            self.tasks.remove(&id);
        } else if is_new || self.tasks.contains_key(&id) {
            let task = self.tasks.entry(id).or_default();
            for (part, key) in [
                (&mut task.words, "subject"),
                (&mut task.now, "activeForm"),
                (&mut task.status, "status"),
            ] {
                if let Some(words) = given[key].as_str() {
                    words.clone_into(part);
                }
            }
        }
        let steps = self.tasks.values().map(|task| {
            let now = Some(&task.now).filter(|now| !now.is_empty());
            serde_json::json!({ "content": task.words, "status": task.status, "activeForm": now })
        });
        if let Some(plan) = Progress::of_list(&steps.collect(), "content") {
            self.plan(plan, at);
        }
    }

    /// Note the time of a row. A long silence with no tool running was no working time.
    fn hear_at(&mut self, at: f64) {
        if !self.history.is_empty() && self.open.is_empty() && at - self.last > IDLE {
            self.idle += at - self.last;
        }
        self.last = self.last.max(at);
        if self.started <= 0.0 {
            self.started = at;
        }
    }

    /// Note how far it is; a smaller figure than before means that it counts anew.
    pub fn tell_progress(&mut self, at: f64, done: u64) {
        match self.history.last() {
            Some((_, before)) if *before == done => return,
            Some((_, before)) if *before < done => {}
            _ => {
                self.history.clear();
                self.idle = 0.0;
            }
        }
        self.history.push((at, done));
    }

    /// How fast it works; `None` before its progress is known.
    pub fn pace(&self, now: f64) -> Option<Pace> {
        let ((start, first), (_, newest)) = (*self.history.first()?, *self.history.last()?);
        let end = if self.ended { self.last } else { now };
        Some(Pace {
            steps: newest - first,
            seconds: (end - start - self.idle).max(0.0).round(),
        })
    }

    fn finish(&mut self, id: &str, at: f64, outcome: Outcome, answer: &str) {
        let Some(place) = self.open.iter().position(|call| call.id == id) else {
            return;
        };
        let call = self.open.remove(place);
        if call.kind == Kind::Ask {
            // What was asked is over, and a person who says no is no failure.
            "Your answer".clone_into(&mut self.did);
            return;
        }
        self.did.clone_from(&call.text);
        if outcome == Outcome::Failed {
            self.failed = at;
            self.failing = call.text;
            return;
        }
        if let Some(given) = &call.task {
            self.take_task(given, answer, at);
        }
        // Without word of how it went, only what git itself printed shows that it did it.
        if call.commits && (outcome == Outcome::Good || has_line(answer, &COMMITTED)) {
            self.saved = at;
            self.subject = call.subject.unwrap_or_default();
            self.shelf += 1;
        }
        if call.pushes && (outcome == Outcome::Good || has_line(answer, &PUSHED)) {
            self.sent = at;
            self.shelf = 0;
        }
    }

    fn take_claude(&mut self, row: &Value) {
        match row["type"].as_str() {
            Some("custom-title") => {
                if let Some(title) = row["customTitle"].as_str() {
                    title.clone_into(&mut self.title);
                }
                return;
            }
            Some("ai-title") if self.title.is_empty() => {
                row["aiTitle"]
                    .as_str()
                    .unwrap_or_default()
                    .clone_into(&mut self.title);
                return;
            }
            Some("assistant" | "user") => {}
            _ => return,
        }
        let Some(at) = epoch(row["timestamp"].as_str().unwrap_or_default()) else {
            return;
        };
        self.hear_at(at);
        if let Some(folder) = row["cwd"].as_str() {
            folder.clone_into(&mut self.folder);
        }
        let said = &row["message"];
        if row["type"] == "user" {
            self.take_answer(&said["content"], at);
            // The summary after a compaction stands there as if its person had said it.
            let is_own = row["isMeta"] == true || row["isCompactSummary"] == true;
            if !is_own && row["origin"].is_null() {
                self.hear(&said["content"]);
            }
            return;
        }
        // What the harness writes itself carries a name in angle brackets.
        if let Some(model) = said["model"].as_str().filter(|name| !name.starts_with('<')) {
            model.clone_into(&mut self.model);
            if let Some(effort) = row["effort"].as_str() {
                effort.clone_into(&mut self.effort);
            }
        }
        let message = said["id"].as_str().unwrap_or_default();
        if message != self.message {
            // A new answer from the model: whatever was open before it is over.
            message.clone_into(&mut self.message);
            self.open.clear();
        }
        for part in said["content"].as_array().into_iter().flatten() {
            match part["type"].as_str() {
                Some("text") => self.say(part["text"].as_str().unwrap_or_default(), at),
                Some("tool_use") => {
                    let id = part["id"].as_str().unwrap_or_default();
                    self.begin(
                        id,
                        part["name"].as_str().unwrap_or_default(),
                        &part["input"],
                        at,
                    );
                }
                _ => {}
            }
        }
        self.ended = matches!(
            said["stop_reason"].as_str(),
            Some("end_turn" | "stop_sequence" | "refusal")
        );
    }

    /// A request of its person, for the line that says what it works on.
    fn hear(&mut self, content: &Value) {
        let parts = content.as_array().into_iter().flatten();
        let last = parts.filter_map(|part| part["text"].as_str()).next_back();
        let Some(words) = content.as_str().or(last) else {
            return;
        };
        // What the harness adds stands in angle brackets; "yes, go on" says nothing about the work.
        let words = sentence(words.split('<').next().unwrap_or_default());
        if words.split_whitespace().count() > 3 && !words.starts_with('[') {
            self.asked = capital(&words);
        }
    }

    /// What came back to the model: results of its tools, or words from its person.
    fn take_answer(&mut self, content: &Value, at: f64) {
        let mut words = content.as_str();
        for part in content.as_array().into_iter().flatten() {
            if part["type"] == "tool_result" {
                let id = part["tool_use_id"].as_str().unwrap_or_default();
                let outcome = if part["is_error"] == true {
                    Outcome::Failed
                } else {
                    Outcome::Good
                };
                self.finish(id, at, outcome, &plain(&part["content"]));
            } else if part["type"] == "text" {
                words = part["text"].as_str();
            }
        }
        if let Some(words) = words {
            self.open.clear();
            self.ended = words.starts_with("[Request interrupted");
        }
    }

    fn take_codex(&mut self, row: &Value) {
        let at = epoch(row["timestamp"].as_str().unwrap_or_default()).unwrap_or_default();
        let about = &row["payload"];
        if matches!(row["type"].as_str(), Some("session_meta" | "turn_context")) {
            if let Some(folder) = about["cwd"].as_str() {
                folder.clone_into(&mut self.folder);
            }
            if let Some(model) = about["model"].as_str() {
                model.clone_into(&mut self.model);
            }
            if let Some(effort) = about["effort"].as_str() {
                effort.clone_into(&mut self.effort);
            }
            if self.started <= 0.0 {
                self.started = at;
            }
            return;
        }
        self.hear_at(at);
        if about["type"] == "token_count" {
            let told = limits::of_codex(&about["rate_limits"], at);
            if !told.is_empty() {
                self.limits = told;
            }
            return;
        }
        let id = about["call_id"].as_str().unwrap_or_default();
        match about["type"].as_str() {
            Some("task_started" | "user_message") => {
                self.hear(&about["message"]);
                self.ended = false;
                self.open.clear();
            }
            Some("task_complete" | "turn_aborted") => {
                self.ended = true;
                self.open.clear();
            }
            Some("function_call" | "custom_tool_call") => {
                let raw = about["arguments"]
                    .as_str()
                    .or_else(|| about["input"].as_str());
                let raw = raw.unwrap_or_default();
                let name = about["name"].as_str().unwrap_or_default();
                if let Ok(given) = serde_json::from_str::<Value>(raw) {
                    self.begin(id, name, &given, at);
                } else if let Some(command) = scripted(raw) {
                    self.begin(id, "shell", &serde_json::json!({ "command": command }), at);
                } else if raw.starts_with("*** Begin Patch") {
                    self.begin(id, "apply_patch", &serde_json::json!({ "patch": raw }), at);
                } else {
                    self.begin(id, name, &Value::Null, at);
                }
            }
            Some("function_call_output" | "custom_tool_call_output") => {
                let answer = plain(&about["output"]);
                self.finish(id, at, codex_outcome(&answer), &answer);
            }
            Some("message") if about["role"] == "assistant" => {
                for part in about["content"].as_array().into_iter().flatten() {
                    self.say(part["text"].as_str().unwrap_or_default(), at);
                }
            }
            _ => {}
        }
    }

    /// Antigravity writes a row for each step: what the model asked for, then a row for each result.
    fn take_antigravity(&mut self, row: &Value) {
        let at = epoch(row["created_at"].as_str().unwrap_or_default()).unwrap_or_default();
        self.hear_at(at);
        match row["type"].as_str() {
            Some("USER_INPUT") => {
                let asked = row["content"].as_str().unwrap_or_default();
                self.hear(&Value::from(
                    asked.trim_start().trim_start_matches("<USER_REQUEST>"),
                ));
                self.ended = false;
                self.open.clear();
            }
            Some("PLANNER_RESPONSE") => {
                self.open.clear();
                if let Some(model) = row["model"].as_str() {
                    // Its models carry the effort at the end of their name.
                    let ends = ["minimal", "low", "medium", "high", "xhigh", "max"];
                    let split = model.rsplit_once('-').filter(|(_, end)| ends.contains(end));
                    let (model, effort) = split.unwrap_or((model, ""));
                    model.clone_into(&mut self.model);
                    effort.clone_into(&mut self.effort);
                }
                self.say(row["content"].as_str().unwrap_or_default(), at);
                let calls = row["tool_calls"]
                    .as_array()
                    .filter(|calls| !calls.is_empty());
                self.ended = calls.is_none();
                // The results come back in the order of the calls, and the first is the one to show.
                for (place, call) in calls.into_iter().flatten().enumerate() {
                    let (name, given) = work::from_antigravity(call);
                    self.begin(&place.to_string(), &name, &given, at);
                }
                self.open.reverse();
            }
            Some("GENERIC") if row["status"] != "RUNNING" => {
                if let Some(id) = self.open.last().map(|call| call.id.clone()) {
                    let outcome = if row["status"] == "ERROR" {
                        Outcome::Failed
                    } else {
                        Outcome::Good
                    };
                    self.finish(&id, at, outcome, "");
                }
            }
            Some("ERROR_MESSAGE") => {
                self.failed = at;
                self.ended = true;
                self.open.clear();
            }
            _ => {}
        }
    }

    fn say(&mut self, words: &str, at: f64) {
        let words = sentence(words);
        if !words.is_empty() {
            self.said = (words, at);
        }
    }
}

/// Git's own line for a new commit, and for a branch that it pushed.
static COMMITTED: LazyLock<Option<Regex>> =
    LazyLock::new(|| Regex::new(r"(?m)^\[[^\]\n]+ [0-9a-f]{7,40}\] ").ok());
/// See `COMMITTED`.
static PUSHED: LazyLock<Option<Regex>> = LazyLock::new(|| {
    Regex::new(
        r"(?m)^\s*[ *+]?\s*(?:[0-9a-f]{7,40}\.{2,3}[0-9a-f]{7,40}|\[new branch\])\s+\S+ -> \S+",
    )
    .ok()
});

fn has_line(text: &str, line: &LazyLock<Option<Regex>>) -> bool {
    line.as_ref().is_some_and(|line| line.is_match(text))
}

/// The words of a tool's answer, which is a text or a list of parts.
fn plain(answer: &Value) -> String {
    /// What says how it went stands at the start or the end of it.
    const END: usize = 4000;
    let mut whole = answer.as_str().map(str::to_owned).unwrap_or_default();
    for part in answer.as_array().into_iter().flatten() {
        whole.push_str(part["text"].as_str().unwrap_or_default());
        whole.push('\n');
    }
    let long = whole.chars().count();
    if long <= 2 * END {
        return whole;
    }
    let start = whole.chars().take(END);
    start.chain(whole.chars().skip(long - END)).collect()
}

/// How a call of Codex went, by the words that its tools use for it.
fn codex_outcome(answer: &str) -> Outcome {
    static CODE: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(r#"(?i)(?:exited with code|exit code:?|"exit_code"\s*:)\s*(-?\d+)"#).ok()
    });
    if answer.starts_with("Script failed") {
        return Outcome::Failed;
    }
    let codes = CODE.as_ref().map(|code| code.captures_iter(answer));
    let mut outcome = Outcome::Unknown;
    for code in codes.into_iter().flatten() {
        if code.get(1).is_some_and(|code| code.as_str() != "0") {
            return Outcome::Failed;
        }
        outcome = Outcome::Good;
    }
    outcome
}

/// The figure after "done" in a progress file that is being written.
fn written_steps(given: &Value) -> Option<u64> {
    static DONE: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"done\W{1,5}(\d{1,4})\b").ok());
    let text = given["content"]
        .as_str()
        .or_else(|| given["command"].as_str())?;
    DONE.as_ref()?.captures(text)?.get(1)?.as_str().parse().ok()
}

/// Codex's `exec` takes a small script; the command in it is what matters.
fn scripted(script: &str) -> Option<String> {
    static COMMAND: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r#"\bcmd\s*:\s*("(?:[^"\\]|\\.)*")"#).ok());
    let found = COMMAND.as_ref()?.captures(script)?.get(1)?;
    serde_json::from_str(found.as_str()).ok()
}

/// The first sentence of what an agent said, without Markdown.
fn sentence(words: &str) -> String {
    static LINK: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"\[([^\]]*)\]\([^)]*\)").ok());
    let line = words
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    if line.starts_with("```") || line.starts_with('|') {
        return String::new();
    }
    let line = LINK
        .as_ref()
        .map_or_else(|| line.into(), |link| link.replace_all(line, "$1"));
    let line: String = line
        .chars()
        .filter(|letter| !matches!(letter, '*' | '`' | '#' | '>'))
        .collect();
    let line = line.trim_matches(|letter: char| letter == '-' || letter.is_whitespace());
    let mut first = String::new();
    for word in line.split_whitespace() {
        if !first.is_empty() {
            first.push(' ');
        }
        first.push_str(word);
        // One word before a colon is only the name of what follows.
        let is_end = word.ends_with(['.', '!', '?']) || word.ends_with(':') && first.contains(' ');
        if is_end && word.chars().count() > 2 {
            break;
        }
    }
    short(first.trim_end_matches([':', '.']), SENTENCE)
}

/// Seconds since 1970 for `2026-01-31T12:00:00.123Z`, or with an offset such as `+02:00` in the end.
pub fn epoch(stamp: &str) -> Option<f64> {
    let (date, time) = stamp.split_once('T')?;
    let (time, offset) = if let Some(time) = time.strip_suffix('Z') {
        (time, 0)
    } else {
        let (time, offset) = time.split_at_checked(time.rfind(['+', '-'])?)?;
        let (hours, minutes) = offset.split_once(':')?;
        let hours = hours.parse::<i32>().ok()?;
        let minutes = minutes.parse::<i32>().ok()?;
        (
            time,
            hours * 60
                + if offset.starts_with('-') {
                    -minutes
                } else {
                    minutes
                },
        )
    };
    let mut date = date.splitn(3, '-').map(str::parse::<i32>);
    let (year, month, day) = (date.next()?.ok()?, date.next()?.ok()?, date.next()?.ok()?);
    let mut time = time.splitn(3, ':');
    let hour = time.next()?.parse::<i32>().ok()?;
    let minute = time.next()?.parse::<i32>().ok()?;
    let second = time.next()?.parse::<f64>().ok()?;
    if !(1..=12).contains(&month) || !(1970..=9999).contains(&year) {
        return None;
    }
    // Days in the civil calendar, with the year counted from March.
    let shifted = if month > 2 { year } else { year - 1 };
    let month = (month + 9) % 12;
    let days =
        365 * shifted + shifted / 4 - shifted / 100 + shifted / 400 + (153 * month + 2) / 5 + day
            - 719_469;
    let minutes = f64::from(hour * 60 + minute - offset);
    Some(f64::from(days).mul_add(86_400.0, minutes * 60.0) + second)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::Write;

    fn at(second: u32) -> String {
        format!("2026-01-31T12:00:{second:02}.500Z")
    }

    fn row(kind: &str, second: u32, message: &Value) -> String {
        let row =
            json!({"type": kind, "timestamp": at(second), "cwd": "/work/app", "message": message});
        format!("{row}\n")
    }

    fn uses(id: &str, message: &str, name: &str, input: &Value, second: u32) -> String {
        let part = json!({"type": "tool_use", "id": id, "name": name, "input": input});
        row(
            "assistant",
            second,
            &json!({"id": message, "content": [part], "stop_reason": "tool_use"}),
        )
    }

    fn answers(id: &str, has_failed: bool, second: u32) -> String {
        let part = json!({"type": "tool_result", "tool_use_id": id, "is_error": has_failed});
        row("user", second, &json!({ "content": [part] }))
    }

    fn record(harness: Harness) -> (tempfile::NamedTempFile, Record) {
        let file = tempfile::NamedTempFile::new().unwrap();
        let path = file.path().to_owned();
        (
            file,
            Record::new(path, "one".into(), None, harness, Path::new("/home/me")),
        )
    }

    #[test]
    fn stamps_become_seconds() {
        assert_eq!(epoch("1970-01-01T00:00:00Z"), Some(0.0));
        assert_eq!(epoch("2000-02-29T12:30:15.5Z"), Some(951_827_415.5));
        assert_eq!(epoch("2026-12-31T23:59:59Z"), Some(1_798_761_599.0));
        assert_eq!(epoch("yesterday"), None);
    }

    #[test]
    fn a_line_counts_once_and_only_when_it_is_whole() {
        let (mut file, mut record) = record(Harness::Claude);
        let line = uses("t1", "m1", "Read", &json!({"file_path": "/a/b.rs"}), 1);
        let (start, end) = line.split_at(40);
        file.write_all(start.as_bytes()).unwrap();
        record.read().unwrap();
        assert!(record.open.is_empty());
        file.write_all(end.as_bytes()).unwrap();
        record.read().unwrap();
        record.read().unwrap();
        assert_eq!(record.open.len(), 1);
        assert_eq!(record.open[0].text, "Reading b.rs");
        assert_eq!(record.folder, "/work/app");
    }

    #[test]
    fn commits_wait_on_the_shelf_until_a_push() {
        let (mut file, mut record) = record(Harness::Claude);
        let git = |words: &str| json!({ "command": format!("git {words}") });
        file.write_all(uses("t1", "m1", "Bash", &git("commit -m x"), 1).as_bytes())
            .unwrap();
        file.write_all(answers("t1", true, 2).as_bytes()).unwrap();
        record.read().unwrap();
        assert_eq!(
            (record.shelf, record.saved > 0.0, record.failed > 0.0),
            (0, false, true)
        );
        file.write_all(uses("t2", "m2", "Bash", &git("commit -m x"), 3).as_bytes())
            .unwrap();
        file.write_all(answers("t2", false, 4).as_bytes()).unwrap();
        record.read().unwrap();
        assert_eq!((record.shelf, record.saved > 0.0), (1, true));
        file.write_all(uses("t3", "m3", "Bash", &git("push"), 5).as_bytes())
            .unwrap();
        file.write_all(answers("t3", false, 6).as_bytes()).unwrap();
        record.read().unwrap();
        assert_eq!((record.shelf, record.sent > record.saved), (0, true));
    }

    #[test]
    fn codex_claims_a_commit_only_when_it_went_well() {
        for (answer, saved, failed) in [
            (
                "Process exited with code 1\nOutput:\nnothing to commit",
                false,
                true,
            ),
            ("Process exited with code 0\nOutput:\n", true, false),
            ("Script completed\nOutput:\n", false, false),
            (
                "Script completed\nOutput:\n[main 1a2b3c4d] add a bell\n 1 file changed",
                true,
                false,
            ),
            ("Script failed\nOutput:\n", false, true),
        ] {
            let (mut file, mut record) = record(Harness::Codex);
            let rows = [
                json!({"timestamp": at(1), "type": "response_item", "payload": {"type": "function_call", "call_id": "c",
                    "name": "shell", "arguments": json!({"command": "git commit -m 'add a bell'"}).to_string()}}),
                json!({"timestamp": at(2), "type": "response_item", "payload": {"type": "function_call_output",
                    "call_id": "c", "output": [{"type": "text", "text": answer}]}}),
            ];
            for row in rows {
                file.write_all(format!("{row}\n").as_bytes()).unwrap();
            }
            record.read().unwrap();
            assert_eq!(
                (record.saved > 0.0, record.failed > 0.0),
                (saved, failed),
                "{answer}"
            );
        }
    }

    #[test]
    fn tasks_made_one_by_one_are_progress() {
        let (mut file, mut record) = record(Harness::Claude);
        let mut step = 0;
        let mut act = |name: &str, given: &Value, answer: &str| {
            step += 1;
            let id = format!("t{step}");
            let part = json!({"type": "tool_result", "tool_use_id": id, "content": answer});
            file.write_all(uses(&id, &format!("m{step}"), name, given, step).as_bytes())
                .unwrap();
            file.write_all(row("user", step, &json!({ "content": [part] })).as_bytes())
                .unwrap();
        };
        act(
            "TaskCreate",
            &json!({"subject": "Read it"}),
            "Task #1 created successfully: Read it",
        );
        act(
            "TaskCreate",
            &json!({"subject": "Mend it", "activeForm": "Mending it"}),
            "Task #2 created",
        );
        act(
            "TaskCreate",
            &json!({"subject": "Drop it"}),
            "Task #3 created",
        );
        act(
            "TaskUpdate",
            &json!({"taskId": "1", "status": "completed"}),
            "Updated task #1",
        );
        act(
            "TaskUpdate",
            &json!({"taskId": "2", "status": "in_progress"}),
            "Updated task #2",
        );
        act(
            "TaskUpdate",
            &json!({"taskId": "3", "status": "deleted"}),
            "Updated task #3",
        );
        record.read().unwrap();
        let plan = record.todo.unwrap();
        assert_eq!(
            (plan.done, plan.of, plan.now.as_str()),
            (1, 2, "Mending it")
        );
    }

    #[test]
    fn a_turn_ends_and_starts_again() {
        let (mut file, mut record) = record(Harness::Claude);
        let said = json!({"id": "m1", "content": [{"type": "text", "text": "**Done.** All is well."}], "stop_reason": "end_turn"});
        file.write_all(row("assistant", 1, &said).as_bytes())
            .unwrap();
        record.read().unwrap();
        assert!(record.ended);
        assert_eq!(record.said.0, "Done");
        assert_eq!(record.asked, "");
        let asked =
            json!({"content": "mend the *parser*, please. Then rest <reminder>x</reminder>"});
        file.write_all(row("user", 2, &asked).as_bytes()).unwrap();
        file.write_all(row("user", 2, &json!({"content": "go on"})).as_bytes())
            .unwrap();
        record.read().unwrap();
        assert!(!record.ended);
        assert_eq!(record.asked, "Mend the parser, please"); // "go on" is no job
        let summary = json!({"type": "user", "timestamp": at(3), "isCompactSummary": true,
            "message": {"content": "This session is being continued from a previous one."}});
        file.write_all(format!("{summary}\n").as_bytes()).unwrap();
        record.read().unwrap();
        assert_eq!(record.asked, "Mend the parser, please");
    }

    #[test]
    fn a_to_do_list_is_progress() {
        let (mut file, mut record) = record(Harness::Claude);
        let todos = json!({"todos": [
            {"content": "Read it", "status": "completed"},
            {"content": "Mend it", "status": "in_progress", "activeForm": "Mending it"},
            {"content": "Check it", "status": "pending"},
        ]});
        file.write_all(uses("t1", "m1", "TodoWrite", &todos, 1).as_bytes())
            .unwrap();
        record.read().unwrap();
        assert_eq!(
            record.todo,
            Some(Progress {
                done: 1,
                of: 3,
                now: "Mending it".into(),
                did: vec!["Read it".into()],
                next: vec!["Check it".into()],
            })
        );
    }

    #[test]
    fn a_checklist_is_progress() {
        let list = "# Plan\n- [x] Read it\n  * [X] And that\n1. [ ] **Mend** the map: with care\n- [ ] Check it\n\
                    ```\n- [ ] an example\n```\n- a plain line\n";
        assert_eq!(
            ticked(list),
            json!({"done": 2, "of": 4, "now": "Mend the map", "did": ["Read it", "And that"], "next": ["Check it"]})
        );
        let marked = ticked("- [ ] One\n- [~] Two\n- [ ] Three");
        assert_eq!(marked["now"], "Two");
        assert_eq!(marked["next"], json!(["One", "Three"]));
        assert_eq!(ticked("- [x] One")["now"], "");
        assert_eq!(
            plain_step("Draw the map (again; see notes), then ship it"),
            "Draw the map"
        );
        for whole in ["The skill, its evals and docs", "Pets: a dog"] {
            assert_eq!(plain_step(whole), whole);
        }
        assert_eq!(ticked("no boxes"), Value::Null);
    }

    #[test]
    fn antigravity_is_read_too() {
        let (mut file, mut record) = record(Harness::Antigravity);
        let mut say = |kind: &str, second: u32, more: Value| {
            let mut row = json!({"type": kind, "status": "DONE", "created_at": at(second)});
            row.as_object_mut()
                .unwrap()
                .extend(more.as_object().unwrap().clone());
            file.write_all(format!("{row}\n").as_bytes()).unwrap();
        };
        let calls = json!([
            {"name": "run_command", "args": {"CommandLine": "\"cargo test\"", "toolSummary": "\"Test the parser\""}},
            {"name": "read_file", "args": {"Path": "\"/work/app/a.rs\""}},
        ]);
        say("USER_INPUT", 1, json!({"content": "mend it"}));
        say(
            "PLANNER_RESPONSE",
            2,
            json!({"model": "gemini-4-neon-high", "tool_calls": calls}),
        );
        record.read().unwrap();
        let shown = |record: &Record| {
            record
                .open
                .last()
                .map(|call| (call.kind, call.text.clone()))
        };
        assert_eq!(
            shown(&record),
            Some((Kind::Test, "Testing the parser".into()))
        );
        assert_eq!(
            (record.model.as_str(), record.effort.as_str()),
            ("gemini-4-neon", "high")
        );
        say("GENERIC", 3, json!({"content": "ok"}));
        record.read().unwrap();
        assert_eq!(shown(&record), Some((Kind::Read, "Reading a.rs".into())));
        say("GENERIC", 4, json!({"content": "ok"}));
        say("PLANNER_RESPONSE", 5, json!({"content": "All is well."}));
        record.read().unwrap();
        assert!(record.open.is_empty() && record.ended);
        assert_eq!(record.said.0, "All is well");
    }

    #[test]
    fn a_question_is_not_told_once_it_is_over() {
        for has_failed in [false, true] {
            let (mut file, mut record) = record(Harness::Claude);
            let asks = json!({ "questions": [{ "question": "Which wine for the feast?" }] });
            let row = uses("a", "m", "AskUserQuestion", &asks, 1);
            file.write_all(row.as_bytes()).unwrap();
            file.write_all(answers("a", has_failed, 2).as_bytes())
                .unwrap();
            record.read().unwrap();
            assert!(record.open.is_empty());
            assert_eq!(record.did, "Your answer");
            assert_eq!((record.failing.as_str(), record.failed), ("", 0.0));
        }
    }

    #[test]
    fn the_pace_comes_from_steps_over_working_time() {
        let (_file, mut record) = record(Harness::Claude);
        assert_eq!(record.pace(100.0), None);
        record.tell_progress(100.0, 1);
        record.tell_progress(700.0, 1);
        record.tell_progress(1300.0, 3);
        record.idle = 200.0;
        assert_eq!(
            record.pace(1900.0),
            Some(Pace {
                steps: 2,
                seconds: 1600.0
            })
        );
        record.tell_progress(2000.0, 0); // a new list
        assert_eq!(
            record.pace(2100.0),
            Some(Pace {
                steps: 0,
                seconds: 100.0
            })
        );
        let echo = json!({"command": r#"printf '{"done": 4, "of": 9}' > quest-a.json"#});
        assert_eq!(written_steps(&echo), Some(4));
    }

    #[test]
    fn progress_needs_the_agreed_form() {
        assert_eq!(
            Progress::read(&json!({"done": 9, "of": 3})),
            Some(Progress {
                done: 3,
                of: 3,
                now: String::new(),
                did: Vec::new(),
                next: Vec::new(),
            })
        );
        for broken in [
            json!({"done": 1}),
            json!({"done": 0, "of": 0}),
            json!({"done": "1", "of": 2}),
            json!([]),
        ] {
            assert_eq!(Progress::read(&broken), None, "{broken}");
        }
    }

    #[test]
    fn a_long_record_is_read_from_its_end() {
        let (mut file, mut record) = record(Harness::Claude);
        let old = uses("t0", "m0", "Read", &json!({"file_path": "/a/old.rs"}), 1);
        file.write_all(old.as_bytes()).unwrap();
        let filler = format!(
            "{{\"type\":\"api-request\",\"x\":\"{}\"}}\n",
            "y".repeat(1_000_000)
        );
        for _ in 0..5 {
            file.write_all(filler.as_bytes()).unwrap();
        }
        file.write_all(uses("t1", "m1", "Read", &json!({"file_path": "/a/new.rs"}), 2).as_bytes())
            .unwrap();
        record.read().unwrap();
        assert_eq!(
            record
                .open
                .iter()
                .map(|call| call.text.as_str())
                .collect::<Vec<_>>(),
            ["Reading new.rs"]
        );
    }

    #[test]
    fn codex_is_read_too() {
        let (mut file, mut record) = record(Harness::Codex);
        let mut say = |kind: &str, second: u32, payload: Value| {
            let row = json!({"timestamp": at(second), "type": kind, "payload": payload});
            file.write_all(format!("{row}\n").as_bytes()).unwrap();
        };
        say("session_meta", 1, json!({"cwd": "/work/app"}));
        say(
            "turn_context",
            1,
            json!({"cwd": "/work/app", "model": "gpt-6.2", "effort": "medium"}),
        );
        say("event_msg", 2, json!({"type": "task_started"}));
        let script = r#"text(await tools.exec_command({cmd:"cargo test \"a b\""}))"#;
        say(
            "response_item",
            3,
            json!({"type": "custom_tool_call", "call_id": "c1", "name": "exec", "input": script}),
        );
        record.read().unwrap();
        assert_eq!((record.open[0].kind, record.ended), (Kind::Test, false));
        assert_eq!(record.folder, "/work/app");
        assert_eq!(record.effort, "medium");
        say(
            "response_item",
            4,
            json!({"type": "custom_tool_call_output", "call_id": "c1"}),
        );
        let week =
            json!({"used_percent": 40.0, "window_minutes": 10080, "resets_at": 1_770_000_000});
        for told in [json!({"primary": week, "secondary": null}), Value::Null] {
            say(
                "event_msg",
                5,
                json!({"type": "token_count", "rate_limits": told}),
            );
        }
        say("event_msg", 5, json!({"type": "task_complete"}));
        record.read().unwrap();
        assert!(record.open.is_empty() && record.ended);
        let [limit] = &*record.limits else {
            panic!("{:?}", record.limits);
        };
        assert_eq!((limit.window, limit.used), (10080, 0.4));
    }
}
