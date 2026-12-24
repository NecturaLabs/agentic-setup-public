//! A live picture of the coding agents at work, on a page that only this computer can open.
//!
//! [`machine`] finds the agents of one computer and reads what their harness records about them;
//! [`floor`] keeps the latest word of every computer; [`http`] serves it and pushes each change.

pub mod config;
pub mod floor;
pub mod http;
pub mod limits;
pub mod machine;
pub mod record;
pub mod remote;
pub mod service;
pub mod work;

use std::time::{SystemTime, UNIX_EPOCH};

/// Seconds since 1970, by this computer's clock.
pub fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |since| since.as_secs_f64())
}

/// The first words of `text` on one line, `most` characters at most and never half a word.
pub fn short(text: &str, most: usize) -> String {
    let mut whole = String::new();
    for word in text.split_whitespace() {
        let long = whole.chars().count() + 1 + word.chars().count();
        if !whole.is_empty() && long > most {
            break;
        }
        if !whole.is_empty() {
            whole.push(' ');
        }
        whole.push_str(word);
    }
    whole.chars().take(most).collect()
}

/// The same text with a capital first letter.
pub fn capital(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(letters).collect()
    })
}

/// The same words without anything that looks like a password or a key: `…` stands in its place.
///
/// People paste such things into a conversation, and a sentence of it may end up on the page.
pub fn discreet(text: &str) -> String {
    /// Words after which a value follows that nobody else should read.
    const SECRETS: [&str; 6] = ["password", "passphrase", "passwd", "passcode", "pwd", "pin"];
    /// The same, though they are common in talk about code: only a word with a digit counts as a value.
    const KEYS: [&str; 6] = ["token", "secret", "key", "apikey", "api-key", "credentials"];
    let plain = |word: &str| {
        word.trim_matches(|letter: char| !letter.is_alphanumeric())
            .to_lowercase()
    };
    let has_digit = |word: &str| word.contains(|letter: char| letter.is_ascii_digit());
    let mut out: Vec<&str> = Vec::new();
    // After the name of a secret: whether an "is" or a colon followed, so that any word is its value.
    let mut after: Option<bool> = None;
    for word in text.split_whitespace() {
        let (name, value) = word.split_once(['=', ':']).unwrap_or((word, ""));
        let name = plain(name);
        let ends = |names: &[&str]| names.iter().any(|one| name.ends_with(one));
        let is_secret = ends(&SECRETS);
        let is_named = is_secret || ends(&KEYS);
        let is_link = matches!(name.as_str(), "is" | "was" | "to" | "");
        let is_value = after.is_some_and(|linked| has_digit(word) || (linked && !is_link));
        if is_key(word) || (is_named && !value.is_empty()) || is_value {
            out.push("\u{2026}");
            after = None;
            continue;
        }
        out.push(word);
        after =
            match after {
                _ if is_secret => Some(word.ends_with([':', '='])),
                _ if is_named => Some(false),
                // "The token is too long" speaks of no value, "the password is banana" does.
                Some(linked) if is_link => Some(
                    linked
                        || out.iter().rev().nth(1).is_some_and(|word| {
                            SECRETS.iter().any(|one| plain(word).ends_with(one))
                        }),
                ),
                _ => None,
            };
    }
    out.join(" ")
}

/// Whether a word is a key by its own look.
fn is_key(word: &str) -> bool {
    const STARTS: [&str; 9] = [
        "sk-",
        "ghp_",
        "gho_",
        "ghs_",
        "github_pat_",
        "glpat-",
        "xox",
        "AKIA",
        "eyJ",
    ];
    /// Letters and digits in one run: no word, version or number of a session is that long.
    const LONG: usize = 20;
    let bare = word.trim_start_matches(|letter: char| !letter.is_alphanumeric());
    let has_long_run = || {
        word.split(|letter: char| !letter.is_ascii_alphanumeric())
            .filter(|run| run.len() >= LONG)
            .any(|run| {
                run.contains(|letter: char| letter.is_ascii_digit())
                    && run.contains(|letter: char| letter.is_ascii_alphabetic())
            })
    };
    let has_login = || {
        word.split_once("://")
            .and_then(|(_, rest)| rest.split('/').next()?.split_once('@'))
            .is_some_and(|(login, _)| login.contains(':'))
    };
    (bare.len() > 12 && STARTS.iter().any(|start| bare.starts_with(start)))
        || word.contains("-----BEGIN")
        || has_long_run()
        || has_login()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_and_passwords_are_left_out() {
        for (said, told) in [
            (
                "The staging password is hunter2-zebra so log in and look",
                "The staging password is … so log in and look",
            ),
            ("Use password: banana now", "Use password: … now"),
            ("Set API_KEY=abc for it", "Set … for it"),
            ("The token abc123 expired", "The token … expired"),
            ("Try ghp_abcdefghijklmnop please", "Try … please"),
            ("Open https://me:pw@host.example/x", "Open …"),
            ("It is a1b2c3d4e5f6a7b8c9d0e1f2", "It is …"),
        ] {
            assert_eq!(discreet(said), told);
        }
        for said in [
            "Mend the key map, then rest",
            "The token limit is too low",
            "Look at feature-lists-c45e22ce56ac9f09",
            "Count the 12 tokens in lexer.rs",
            "Reset the password form",
        ] {
            assert_eq!(discreet(said), said);
        }
    }
}
