//! Who is at work on this computer: running sessions and their helpers, grouped by project.

use crate::config::{Asked, called};
use crate::estimate::Estimate;
use crate::limits::{Limit, Limits};
use crate::record::{Harness, Pace, Progress, Record, ticked};
use crate::work::{self, Kind};
use crate::{capital, discreet, short};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::fs::{self, DirEntry, File};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Seconds between looks for new sessions.
const FIND: f64 = 1.0;
/// Seconds between looks for sessions that no running process announces.
const SWEEP: f64 = 5.0;
/// A record that nobody announces counts while it was written this recently.
const RECENT: f64 = 600.0;
/// Without a word and without a running tool for this long, an agent is quiet.
const QUIET: f64 = 300.0;
/// An agent that finished stays this long.
const LEAVE: f64 = 120.0;
/// So does one whose process ended.
const LEAVE_GONE: f64 = 60.0;
/// A session that waits for its person stays this long.
const LEAVE_IDLE: f64 = 1800.0;
/// An agent whose tool never came back.
const LEAVE_STUCK: f64 = 3.0 * 3600.0;
/// The newest folders of Codex records that are looked through each time: it makes one a day.
const CODEX_DAYS: usize = 3;
/// Seconds between looks through all of them, for an old session that goes on.
const CODEX_ALL: f64 = 60.0;
/// The first line of a Codex record is not longer than this many bytes.
const CODEX_HEAD: u64 = 2_000_000;
/// How many leaders above a helper are followed up to the session itself.
const DEPTH: usize = 8;
/// The longest title, in characters.
const TITLE: usize = 90;
/// The longest name before a colon, in characters.
const NAME: usize = 28;
/// No small JSON file is larger than this many bytes.
const SMALL: u64 = 5_000_000;

/// What the page shows of one agent.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Agent {
    /// Its session's or its own ID.
    pub id: String,
    /// The session it helps.
    pub parent: Option<String>,
    /// The harness it runs in.
    #[serde(default)]
    pub harness: Harness,
    /// The repository it works in.
    pub project: String,
    /// Its name.
    pub name: String,
    /// What it is there for, when that is known.
    pub job: String,
    /// The model it runs on, as its harness names it; empty before that is known.
    #[serde(default)]
    pub model: String,
    /// How hard it thinks, as its harness names it; empty when nobody told.
    #[serde(default)]
    pub effort: String,
    /// What it is doing.
    pub kind: Kind,
    /// The same in a line of words.
    pub text: String,
    /// Since when.
    pub since: f64,
    /// When it was first heard.
    pub started: f64,
    /// How far it is, when it tells.
    pub quest: Option<Progress>,
    /// How fast it works, once that is known.
    pub pace: Option<Pace>,
    /// When it last committed.
    pub saved: f64,
    /// When it last pushed.
    pub sent: f64,
    /// Its commits since then.
    pub shelf: u32,
    /// What its last commit says.
    #[serde(default)]
    pub subject: String,
    /// What it was doing when a tool of its last failed.
    #[serde(default)]
    pub failing: String,
    /// When a tool of its last failed.
    pub failed: f64,
    /// The computer it runs on; the server fills it in.
    #[serde(default)]
    pub machine: String,
}

/// Small files, JSON or checklists in Markdown, read again only when they changed.
#[derive(Debug, Default)]
struct Files(HashMap<PathBuf, (SystemTime, Value)>);

impl Files {
    /// Its contents; null when it is missing or broken.
    fn load(&mut self, path: &Path) -> &Value {
        let Some(about) = fs::metadata(path).ok().filter(|about| about.len() < SMALL) else {
            self.0.remove(path);
            return &Value::Null;
        };
        let stamp = about.modified().unwrap_or(UNIX_EPOCH);
        let known = self
            .0
            .entry(path.to_owned())
            .or_insert((UNIX_EPOCH, Value::Null));
        if known.0 != stamp {
            let read = fs::read(path).ok();
            let read = if path.extension().is_some_and(|end| end == "md") {
                read.map(|bytes| ticked(&String::from_utf8_lossy(&bytes)))
            } else {
                read.and_then(|bytes| serde_json::from_slice(&bytes).ok())
            };
            *known = (stamp, read.unwrap_or_default());
        }
        &known.1
    }
}

/// Where the harnesses keep their records.
#[derive(Clone, Debug)]
pub struct Places {
    /// The person's home folder.
    pub home: PathBuf,
    /// Claude Code's folder.
    pub claude: PathBuf,
    /// The file with what Claude Code knows about itself.
    pub claude_state: PathBuf,
    /// Codex's folder.
    pub codex: PathBuf,
    /// Antigravity's folders: of its command line, and of its app.
    pub antigravity: [PathBuf; 2],
    /// Where the Omarchy desktop keeps what is used of each harness's limits.
    pub usage: PathBuf,
    /// Where this program keeps what it is told of whole projects.
    pub estimates: PathBuf,
}

impl Places {
    /// The usual places, or where the harnesses' own variables point.
    pub fn usual() -> Self {
        let home = std::env::home_dir().unwrap_or_default();
        let at = |name: &str, usual: &str| {
            // An empty one counts as none, else the current folder would be meant.
            let set = std::env::var_os(name).filter(|set| !set.is_empty());
            set.map_or_else(|| home.join(usual), PathBuf::from)
        };
        Self {
            claude: at("CLAUDE_CONFIG_DIR", ".claude"),
            claude_state: at("CLAUDE_CONFIG_DIR", "").join(".claude.json"),
            usage: at("XDG_STATE_HOME", ".local/state").join("omarchy/agents/usage"),
            estimates: at("XDG_STATE_HOME", ".local/state").join("agent-sweatshop/estimates"),
            codex: at("CODEX_HOME", ".codex"),
            antigravity: ["antigravity-cli", "antigravity"]
                .map(|name| home.join(".gemini").join(name)),
            home,
        }
    }
}

/// The agents of one computer.
#[derive(Debug)]
pub struct Machine {
    places: Places,
    asked: Asked,
    sessions: HashMap<String, Value>,
    records: BTreeMap<String, Record>,
    folders: HashMap<String, String>,
    files: Files,
    limits: Limits,
    found: f64,
    swept: f64,
    swept_all: f64,
}

impl Machine {
    /// Nobody has been looked for yet.
    pub fn new(places: Places, asked: Asked) -> Self {
        Self {
            places,
            asked,
            sessions: HashMap::new(),
            records: BTreeMap::new(),
            folders: HashMap::new(),
            files: Files::default(),
            limits: Limits::default(),
            found: 0.0,
            swept: 0.0,
            swept_all: 0.0,
        }
    }

    /// Everyone who is at work now, oldest first.
    pub fn look(&mut self, now: f64) -> Vec<Agent> {
        if now - self.found >= FIND {
            self.found = now;
            self.find(now);
        }
        self.records.retain(|_, record| record.read().is_ok());
        self.share_out_quests();
        let ids: Vec<String> = self.records.keys().cloned().collect();
        let mut agents = Vec::new();
        for id in ids {
            if let Some(mut agent) = self.tell(&id, now) {
                if let (Some(quest), Some(record)) = (&agent.quest, self.records.get_mut(&id)) {
                    record.tell_progress(now, quest.done);
                    agent.pace = record.pace(now).map(coarse);
                }
                agents.push(agent);
            } else if !self.sessions.contains_key(&id)
                && self
                    .records
                    .get(&id)
                    .is_some_and(|record| now - record.last > LEAVE_STUCK)
            {
                self.records.remove(&id);
            }
        }
        say_who_waits(&mut agents);
        in_order(&mut agents);
        agents
    }

    /// How much of each harness's limits is spent.
    pub fn limits(&mut self, now: f64) -> Vec<Limit> {
        let records = self.records.values();
        let told = records.flat_map(|record| record.limits.iter().cloned());
        self.limits.look(&self.places, told.collect(), now)
    }

    /// What was said of whole projects, and still counts.
    pub fn estimates(&mut self, now: f64) -> Vec<Estimate> {
        let mut paths: Vec<PathBuf> = entries(&self.places.estimates)
            .map(|entry| entry.path())
            .filter(|path| path.extension().is_some_and(|end| end == "json"))
            .collect();
        paths.sort();
        let mut told = Vec::new();
        for path in paths {
            let read = serde_json::from_value::<Estimate>(self.files.load(&path).clone());
            if let Some(mut estimate) = read.ok().filter(|estimate| estimate.counts(now)) {
                let name = called(&self.asked.projects, &estimate.project).to_owned();
                estimate.project = name;
                estimate.basis = discreet(&estimate.basis);
                told.push(estimate);
            }
        }
        told
    }

    fn find(&mut self, now: f64) {
        let mut alive = HashMap::new();
        for entry in entries(&self.places.claude.join("sessions")) {
            let path = entry.path();
            if path.extension().is_some_and(|end| end == "json") {
                let about = self.files.load(&path);
                if let Some(id) = about["sessionId"].as_str().filter(|_| is_running(about)) {
                    alive.insert(id.to_owned(), about.clone());
                }
            }
        }
        for id in self.sessions.keys().filter(|id| !alive.contains_key(*id)) {
            if let Some(record) = self.records.get_mut(id) {
                record.gone = now;
            }
        }
        for id in alive.keys() {
            if let Some(record) = self.records.get_mut(id) {
                record.gone = 0.0;
            } else if let Some(path) = self.search(id) {
                self.add(path, id, None, Harness::Claude);
            }
        }
        self.sessions = alive;
        if now - self.swept >= SWEEP {
            self.swept = now;
            self.sweep(now);
        }
        let leaders: Vec<(String, PathBuf)> = self
            .records
            .values()
            .filter(|record| record.parent.is_none() && record.harness == Harness::Claude)
            .map(|record| {
                (
                    record.id.clone(),
                    record.path.with_extension("").join("subagents"),
                )
            })
            .collect();
        for (id, folder) in leaders {
            self.find_helpers(&id, &folder, now);
        }
    }

    fn add(&mut self, path: PathBuf, id: &str, parent: Option<&str>, harness: Harness) {
        let home = &self.places.home;
        self.records.entry(id.to_owned()).or_insert_with(|| {
            Record::new(
                path,
                id.to_owned(),
                parent.map(str::to_owned),
                harness,
                home,
            )
        });
    }

    fn search(&self, id: &str) -> Option<PathBuf> {
        let name = format!("{id}.jsonl");
        let folders = entries(&self.places.claude.join("projects"));
        folders
            .map(|folder| folder.path().join(&name))
            .find(|path| path.exists())
    }

    /// Sessions that no process announces: headless runs of older versions, Codex and Antigravity.
    fn sweep(&mut self, now: f64) {
        let is_recent = |entry: &DirEntry| {
            entry.path().extension().is_some_and(|end| end == "jsonl")
                && age(&entry.path(), now) < RECENT
        };
        let mut found = Vec::new();
        for folder in entries(&self.places.claude.join("projects")) {
            for entry in entries(&folder.path()).filter(is_recent) {
                found.push(entry.path());
            }
        }
        let is_all = now - self.swept_all >= CODEX_ALL;
        if is_all {
            self.swept_all = now;
        }
        let mut days = vec![self.places.codex.join("sessions")];
        for _ in ["year", "month", "day"] {
            days = days
                .iter()
                .flat_map(|folder| entries(folder))
                .map(|entry| entry.path())
                .collect();
            days.sort();
            if !is_all {
                days = days.split_off(days.len().saturating_sub(CODEX_DAYS));
            }
        }
        for day in days {
            for entry in entries(&day).filter(is_recent) {
                self.add_codex(entry.path());
            }
        }
        for path in found {
            let id = path
                .file_stem()
                .map(|name| name.to_string_lossy().into_owned());
            if let Some(id) = id {
                self.add(path, &id, None, Harness::Claude);
            }
        }
        self.sweep_antigravity(now);
    }

    /// A Codex record, whose first line says which session it is and which one it helps.
    fn add_codex(&mut self, path: PathBuf) {
        if self.records.values().any(|record| record.path == path) {
            return;
        }
        let mut line = Vec::new();
        let read = File::open(&path)
            .map(|file| BufReader::new(file.take(CODEX_HEAD)).read_until(b'\n', &mut line));
        let first: Value = read
            .ok()
            .and_then(|_| serde_json::from_slice(&line).ok())
            .unwrap_or_default();
        let about = &first["payload"];
        let name = path.file_stem().map(|name| name.to_string_lossy());
        let Some(id) = about["id"].as_str().or(name.as_deref()).map(str::to_owned) else {
            return;
        };
        self.add(
            path,
            &id,
            about["parent_thread_id"].as_str(),
            Harness::Codex,
        );
        if let Some(record) = self.records.get_mut(&id) {
            if let Some(name) = about["agent_nickname"].as_str() {
                name.clone_into(&mut record.title);
            }
            if let Some(folder) = about["cwd"].as_str() {
                folder.clone_into(&mut record.folder);
            }
        }
    }

    /// Antigravity keeps a folder for each conversation, and tells elsewhere where it works.
    fn sweep_antigravity(&mut self, now: f64) {
        for root in self.places.antigravity.clone() {
            for entry in entries(&root.join("brain")) {
                let desk = entry.path();
                let id = entry.file_name().to_string_lossy().into_owned();
                let path = desk.join(".system_generated/logs/transcript.jsonl");
                if !self.records.contains_key(&id) && age(&path, now) < RECENT {
                    self.add(path, &id, None, Harness::Antigravity);
                }
                let Some(record) = self.records.get_mut(&id) else {
                    continue;
                };
                let known = self
                    .files
                    .load(&root.join("cache/conversation_metadata.json"));
                let about = &known["conversations"][&id]["summary"];
                if let Some(title) = about["Title"].as_str() {
                    title.clone_into(&mut record.title);
                }
                let told = about["WorkspaceURIs"][0].as_str();
                if let Some(folder) = told.and_then(|folder| folder.strip_prefix("file://")) {
                    folder.clone_into(&mut record.folder);
                } else if let Some((folder, _)) = self
                    .files
                    .load(&root.join("cache/last_conversations.json"))
                    .as_object()
                    .into_iter()
                    .flatten()
                    .find(|(_, last)| **last == *id)
                {
                    folder.clone_into(&mut record.folder);
                }
                record.desk = Some(desk);
            }
        }
    }

    fn find_helpers(&mut self, leader: &str, folder: &Path, now: f64) {
        for entry in entries(folder) {
            let path = entry.path();
            if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                self.find_helpers(leader, &path, now);
                continue;
            }
            let Some(id) = path
                .file_stem()
                .map(|name| name.to_string_lossy().into_owned())
            else {
                continue;
            };
            let is_record =
                path.extension().is_some_and(|end| end == "jsonl") && id.starts_with("agent-");
            if !is_record || self.records.contains_key(&id) {
                continue;
            }
            let is_finished =
                self.files.load(&path.with_extension("meta.json"))["finished"] == true;
            if age(&path, now) < if is_finished { LEAVE } else { LEAVE_STUCK } {
                self.add(path, &id, Some(leader), Harness::Claude);
            }
        }
    }

    /// The newest writer of a progress file owns it, so a leader that made them all keeps none.
    fn share_out_quests(&mut self) {
        let mut owners: HashMap<PathBuf, (f64, String)> = HashMap::new();
        for record in self.records.values() {
            for (path, at) in &record.quests {
                let owner = owners.entry(path.clone()).or_default();
                if *at >= owner.0 {
                    *owner = (*at, record.id.clone());
                }
            }
        }
        for record in self.records.values_mut() {
            let id = &record.id;
            record
                .quests
                .retain(|path, _| owners.get(path).is_some_and(|owner| owner.1 == *id));
        }
    }

    /// What the page shows of one agent; `None` when it has left.
    fn tell(&mut self, id: &str, now: f64) -> Option<Agent> {
        let record = self.records.get(id).filter(|record| record.last > 0.0)?;
        let leader = leader_of(&self.records, record);
        let session = self.sessions.get(record.parent.as_deref().unwrap_or(id));
        let about = if record.parent.is_some() {
            self.files
                .load(&record.path.with_extension("meta.json"))
                .clone()
        } else {
            Value::Null
        };
        let gone = leader.unwrap_or(record).gone;
        if gone > 0.0 && now - gone > LEAVE_GONE {
            return None;
        }
        let (kind, text, since) = state(record, session, &about, now, self.asked.discreet)?;

        let session = session.unwrap_or(&Value::Null);
        let (mut name, mut job) = title(record, session, &about);
        let given = about["name"].as_str().unwrap_or_default();
        let folder = [
            &leader.unwrap_or(record).folder,
            session["cwd"].as_str().unwrap_or_default(),
        ];
        let folder = folder
            .into_iter()
            .find(|folder| !folder.is_empty())
            .unwrap_or_default();
        if !self.folders.contains_key(folder) {
            self.folders.insert(
                folder.to_owned(),
                project(Path::new(folder), &self.places.home),
            );
        }
        let own = self.folders.get(folder).cloned().unwrap_or_default();
        let project = called(&self.asked.projects, &own).to_owned();
        let words = format!("{given} {name} {job}").to_lowercase();
        let named = self
            .asked
            .agents
            .iter()
            .find(|named| named.is_about(record, [&own, &project], &words));

        let mut quests: Vec<PathBuf> = Vec::new();
        if let Some(path) = named.and_then(|named| named.quest.as_deref()) {
            quests.push(work::resolve(path, "", &self.places.home));
        }
        let mut own: Vec<_> = record.quests.iter().collect();
        own.sort_by(|a, b| b.1.total_cmp(a.1));
        quests.extend(own.into_iter().map(|(path, _)| path.clone()));
        if let Some(leader) = leader {
            // A leader may have made the file, named after the helper.
            let file = format!("quest-{}.json", slug(&name));
            quests.extend(
                leader
                    .wrote
                    .iter()
                    .filter(|path| path.ends_with(&file))
                    .cloned(),
            );
        }
        let quest = quests
            .iter()
            .find_map(|path| Progress::read(self.files.load(path)))
            .or_else(|| record.todo.clone())
            .or_else(|| {
                // The checklist among its notes, however it was written there.
                let desk = record.desk.as_ref()?;
                work::LISTS
                    .iter()
                    .find_map(|name| Progress::read(self.files.load(&desk.join(name))))
            });

        if is_vague(&name) {
            // "Continue the work" tells nobody who this is.
            let has_helpers = self
                .records
                .values()
                .any(|other| other.parent.as_deref() == Some(id));
            let part = if has_helpers { "lead" } else { "agent" };
            name = format!("{project} {part}");
            job.clear();
        }
        if job.is_empty() {
            let asked = Some(&record.asked);
            let asked = asked.filter(|asked| !asked.is_empty() && !self.asked.discreet);
            job = asked.map_or_else(
                || {
                    let words = if quest.is_some() {
                        "Works through its list"
                    } else {
                        "Its tasks should show up soon"
                    };
                    words.to_owned()
                },
                |asked| short(asked, TITLE),
            );
        }
        if let Some(named) = named {
            name = named.name.clone().unwrap_or(name);
            job = named.job.clone().unwrap_or(job);
        }
        Some(Agent {
            id: record.id.clone(),
            // Without its leader on the page it stands for itself.
            parent: leader.map(|leader| leader.id.clone()),
            harness: record.harness,
            project,
            name: discreet(&name),
            job: discreet(&job),
            model: record.model.clone(),
            effort: record.effort.clone(),
            kind,
            text: discreet(&text),
            since,
            started: record.started,
            pace: None,
            quest: quest.map(|quest| quest.told(discreet)),
            saved: record.saved,
            subject: discreet(&record.subject),
            failing: discreet(&record.failing),
            sent: record.sent,
            shelf: record.shelf,
            failed: record.failed,
            machine: String::new(),
        })
    }
}

/// The session above a helper, however many helpers stand between them.
fn leader_of<'a>(records: &'a BTreeMap<String, Record>, record: &Record) -> Option<&'a Record> {
    let mut leader = records.get(record.parent.as_ref()?)?;
    for _ in 0..DEPTH {
        let above = leader.parent.as_ref().and_then(|id| records.get(id));
        let Some(above) = above else { break };
        leader = above;
    }
    Some(leader)
}

/// What an agent is doing, in what words and since when; `None` when it has left.
fn state(
    record: &Record,
    session: Option<&Value>,
    about: &Value,
    now: f64,
    is_discreet: bool,
) -> Option<(Kind, String, f64)> {
    let is_helper = record.parent.is_some();
    let silent = now - record.last;
    let status = session
        .and_then(|session| session["status"].as_str())
        .unwrap_or_default();
    let status_at = session
        .and_then(|session| session["statusUpdatedAt"].as_f64())
        .unwrap_or_default()
        / 1000.0;
    let is_idle = !is_helper && status == "idle" && status_at >= record.last - 1.0;
    let is_finished = is_helper && about["finished"] == true && silent > 1.0;
    let has_ended = record.ended || is_idle || is_finished || record.gone > 0.0;
    let is_session = session.is_some() && !is_helper;
    let call = record.open.last().filter(|_| !has_ended);

    let stay = match (has_ended, call) {
        (false, Some(_)) => LEAVE_STUCK,
        _ if is_session => LEAVE_IDLE,
        (true, _) => LEAVE,
        (false, None) => RECENT,
    };
    if silent > stay {
        return None;
    }
    let say = |kind, words: &str| Some((kind, words.to_owned(), record.last));
    if has_ended {
        return match record.harness {
            Harness::Claude if is_session => say(Kind::Rest, "Waiting for you"),
            _ if is_helper => say(Kind::Done, "Finished its part"),
            _ => say(Kind::Done, "Finished"),
        };
    }
    if !is_helper && status.contains("wait") {
        return say(Kind::Ask, "Needs your answer");
    }
    if let Some(call) = call {
        if is_discreet && call.kind == Kind::Ask {
            return say(Kind::Ask, "Needs your answer");
        }
        return Some((call.kind, call.text.clone(), call.at));
    }
    if silent > QUIET {
        return say(Kind::Quiet, "Has gone quiet");
    }
    let has_spoken = !record.said.0.is_empty() && record.said.1 >= record.last_call;
    if has_spoken && !is_discreet {
        return say(Kind::Think, &record.said.0);
    }
    say(Kind::Think, &thinking(&record.did))
}

/// That it thinks, and after what, since the first alone says little.
fn thinking(did: &str) -> String {
    let mut letters = did.chars();
    let Some(first) = letters.next() else {
        return "Thinking".to_owned();
    };
    // "Running the tests" goes on in small letters; "CI" would not.
    let is_word = letters.clone().next().is_some_and(char::is_lowercase);
    let first = if is_word {
        first.to_lowercase().to_string()
    } else {
        first.to_string()
    };
    short(
        &format!("Thinking after {first}{}", letters.as_str()),
        TITLE,
    )
}

/// An agent's name and its job, from the titles that are there.
fn title(record: &Record, session: &Value, about: &Value) -> (String, String) {
    let text = |key: &str| about[key].as_str().filter(|text| !text.is_empty());
    if record.parent.is_none() {
        let name = session["name"].as_str().filter(|name| !name.is_empty());
        let other = match record.harness {
            Harness::Claude => "Claude",
            Harness::Codex => "Codex",
            Harness::Antigravity => "Antigravity",
        };
        let own = Some(record.title.as_str()).filter(|title| !title.is_empty());
        return split_title(name.or(own).unwrap_or(other));
    }
    let job = text("description");
    let own_name = text("name")
        .filter(|name| !text("agentType").is_some_and(|kind| name.starts_with(kind)))
        .or_else(|| Some(record.title.as_str()).filter(|title| !title.is_empty()));
    own_name.map_or_else(
        || split_title(job.or_else(|| text("agentType")).unwrap_or("Helper")),
        |name| {
            (
                split_title(name).0,
                short(&capital(job.unwrap_or_default()), TITLE),
            )
        },
    )
}

/// "Voice: brings speech back" is a name and a job; any other title is a name alone.
fn split_title(title: &str) -> (String, String) {
    // Before it is taken apart: "password: x" must not end up as a name and a job.
    let title = short(&discreet(title), TITLE);
    let title = title
        .trim_end_matches(['.', '\u{2026}', ' ', ':'])
        .to_owned();
    match title.split_once(": ") {
        Some((name, job))
            if name.chars().count() <= NAME && job.contains(char::is_alphanumeric) =>
        {
            (capital(name), capital(job.trim()))
        }
        _ if title.chars().count() > NAME => {
            // Too long for a name: its first words are the name, and the whole of it says the job.
            let mut words: Vec<&str> = Vec::new();
            for word in title.split_whitespace() {
                let long: usize = words.iter().map(|word| word.chars().count() + 1).sum();
                if long + word.chars().count() > NAME {
                    break;
                }
                words.push(word);
            }
            while words.len() > 1 && words.last().is_some_and(|word| joins(word)) {
                words.pop();
            }
            let name = words.join(" ");
            let name = name.trim_end_matches([',', ';', ':', '-']);
            (capital(name), capital(&title))
        }
        _ => (capital(&title), String::new()),
    }
}

/// Whether a title was made from words like "go on", which say nothing about the work.
fn is_vague(title: &str) -> bool {
    const VAGUE: [&str; 12] = [
        "proceed",
        "resume",
        "continue",
        "carry on",
        "keep going",
        "go on",
        "go ahead",
        "pick up",
        "start",
        "claude",
        "codex",
        "antigravity",
    ];
    let title = title.to_lowercase();
    VAGUE.iter().any(|start| {
        title
            .strip_prefix(start)
            .is_some_and(|rest| !rest.starts_with(char::is_alphanumeric))
    })
}

/// Whether a phrase cannot end with this word.
fn joins(word: &str) -> bool {
    const JOINS: [&str; 24] = [
        "a", "an", "the", "to", "of", "and", "or", "with", "in", "on", "for", "at", "by", "from",
        "vs", "via", "its", "is", "that", "as", "into", "per", "&", "-",
    ];
    JOINS.contains(&word.to_lowercase().trim_end_matches('.'))
}

/// `Web server` as it stands in a file name: `web-server`.
fn slug(name: &str) -> String {
    let words = name.split(|letter: char| !letter.is_ascii_alphanumeric());
    words
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("-")
        .to_lowercase()
}

/// Leaders by the time they started, each followed by its helpers.
fn in_order(agents: &mut [Agent]) {
    let started: HashMap<String, f64> = agents
        .iter()
        .map(|agent| (agent.id.clone(), agent.started))
        .collect();
    let key = |agent: &Agent| {
        let leader = agent.parent.as_ref().unwrap_or(&agent.id);
        let since = started.get(leader).copied().unwrap_or(agent.started);
        (
            since,
            leader.clone(),
            agent.parent.is_some(),
            agent.started,
            agent.id.clone(),
        )
    };
    agents.sort_by(|a, b| {
        let (a, b) = (key(a), key(b));
        a.0.total_cmp(&b.0)
            .then_with(|| (&a.1, a.2).cmp(&(&b.1, b.2)))
            .then_with(|| a.3.total_cmp(&b.3))
            .then_with(|| a.4.cmp(&b.4))
    });
}

/// Working time in whole minutes, so that its passing alone is hardly ever news.
fn coarse(pace: Pace) -> Pace {
    Pace {
        seconds: (pace.seconds / 60.0).floor() * 60.0,
        ..pace
    }
}

/// A leader that ended its turn while helpers work is not idle.
fn say_who_waits(agents: &mut [Agent]) {
    let mut helpers: HashMap<String, usize> = HashMap::new();
    for agent in agents.iter().filter(|agent| agent.kind != Kind::Done) {
        if let Some(leader) = &agent.parent {
            *helpers.entry(leader.clone()).or_default() += 1;
        }
    }
    for agent in agents.iter_mut().filter(|agent| agent.kind == Kind::Rest) {
        if let Some(count) = helpers.get(&agent.id) {
            agent.kind = Kind::Wait;
            agent.text = match count {
                1 => "Waiting for its helper".to_owned(),
                _ => format!("Waiting for its {count} helpers"),
            };
        }
    }
}

/// The repository a folder belongs to; every worktree of it is the same project.
pub fn project(folder: &Path, home: &Path) -> String {
    let name = |path: &Path| {
        path.file_name()
            .map(|name| name.to_string_lossy().into_owned())
    };
    for at in folder.ancestors().take_while(|at| *at != home) {
        let mark = at.join(".git");
        if mark.is_dir() {
            return name(at).unwrap_or_default();
        }
        if let Ok(link) = fs::read_to_string(&mark) {
            let main = link
                .trim()
                .strip_prefix("gitdir:")
                .and_then(|to| to.split_once("/.git/worktrees/"));
            let main = main.and_then(|(main, _)| name(Path::new(main.trim())));
            return main.or_else(|| name(at)).unwrap_or_default();
        }
    }
    if folder == home || folder.as_os_str().is_empty() {
        return "Home".to_owned();
    }
    let parts: Vec<String> = folder
        .iter()
        .map(|part| part.to_string_lossy().into_owned())
        .collect();
    let after = |word: &str| {
        let place = parts.iter().position(|part| part == word)?;
        parts.get(place + 1).cloned()
    };
    // A worktree that was removed under its agent, a scratch folder, or a plain folder.
    after("worktrees")
        .or_else(|| after("scratch").map(|_| "Scratch".to_owned()))
        .or_else(|| parts.last().cloned())
        .unwrap_or_default()
}

/// Whether the process that wrote a session's file still runs, and is not another with its number.
#[cfg(target_os = "linux")]
fn is_running(about: &Value) -> bool {
    let Some(pid) = about["pid"].as_u64().filter(|pid| *pid > 1) else {
        return false;
    };
    let Ok(stat) = fs::read_to_string(format!("/proc/{pid}/stat")) else {
        return false;
    };
    let born = stat
        .rsplit_once(')')
        .and_then(|(_, rest)| rest.split_whitespace().nth(19));
    about["procStart"]
        .as_str()
        .is_none_or(|start| Some(start) == born)
}

/// Whether the process that wrote a session's file still runs, and is not a later one with its number.
#[cfg(not(target_os = "linux"))]
fn is_running(about: &Value) -> bool {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let Some(pid) = about["pid"]
        .as_u64()
        .and_then(|pid| u32::try_from(pid).ok())
    else {
        return false;
    };
    let pid = Pid::from_u32(pid);
    let mut system = System::new();
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        true,
        ProcessRefreshKind::nothing(),
    );
    let started = about["startedAt"]
        .as_u64()
        .map_or(u64::MAX, |at| at / 1000 + 5);
    system
        .process(pid)
        .is_some_and(|process| process.start_time() <= started)
}

fn entries(folder: &Path) -> impl Iterator<Item = DirEntry> + use<> {
    fs::read_dir(folder).into_iter().flatten().flatten()
}

/// Seconds since a file was last written; endless for one that is gone.
fn age(path: &Path, now: f64) -> f64 {
    let written = fs::metadata(path).and_then(|about| about.modified()).ok();
    let written = written.and_then(|at| at.duration_since(UNIX_EPOCH).ok());
    written.map_or(f64::INFINITY, |at| now - at.as_secs_f64())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_split_into_a_name_and_a_job() {
        let split = |title: &str| split_title(title);
        assert_eq!(
            split("voice: brings speech back"),
            ("Voice".into(), "Brings speech back".into())
        );
        assert_eq!(
            split("Review the change"),
            ("Review the change".into(), String::new())
        );
        assert_eq!(
            split("Log in with password: hunter2"),
            ("Log in with password".into(), String::new())
        );
        let long = "Faster start of the app vs the old one";
        assert_eq!(split(long), ("Faster start of the app".into(), long.into()));
        assert!(is_vague("Resume work on it") && is_vague("Claude") && !is_vague("Startup time"));
        assert_eq!(slug("Web server"), "web-server");
    }

    #[test]
    fn a_thought_tells_what_came_before_it() {
        assert_eq!(
            thinking("Editing orbit.rs"),
            "Thinking after editing orbit.rs"
        );
        assert_eq!(thinking("CI run"), "Thinking after CI run");
        assert_eq!(thinking(""), "Thinking");
    }

    #[test]
    fn a_worktree_belongs_to_its_repository() {
        let root = tempfile::tempdir().unwrap();
        let main = root.path().join("code/Atlas");
        let tree = root.path().join("trees/quick-fix");
        fs::create_dir_all(main.join(".git/worktrees/quick-fix")).unwrap();
        fs::create_dir_all(tree.join("src")).unwrap();
        fs::write(
            tree.join(".git"),
            format!("gitdir: {}/.git/worktrees/quick-fix\n", main.display()),
        )
        .unwrap();
        assert_eq!(project(&main.join("src"), root.path()), "Atlas");
        assert_eq!(project(&tree.join("src"), root.path()), "Atlas");
        assert_eq!(project(root.path(), root.path()), "Home");
        assert_eq!(
            project(&root.path().join("x/worktrees/Atlas/gone"), root.path()),
            "Atlas"
        );
        assert_eq!(project(&root.path().join("notes"), root.path()), "notes");
    }
}
