//! The latest word of every computer. Pages wait on it for the next change.

use crate::config::{Asked, Config, HERE, Remote};
use crate::limits::Limit;
use crate::machine::{Agent, Machine, Places};
use crate::now;
use crate::remote::{self, Ended, Word};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

/// Time between looks at the records that are followed.
pub const TICK: Duration = Duration::from_millis(250);
/// The longest a collector stays silent, so that a quiet computer can be told from a lost one.
pub const BEAT: f64 = 5.0;
/// Seconds between looks at the limits.
const COUNT: f64 = 5.0;
/// Seconds without a word before a computer counts as lost.
pub const LOST: f64 = 15.0;
/// The longest wait before a lost computer is tried again.
const PATIENCE: Duration = Duration::from_secs(30);
/// The wait after this program could not start there: that seldom mends itself, and each try sends it anew.
const LONG: Duration = Duration::from_secs(600);

/// One computer, as the page needs it.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Place {
    /// What to call it.
    pub label: String,
    /// Seconds since its last word when it is lost, else 0.
    pub lost: u64,
    /// Whether it was ever heard.
    pub met: bool,
}

/// Everything a page shows.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Snapshot {
    /// Tells this server from any other that may answer on the port.
    pub app: String,
    /// Changes with the page's own files, so that an open page knows to load itself again.
    pub build: String,
    /// The time.
    pub now: f64,
    /// A title instead of the usual one.
    pub title: String,
    /// The projects that a bare address shows.
    pub home: Vec<String>,
    /// Every computer that is followed.
    pub machines: BTreeMap<String, Place>,
    /// Everyone at work.
    pub agents: Vec<Agent>,
    /// How much of each harness's usage limits is spent, on each computer.
    pub limits: Vec<Limit>,
}

#[derive(Debug)]
struct Seen {
    label: String,
    at: f64,
    agents: Vec<Agent>,
    limits: Vec<Limit>,
}

#[derive(Debug, Default)]
struct State {
    seen: BTreeMap<String, Seen>,
    changes: u64,
}

/// The shared picture.
#[derive(Debug)]
pub struct Floor {
    title: String,
    home: Vec<String>,
    state: Mutex<State>,
    news: Condvar,
}

impl Floor {
    /// Start following this computer and every other that the configuration names.
    pub fn open(config: &Config) -> Arc<Self> {
        let mut state = State::default();
        let labels = config
            .machines
            .iter()
            .map(|(name, remote)| (name, remote.label.as_ref()));
        for (name, label) in labels.chain([(&HERE.to_owned(), Some(&"This computer".to_owned()))]) {
            let label = label.unwrap_or(name).clone();
            state.seen.insert(
                name.clone(),
                Seen {
                    label,
                    at: 0.0,
                    agents: Vec::new(),
                    limits: Vec::new(),
                },
            );
        }
        let floor = Arc::new(Self {
            title: config.title.clone(),
            home: config.home.clone(),
            state: Mutex::new(state),
            news: Condvar::new(),
        });
        let (here, asked) = (Arc::clone(&floor), config.asked(HERE));
        thread::spawn(move || {
            collect(asked, |word| {
                here.hear(HERE, word.clone());
                true
            });
        });
        for (name, remote) in config.machines.clone() {
            let (there, asked) = (Arc::clone(&floor), config.asked(&name));
            thread::spawn(move || there.keep_following(&name, &remote, &asked));
        }
        floor
    }

    fn keep_following(&self, name: &str, remote: &Remote, asked: &Asked) -> ! {
        let asked = serde_json::to_string(asked).unwrap_or_default();
        let mut wait = Duration::from_secs(1);
        loop {
            let mut has_spoken = false;
            let (ended, why) = remote::follow(remote, &asked, |word| {
                has_spoken = true;
                self.hear(name, word);
            });
            crate::service::note(&format!("{name}: {why}"));
            wait = match ended {
                Ended::CannotStart => LONG,
                Ended::Broken if has_spoken => Duration::from_secs(1),
                Ended::Broken => (wait * 2).min(PATIENCE),
            };
            thread::sleep(wait);
        }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Take in the word of one computer.
    fn hear(&self, name: &str, word: Word) {
        let now = now();
        let ahead = word.now - now; // that computer's clock against ours
        let mut agents = word.agents;
        for agent in &mut agents {
            name.clone_into(&mut agent.machine);
            if name != HERE {
                // Two computers may use the same names for their agents.
                agent.id = format!("{name}/{}", agent.id);
                agent.parent = agent.parent.take().map(|one| format!("{name}/{one}"));
            }
            for at in [
                &mut agent.since,
                &mut agent.started,
                &mut agent.saved,
                &mut agent.sent,
                &mut agent.failed,
            ] {
                // Whole tenths, so that the clocks' jitter is no change.
                *at = if *at > 0.0 && ahead.abs() > 1.0 {
                    ((*at - ahead) * 10.0).round() / 10.0
                } else {
                    *at
                };
            }
        }
        let mut limits = word.limits;
        for limit in &mut limits {
            name.clone_into(&mut limit.machine);
        }
        let mut state = self.state();
        let Some(seen) = state.seen.get_mut(name) else {
            return;
        };
        let is_news = seen.agents != agents || seen.limits != limits || now - seen.at > LOST;
        seen.at = now;
        seen.agents = agents;
        seen.limits = limits;
        if is_news {
            state.changes += 1;
            drop(state);
            self.news.notify_all();
        }
    }

    /// Wait for a change after `known`, at most for `most`; the number of the newest one.
    pub fn wait(&self, known: u64, most: Duration) -> u64 {
        let waited = self
            .news
            .wait_timeout_while(self.state(), most, |state| state.changes == known);
        waited.unwrap_or_else(PoisonError::into_inner).0.changes
    }

    /// What there is to show now.
    pub fn snapshot(&self, build: &str) -> Snapshot {
        let now = now();
        let state = self.state();
        let place = |seen: &Seen| {
            let silent = Duration::from_secs_f64((now - seen.at).max(0.0)).as_secs();
            let is_lost = seen.at > 0.0 && now - seen.at > LOST;
            Place {
                label: seen.label.clone(),
                lost: if is_lost { silent } else { 0 },
                met: seen.at > 0.0,
            }
        };
        Snapshot {
            app: "agent-sweatshop".to_owned(),
            build: build.to_owned(),
            now,
            title: self.title.clone(),
            home: self.home.clone(),
            machines: state
                .seen
                .iter()
                .map(|(name, seen)| (name.clone(), place(seen)))
                .collect(),
            agents: state
                .seen
                .values()
                .flat_map(|seen| seen.agents.iter().cloned())
                .collect(),
            limits: state
                .seen
                .values()
                .flat_map(|seen| seen.limits.iter().cloned())
                .collect(),
        }
    }
}

/// Look at this computer's agents for as long as `tell` wants to hear of them.
pub fn collect(asked: Asked, mut tell: impl FnMut(&Word) -> bool) {
    let mut machine = Machine::new(Places::usual(), asked);
    let mut word = Word {
        now: 0.0,
        agents: Vec::new(),
        limits: Vec::new(),
    };
    let mut counted = 0.0;
    let mut limits = Vec::new();
    loop {
        let now = now();
        let agents = machine.look(now);
        if now - counted >= COUNT {
            counted = now;
            limits = machine.limits(now);
        }
        if agents != word.agents || limits != word.limits || now - word.now >= BEAT {
            word = Word {
                now,
                agents,
                limits: limits.clone(),
            };
            if !tell(&word) {
                return;
            }
        }
        thread::sleep(TICK);
    }
}
