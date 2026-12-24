//! How long whole projects take yet, as the agents that lead them worked it out.
//!
//! The records tell the steps of whoever is at work, never what else a project has to do. So an agent that counted
//! it hands the result over, and it is kept here until it is too old to be of use.

use crate::{discreet, now, short};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::Path;

/// Seconds after which nobody can rely on an estimate any more.
const STALE: f64 = 24.0 * 3600.0;
/// Seconds that a clock may have been set back since.
const AHEAD: f64 = 600.0;
/// The longest basis, in characters.
const BASIS: usize = 160;
/// No project has more hours of work left than this; whoever says so has mistyped.
const MOST_HOURS: f64 = 10_000.0;

/// What an agent said of a whole project.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Estimate {
    /// The project's name: of its folder, or as the page shows it.
    pub project: String,
    /// The parts of it that are done: issues, rows of a list, files.
    pub done: u32,
    /// All of its parts.
    pub of: u32,
    /// The seconds of work left, at least.
    pub low: f64,
    /// The seconds of work left, at most.
    pub high: f64,
    /// What it was worked out from.
    #[serde(default)]
    pub basis: String,
    /// When it was told.
    pub told: f64,
}

/// Reads `6-9`, `0.5-1.5` or `3` as hours, at least and at most.
pub fn hours(text: &str) -> Result<[f64; 2], String> {
    let (low, high) = text.split_once(['-', '\u{2013}']).unwrap_or((text, text));
    let read = |part: &str| part.trim().parse::<f64>().ok();
    match (read(low), read(high)) {
        (Some(low), Some(high)) if low >= 0.0 && low <= high && high <= MOST_HOURS => {
            // One and a half times as long, and an hour for what is short anyway.
            if high > low * 1.5 + 1.0 {
                return Err(format!(
                    "{low} to {high} hours is too wide to be of use: measure the pace, or give what is most likely"
                ));
            }
            Ok([low, high])
        }
        _ => Err("give hours as 6-9, 0.5-1.5 or 3".to_owned()),
    }
}

/// A project's name as that of a file, whatever its letters and however many. A long one ends with a sum of all of it.
fn file_name(project: &str) -> String {
    const LONG: usize = 150;
    let mut name = crate::encoded(&project.to_lowercase());
    if name.len() > LONG {
        // FNV-1a, which stays the same in every version of this program.
        let sum = name.bytes().fold(0xCBF2_9CE4_8422_2325_u64, |sum, byte| {
            (sum ^ u64::from(byte)).wrapping_mul(0x0100_0000_01B3)
        });
        name.truncate(LONG);
        return format!("{name}-{sum:016x}");
    }
    name
}

impl Estimate {
    /// An estimate that is told now; without `hours` everything has to be done.
    pub fn new(
        project: &str,
        done: u32,
        of: u32,
        hours: Option<[f64; 2]>,
        basis: &str,
    ) -> io::Result<Self> {
        let wrong = |why: &str| Err(io::Error::new(io::ErrorKind::InvalidInput, why));
        if project.trim().is_empty() {
            return wrong("no project is named");
        }
        if of == 0 || done > of {
            return wrong("--done has to be a part of --of, which is at least 1");
        }
        let [low, high] = match hours {
            _ if done == of => [0.0; 2],
            Some(hours) => hours.map(|hours| hours * 3600.0),
            None => return wrong("--hours is missing: how long does the rest take?"),
        };
        Ok(Self {
            project: project.trim().to_owned(),
            done,
            of,
            low,
            high,
            basis: short(&discreet(basis), BASIS),
            told: now(),
        })
    }

    /// Whether it makes sense and is recent enough to be shown.
    pub fn counts(&self, now: f64) -> bool {
        let is_sound = self.of > 0 && self.done <= self.of && 0.0 <= self.low;
        let is_likely = self.low <= self.high && self.high <= MOST_HOURS * 3600.0;
        is_sound && is_likely && (-AHEAD..STALE).contains(&(now - self.told))
    }

    /// Keeps it in this folder, in place of what was told of the project before.
    pub fn keep(&self, folder: &Path) -> io::Result<()> {
        fs::create_dir_all(folder)?;
        let name = file_name(&self.project);
        // Written beside it first: the page may read at any moment.
        let draft = folder.join(format!("{name}.{}.new", std::process::id()));
        fs::write(&draft, serde_json::to_vec(self)?)?;
        fs::rename(&draft, folder.join(format!("{name}.json")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hours_are_read_as_people_write_them() {
        assert_eq!(hours("6-9"), Ok([6.0, 9.0]));
        assert_eq!(hours("0.5 – 1.5"), Ok([0.5, 1.5]));
        assert_eq!(hours("3"), Ok([3.0, 3.0]));
        for wrong in [
            "", "9-6", "-3", "soon", "NaN", "1-inf", "6-9h", "99999", "0.5-7", "6-12",
        ] {
            assert!(hours(wrong).is_err(), "{wrong}");
        }
    }

    #[test]
    fn an_estimate_has_to_make_sense() {
        let new = |done, of, hours| Estimate::new("Atlas", done, of, hours, "");
        new(34, 120, Some([6.0, 9.0])).unwrap();
        new(34, 120, None).unwrap_err();
        new(5, 4, Some([1.0; 2])).unwrap_err();
        new(0, 0, None).unwrap_err();
        Estimate::new(" ", 1, 2, Some([1.0; 2]), "").unwrap_err();
        // Nothing is left of what is done, whatever was said.
        assert_eq!(new(4, 4, Some([1.0; 2])).unwrap().high, 0.0);
    }

    #[test]
    fn every_name_makes_a_file() {
        let folder = tempfile::tempdir().unwrap();
        let long = "\u{436}".repeat(80);
        for name in ["a/b", "..", &long, &format!("{long}x")] {
            let told = Estimate::new(name, 1, 2, Some([1.0; 2]), "").unwrap();
            told.keep(folder.path()).unwrap();
        }
        assert_eq!(fs::read_dir(folder.path()).unwrap().count(), 4);
    }

    #[test]
    fn an_old_estimate_counts_no_more() {
        let mut told = Estimate::new("Atlas", 1, 2, Some([1.0; 2]), "").unwrap();
        told.told = 1000.0;
        assert!(told.counts(1000.0 + STALE - 1.0));
        assert!(!told.counts(1000.0 + STALE));
        assert!(!told.counts(1000.0 - 2.0 * AHEAD));
        told.high = 1e290;
        assert!(!told.counts(1000.0));
        told.high = told.low;
        told.done = 3;
        assert!(!told.counts(1000.0));
    }
}
