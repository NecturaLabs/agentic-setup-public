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
