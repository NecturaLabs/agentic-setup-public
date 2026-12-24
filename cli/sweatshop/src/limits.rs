//! How much of each harness's usage limits is spent, from files that are on this computer already.
//!
//! Claude Code keeps its figures in `.claude.json`, and Codex writes them into its records. The Omarchy
//! desktop keeps a small file for each harness, the only one that tells of Antigravity. Nothing is asked
//! of any service, and no sign-in is read.

use crate::machine::Places;
use crate::record::{Harness, epoch};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// Minutes in the windows that the harnesses name in words.
const SESSION: u64 = 5 * 60;
/// See `SESSION`.
const WEEK: u64 = 7 * 24 * 60;
/// No file with figures is larger than this many bytes.
const LARGE: u64 = 8_000_000;

/// How much of one limit is spent.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Limit {
    /// Whose limit it is.
    pub harness: Harness,
    /// The minutes after which it starts anew.
    pub window: u64,
    /// The only model it counts for; empty when it counts for all of them.
    pub model: String,
    /// The share that is spent: 1 is all of it.
    pub used: f64,
    /// When it starts anew.
    pub resets: f64,
    /// When the figure was told.
    pub told: f64,
    /// The computer that told it; the server fills it in.
    #[serde(default)]
    pub machine: String,
}

impl Limit {
    /// Whether both are figures of one and the same limit.
    fn is_same(&self, other: &Self) -> bool {
        self.harness == other.harness && self.window == other.window && self.model == other.model
    }
}

/// The files that hold figures, read again only when they changed.
#[derive(Debug, Default)]
pub struct Limits(HashMap<PathBuf, (SystemTime, Vec<Limit>)>);

impl Limits {
    /// The newest figure for each limit that has not started anew since.
    pub fn look(&mut self, places: &Places, records: Vec<Limit>, now: f64) -> Vec<Limit> {
        let mut all = records;
        all.extend(self.load(&places.claude_state, of_claude));
        for (name, harness) in [
            ("claude", Harness::Claude),
            ("codex", Harness::Codex),
            ("agy", Harness::Antigravity),
        ] {
            let path = places.usage.join(name).with_extension("json");
            all.extend(self.load(&path, |told| of_omarchy(told, harness)));
        }
        let mut newest: Vec<Limit> = Vec::new();
        for limit in all.into_iter().filter(|limit| limit.resets > now) {
            let known = newest.iter_mut().find(|known| known.is_same(&limit));
            match known {
                Some(known) if known.told < limit.told => *known = limit,
                Some(_) => {}
                None => newest.push(limit),
            }
        }
        newest
    }

    fn load(&mut self, path: &Path, read: impl Fn(&Value) -> Vec<Limit>) -> Vec<Limit> {
        let about = std::fs::metadata(path)
            .ok()
            .filter(|about| about.len() < LARGE);
        let Some(stamp) = about.and_then(|about| about.modified().ok()) else {
            self.0.remove(path);
            return Vec::new();
        };
        if let Some((known, limits)) = self.0.get(path)
            && *known == stamp
        {
            return limits.clone();
        }
        let told = std::fs::read(path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok());
        let Some(told) = told else {
            // Caught while it was being written: the last figures stand until the next look.
            return self
                .0
                .get(path)
                .map(|known| known.1.clone())
                .unwrap_or_default();
        };
        let limits = read(&told);
        self.0.insert(path.to_owned(), (stamp, limits.clone()));
        limits
    }
}

/// A percentage as a share; `None` when it is no sensible one.
fn share(percent: &Value) -> Option<f64> {
    let percent = percent.as_f64().filter(|percent| percent.is_finite())?;
    (percent >= 0.0).then_some(percent / 100.0)
}

/// What Claude Code keeps of its own `/usage`.
fn of_claude(state: &Value) -> Vec<Limit> {
    let kept = &state["cachedUsageUtilization"];
    let told = kept["fetchedAtMs"].as_f64().unwrap_or_default() / 1000.0;
    let limits = kept["utilization"]["limits"].as_array();
    let limit = |one: &Value| {
        Some(Limit {
            harness: Harness::Claude,
            window: match one["group"].as_str()? {
                "session" => SESSION,
                "weekly" => WEEK,
                _ => return None,
            },
            model: one["scope"]["model"]["display_name"]
                .as_str()
                .unwrap_or_default()
                .to_owned(),
            used: share(&one["percent"])?,
            resets: epoch(one["resets_at"].as_str()?)?,
            told,
            machine: String::new(),
        })
    };
    limits.into_iter().flatten().filter_map(limit).collect()
}

/// What Codex writes into its records with every answer: `rate_limits` of a `token_count`.
pub fn of_codex(told: &Value, at: f64) -> Vec<Limit> {
    if told["limit_id"].as_str().is_some_and(|id| id != "codex") {
        return Vec::new(); // a limit of some single feature
    }
    let limit = |name: &str| {
        let one = &told[name];
        Some(Limit {
            harness: Harness::Codex,
            window: one["window_minutes"].as_u64()?,
            model: String::new(),
            used: share(&one["used_percent"])?,
            resets: one["resets_at"].as_f64()?,
            told: at,
            machine: String::new(),
        })
    };
    ["primary", "secondary"]
        .into_iter()
        .filter_map(limit)
        .collect()
}

/// What the Omarchy desktop's panel for agents keeps.
fn of_omarchy(record: &Value, harness: Harness) -> Vec<Limit> {
    let told = record["limitsFetchedAt"].as_f64().unwrap_or_default() / 1000.0;
    let limit = |one: &Value| {
        let label = one["label"].as_str()?;
        let (window, model) = match label {
            "Session (5-hour)" => (SESSION, ""),
            "Weekly (7-day)" => (WEEK, ""),
            _ => (WEEK, label.strip_suffix(" Weekly")?),
        };
        Some(Limit {
            harness,
            window,
            model: model.to_owned(),
            used: one["percent"].as_f64().filter(|used| *used >= 0.0)?,
            resets: epoch(one["resetsAt"].as_str()?)?,
            told,
            machine: String::new(),
        })
    };
    record["limits"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(limit)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn places(folder: &Path) -> Places {
        Places {
            home: folder.to_owned(),
            claude: folder.join("claude"),
            claude_state: folder.join("claude.json"),
            codex: folder.join("codex"),
            antigravity: [folder.join("agy"), folder.join("antigravity")],
            usage: folder.join("usage"),
            estimates: folder.join("estimates"),
        }
    }

    /// 2026-01-31T12:00:00Z
    const NOON: f64 = 1_769_860_800.0;

    fn figures(limits: &[Limit]) -> Vec<(Harness, u64, &str, f64)> {
        limits
            .iter()
            .map(|limit| (limit.harness, limit.window, &*limit.model, limit.used))
            .collect()
    }

    #[test]
    fn claude_keeps_its_own_figures() {
        let folder = tempfile::tempdir().unwrap();
        let places = places(folder.path());
        let state = json!({ "cachedUsageUtilization": {
            "fetchedAtMs": NOON * 1000.0,
            "utilization": { "limits": [
                { "group": "session", "percent": 82, "resets_at": "2026-01-31T14:00:00.123+00:00", "scope": null },
                { "group": "weekly", "percent": 11, "resets_at": "2026-02-02T15:00:00+02:00", "scope": null },
                { "group": "weekly", "percent": 0, "resets_at": "2026-02-02T13:00:00Z",
                  "scope": { "model": { "display_name": "Large" } } },
                { "group": "weekly", "percent": null, "resets_at": null },
            ]},
        }});
        std::fs::write(&places.claude_state, state.to_string()).unwrap();
        let mut limits = Limits::default();
        let told = limits.look(&places, Vec::new(), NOON);
        let claude = Harness::Claude;
        let all = [
            (claude, SESSION, "", 0.82),
            (claude, WEEK, "", 0.11),
            (claude, WEEK, "Large", 0.0),
        ];
        assert_eq!(figures(&told), all);
        assert!((told[0].resets - NOON - 7200.123).abs() < 0.01);
        assert!((told[1].resets - told[2].resets).abs() < 0.01);

        // Three hours later the session's window has started anew, and nobody told how it stands.
        let told = limits.look(&places, Vec::new(), NOON + 3.0 * 3600.0);
        assert_eq!(figures(&told), all[1..]);
    }

    #[test]
    fn the_newest_figure_counts() {
        let folder = tempfile::tempdir().unwrap();
        let places = places(folder.path());
        std::fs::create_dir(&places.usage).unwrap();
        let resets = NOON + 86_400.0;
        let codex = json!({ "limit_id": "codex", "secondary": null,
            "primary": { "used_percent": 96.0, "window_minutes": WEEK, "resets_at": resets } });
        let panel = |percent: f64, at: f64| {
            json!({ "limitsFetchedAt": at * 1000.0, "limits": [
                { "label": "Weekly (7-day)", "percent": percent, "resetsAt": "2026-02-01T12:00:00+00:00" },
                { "label": "Credits", "percent": 0.5, "resetsAt": "" },
            ]})
            .to_string()
        };
        std::fs::write(places.usage.join("codex.json"), panel(0.9, NOON - 60.0)).unwrap();
        std::fs::write(places.usage.join("agy.json"), panel(1.0, NOON - 60.0)).unwrap();
        let told = Limits::default().look(&places, of_codex(&codex, NOON), NOON);
        assert_eq!(
            figures(&told),
            [
                (Harness::Codex, WEEK, "", 0.96),
                (Harness::Antigravity, WEEK, "", 1.0)
            ]
        );
        let told = Limits::default().look(&places, of_codex(&codex, NOON - 90.0), NOON);
        assert_eq!(figures(&told)[0], (Harness::Codex, WEEK, "", 0.9));
    }

    #[test]
    fn broken_files_tell_nothing() {
        let folder = tempfile::tempdir().unwrap();
        let places = places(folder.path());
        std::fs::write(&places.claude_state, "{\"cachedUsage").unwrap();
        assert_eq!(Limits::default().look(&places, Vec::new(), NOON), []);
        assert_eq!(of_codex(&Value::Null, NOON), []);
    }
}
