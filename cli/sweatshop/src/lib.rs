//! A live picture of the coding agents at work, on a page that only this computer can open.
//!
//! [`machine`] finds the agents of one computer and reads what their harness records about them;
//! [`floor`] keeps the latest word of every computer; [`http`] serves it and pushes each change.

pub mod config;
pub mod estimate;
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

/// The text as one part of an address, or as the name of a file.
pub fn encoded(text: &str) -> String {
    let digit = |half: u8| {
        char::from_digit(half.into(), 16)
            .unwrap_or('0')
            .to_ascii_uppercase()
    };
    let mut out = String::new();
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.extend(['%', digit(byte / 16), digit(byte % 16)]);
        }
    }
    out
}

/// The same text with a capital first letter.
pub fn capital(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(letters).collect()
    })
}

/// Words after which a value follows that nobody else should read.
const SECRETS: [&str; 5] = ["password", "passphrase", "passwd", "passcode", "pwd"];
/// The same, though they are common in talk about code: only a word with a digit counts as a value.
const KEYS: [&str; 6] = ["token", "secret", "key", "apikey", "api-key", "credentials"];
/// What goes on after "password" without being one: "the password for staging", "a passphrase prompt".
const PLAIN: [&str; 36] = [
    "a", "after", "and", "are", "as", "at", "before", "box", "by", "check", "dialog", "field",
    "for", "form", "from", "hash", "if", "in", "input", "manager", "of", "on", "or", "page",
    "policy", "prompt", "reset", "rules", "screen", "store", "that", "when", "where", "which",
    "with", "without",
];

/// What was said last before the word that is looked at.
#[derive(Clone, Copy, PartialEq)]
enum Heard {
    Nothing,
    /// The name of a secret, right before.
    Name {
        is_secret: bool,
    },
    /// "The password for the staging server": so many words after it, and it may still be told.
    Phrase {
        is_secret: bool,
        words: u8,
    },
    /// "The password is": what comes next is the value, or for a key what has a digit.
    Link {
        is_secret: bool,
    },
    /// Inside of a passphrase, which has several words.
    Passphrase,
}

/// The same words without anything that looks like a password or a key: `…` stands in its place.
///
/// People paste such things into a conversation, and a sentence of it may end up on the page.
pub fn discreet(text: &str) -> String {
    let has_digit = |word: &str| word.contains(|letter: char| letter.is_ascii_digit());
    let mut out: Vec<&str> = Vec::new();
    let mut heard = Heard::Nothing;
    let mut is_phrase = false; // the secret has several words
    let mut before = String::new();
    let mut is_told = false; // "use the password": it may come right after
    for word in text.split_whitespace() {
        let name = plain(word.split_once(['=', ':']).map_or(word, |(name, _)| name));
        let is_secret = names(&SECRETS, &name) || name == "pin" || name.ends_with("_pin");
        let is_named = is_secret || names(&KEYS, &name);
        let ends = word.ends_with(['.', ',', ';', '!', '?', ')']);
        let is_link = matches!(name.as_str(), "is" | "was" | "to" | "");
        let is_value = match heard {
            Heard::Nothing | Heard::Phrase { .. } => false,
            Heard::Name { is_secret } => {
                has_digit(word)
                    || (is_secret && is_told && !is_link && !PLAIN.contains(&name.as_str()))
            }
            Heard::Link { is_secret } => has_digit(word) || (is_secret && !is_link),
            Heard::Passphrase => true,
        };
        if is_key(word) || is_value {
            if out.last() != Some(&"\u{2026}") {
                out.push("\u{2026}");
            }
            let goes_on = is_value && is_phrase && !ends;
            heard = if goes_on {
                Heard::Passphrase
            } else {
                Heard::Nothing
            };
            continue;
        }
        out.push(word);
        let has_colon = word.ends_with([':', '=']);
        heard = match heard {
            _ if is_named => {
                is_phrase = name.ends_with("phrase");
                is_told = matches!(before.as_str(), "use" | "enter" | "type" | "try" | "with");
                if has_colon {
                    Heard::Link { is_secret }
                } else {
                    Heard::Name { is_secret }
                }
            }
            _ if ends => Heard::Nothing,
            // "The token is too long" speaks of no value, "the password is banana" does.
            Heard::Name { is_secret } | Heard::Link { is_secret } if is_link => {
                Heard::Link { is_secret }
            }
            Heard::Name { is_secret }
                if matches!(name.as_str(), "for" | "of" | "on" | "at" | "in" | "from") =>
            {
                Heard::Phrase {
                    is_secret,
                    words: 1,
                }
            }
            Heard::Phrase { is_secret, .. }
                if has_colon || matches!(name.as_str(), "is" | "was") =>
            {
                Heard::Link { is_secret }
            }
            Heard::Phrase { is_secret, words } if words < 6 => Heard::Phrase {
                is_secret,
                words: words + 1,
            },
            _ => Heard::Nothing,
        };
        if !matches!(name.as_str(), "the" | "a" | "my" | "our" | "this" | "your") {
            before = name;
        }
    }
    out.join(" ")
}

fn plain(word: &str) -> String {
    word.trim_matches(|letter: char| !letter.is_alphanumeric())
        .to_lowercase()
}

fn names(all: &[&str], name: &str) -> bool {
    all.iter().any(|one| name.ends_with(one))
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
    // "API_KEY=abc", also among others in an address.
    let has_named_value = || {
        word.split(['?', '&', '#', ';', ',', '/', '"', '\''])
            .filter_map(|part| part.split_once(['=', ':']))
            .any(|(name, value)| {
                let name = plain(name);
                !value.is_empty()
                    && (names(&SECRETS, &name) || names(&KEYS, &name) || name == "pin")
            })
    };
    (bare.len() > 12 && STARTS.iter().any(|start| bare.starts_with(start)))
        || word.contains("-----BEGIN")
        || has_long_run()
        || has_login()
        || has_named_value()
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
            (
                "The password for staging is hunter2",
                "The password for staging is …",
            ),
            (
                "The password of the server: banana, so try it",
                "The password of the server: … so try it",
            ),
            (
                "Set the password of the wiki. It is new",
                "Set the password of the wiki. It is new",
            ),
            ("Get https://x.example/?api_key=abc123 first", "Get … first"),
            ("Get https://x.example/?a=1&password=x", "Get …"),
            (
                "Use the passphrase correct horse battery",
                "Use the passphrase …",
            ),
            (
                "The passphrase is correct horse battery. Then go",
                "The passphrase is … Then go",
            ),
            (
                "Log in with password hunter-zebra now",
                "Log in with password … now",
            ),
            ("PIN: 1234", "PIN: …"),
        ] {
            assert_eq!(discreet(said), told);
        }
        for said in [
            "Mend the key map, then rest",
            "The token limit is too low",
            "Look at feature-lists-c45e22ce56ac9f09",
            "Count the 12 tokens in lexer.rs",
            "Reset the password form",
            "Use the password field of the form",
            "Ask for a passphrase before export",
            "Mend the password reset, which is slow",
            "Spin for 3 seconds",
            "Read https://docs.example/guide?page=2",
        ] {
            assert_eq!(discreet(said), said);
        }
    }
}
