//! The optional configuration: other computers, names and jobs.

use crate::record::Record;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io;
use std::path::PathBuf;

/// How the page calls the computer it runs on.
pub const HERE: &str = "here";

/// Everything the configuration file may hold.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct Config {
    /// A title instead of the usual one.
    pub title: String,
    /// The projects that a bare address shows; all of them when empty.
    pub home: Vec<String>,
    /// Other computers, by a short name.
    pub machines: BTreeMap<String, Remote>,
    /// Names, jobs and progress files for agents whose own titles say too little.
    pub agents: Vec<Named>,
    /// What to call a project, by the name of its folder.
    pub projects: BTreeMap<String, String>,
    /// Quote no sentence of a conversation: neither requests nor what agents say or ask.
    pub discreet: bool,
}

/// Another computer to follow.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Remote {
    /// The words that run a command there, such as `["ssh", "me@host"]`.
    pub ssh: Vec<String>,
    /// What to call it.
    pub label: Option<String>,
    /// The `agent-sweatshop` installed there. Without it this program sends itself, which takes a
    /// computer with the same system and processor.
    pub program: Option<String>,
    /// Variables for the command.
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

/// What to call one agent.
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields, default)]
pub struct Named {
    /// The computer it runs on; this one when missing.
    pub machine: Option<String>,
    /// Its project.
    pub project: Option<String>,
    /// The start of its session's ID.
    pub session: Option<String>,
    /// Words in a helper's name or description. Without them the entry is about the session itself.
    #[serde(rename = "match")]
    pub words: Option<String>,
    /// Its name on the page.
    pub name: Option<String>,
    /// Its job on the page.
    pub job: Option<String>,
    /// Its progress file.
    pub quest: Option<String>,
}

impl Named {
    /// Whether this is the agent that is meant. `projects` are its project's names, of the folder and on the page;
    /// `words` are its titles in lower case.
    pub fn is_about(&self, record: &Record, projects: [&str; 2], words: &str) -> bool {
        let session = record.parent.as_deref().unwrap_or(&record.id);
        let is_same =
            |asked: &Option<String>, is: &dyn Fn(&str) -> bool| asked.as_deref().is_none_or(is);
        // The entries of other computers were left out before; with only a computer it is about all of its sessions.
        let is_any = self.machine.is_some() || self.project.is_some();
        (is_any || self.session.is_some() || self.words.is_some())
            && is_same(&self.project, &|asked| {
                projects.iter().any(|one| asked.eq_ignore_ascii_case(one))
            })
            && is_same(&self.session, &|asked| session.starts_with(asked))
            && self
                .words
                .as_ref()
                .map_or(record.parent.is_none(), |asked| {
                    record.parent.is_some() && words.contains(&asked.to_lowercase())
                })
    }
}

/// What a collector needs to know; it goes to other computers as one line of JSON.
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct Asked {
    /// The entries for agents there.
    pub agents: Vec<Named>,
    /// What to call projects.
    pub projects: BTreeMap<String, String>,
    /// Whether to quote no sentence of a conversation.
    #[serde(default)]
    pub discreet: bool,
}

/// What the page calls the project of this name. An exact match goes first; else case does not
/// matter, as for the page itself.
pub fn called<'a>(projects: &'a BTreeMap<String, String>, name: &'a str) -> &'a str {
    let lower = name.to_lowercase();
    let in_any_case = || {
        projects
            .iter()
            .find(|(folder, _)| folder.to_lowercase() == lower)
            .map(|(_, told)| told)
    };
    projects
        .get(name)
        .or_else(in_any_case)
        .map_or(name, String::as_str)
}

/// Whether a remote shell reads this path as one plain word.
fn is_plain(path: &str) -> bool {
    !path.is_empty()
        && path
            .chars()
            .all(|letter| letter.is_ascii_alphanumeric() || "._/~:\\-".contains(letter))
}

impl Config {
    /// Where the file is, unless `AGENT_SWEATSHOP_CONFIG` names another.
    pub fn path() -> PathBuf {
        if let Some(path) = std::env::var_os("AGENT_SWEATSHOP_CONFIG") {
            return path.into();
        }
        let folder = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from);
        let folder =
            folder.unwrap_or_else(|| std::env::home_dir().unwrap_or_default().join(".config"));
        folder.join("agent-sweatshop/config.json")
    }

    /// The configuration, or an empty one when there is no file.
    pub fn load() -> io::Result<Self> {
        let path = Self::path();
        let wrong = |error: String| io::Error::other(format!("{}: {error}", path.display()));
        let read = match std::fs::read(&path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Self::default()),
            read => read.map_err(|error| wrong(error.to_string()))?,
        };
        let config: Self =
            serde_json::from_slice(&read).map_err(|error| wrong(error.to_string()))?;
        if config.machines.values().any(|remote| remote.ssh.is_empty())
            || config.machines.contains_key(HERE)
        {
            return Err(wrong(format!(
                "every machine needs \"ssh\", and none may be called \"{HERE}\""
            )));
        }
        let programs = config.machines.values();
        if let Some(program) = programs
            .filter_map(|remote| remote.program.as_deref())
            .find(|program| !is_plain(program))
        {
            return Err(wrong(format!(
                "the program \"{program}\" may only hold letters, digits and . _ / ~ : \\ -"
            )));
        }
        Ok(config)
    }

    /// The part of it that one computer needs.
    pub fn asked(&self, machine: &str) -> Asked {
        let is_there = |named: &&Named| named.machine.as_deref().unwrap_or(HERE) == machine;
        Asked {
            agents: self.agents.iter().filter(is_there).cloned().collect(),
            projects: self.projects.clone(),
            discreet: self.discreet,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_is_one_plain_word() {
        assert!(is_plain("~/.cargo/bin/agent-sweatshop") && is_plain("C:\\bin\\a.exe"));
        for path in ["", "a b", "touch x; echo", "$(x)", "a`b`"] {
            assert!(!is_plain(path), "{path}");
        }
    }
}
