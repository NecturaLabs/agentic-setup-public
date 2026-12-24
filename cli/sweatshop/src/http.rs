//! The page and its live events, for this computer's own browser and nobody else.

use crate::floor::Floor;
use crate::{remote, service};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::thread;
use std::time::Duration;

/// The least time between two updates of one page.
const SPACING: Duration = Duration::from_millis(150);
/// The most, so that a page can tell a quiet server from a dead one.
const BEAT: Duration = Duration::from_secs(5);
/// A client that takes longer than this is gone.
const PATIENCE: Duration = Duration::from_secs(10);
/// Connections open at once.
const MOST: usize = 32;
/// The largest request that is read.
const REQUEST: usize = 16_384;
/// The place in `index.html` that the first picture's data takes.
const FIRST: &str = "{}";

const HEADERS: &str = "Cache-Control: no-store\r\n\
    Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; \
    connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n\
    Cross-Origin-Resource-Policy: same-origin\r\n\
    Referrer-Policy: no-referrer\r\n\
    X-Content-Type-Options: nosniff\r\n\
    Connection: close\r\n";

/// The page's files: name, type and contents.
const FILES: [(&str, &str, &[u8]); 4] = [
    (
        "index.html",
        "text/html; charset=utf-8",
        include_bytes!("../page/index.html"),
    ),
    (
        "page.css",
        "text/css; charset=utf-8",
        include_bytes!("../page/page.css"),
    ),
    (
        "page.js",
        "text/javascript; charset=utf-8",
        include_bytes!("../page/page.js"),
    ),
    (
        "atkinson.woff2",
        "font/woff2",
        include_bytes!("../page/atkinson.woff2"),
    ),
];

/// The server.
#[derive(Debug)]
pub struct Server {
    floor: Arc<Floor>,
    port: u16,
    folder: Option<PathBuf>,
    open: AtomicUsize,
    end: AtomicBool,
}

impl Server {
    /// A server for `floor`. With a `folder`, the page comes from there and not from the program.
    pub const fn new(floor: Arc<Floor>, port: u16, folder: Option<PathBuf>) -> Self {
        Self {
            floor,
            port,
            folder,
            open: AtomicUsize::new(0),
            end: AtomicBool::new(false),
        }
    }

    /// Answer until this program is asked to stop.
    pub fn serve(self) -> io::Result<()> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, self.port))?;
        let server = Arc::new(self);
        for stream in listener.incoming() {
            if server.end.load(Ordering::Relaxed) {
                break;
            }
            let Ok(stream) = stream else { continue };
            let server = Arc::clone(&server);
            thread::spawn(move || {
                if server.open.fetch_add(1, Ordering::Relaxed) < MOST {
                    // An error here is a page that was closed.
                    drop(server.answer(stream));
                }
                server.open.fetch_sub(1, Ordering::Relaxed);
            });
        }
        remote::hang_up();
        Ok(())
    }

    fn file(&self, name: &str) -> Option<(&'static str, Vec<u8>)> {
        let (name, kind, built_in) = FILES.iter().find(|file| file.0 == name)?;
        let own = self
            .folder
            .as_ref()
            .and_then(|folder| std::fs::read(folder.join(name)).ok());
        Some((kind, own.unwrap_or_else(|| built_in.to_vec())))
    }

    fn build(&self) -> String {
        let mut hasher = DefaultHasher::new();
        for (name, ..) in FILES {
            self.file(name).hash(&mut hasher);
        }
        format!("{:016x}", hasher.finish())
    }

    fn answer(&self, mut stream: TcpStream) -> io::Result<()> {
        stream.set_read_timeout(Some(PATIENCE))?;
        stream.set_write_timeout(Some(PATIENCE))?;
        stream.set_nodelay(true)?;
        let Some((path, is_stop)) = self.asked(&mut stream)? else {
            return respond(
                &mut stream,
                "403 Forbidden",
                "text/plain",
                b"Not for you.\n",
            );
        };
        if is_stop {
            respond(&mut stream, "200 OK", "text/plain", b"Goodbye.\n")?;
            self.end.store(true, Ordering::Relaxed);
            // The listener waits for a connection; this one lets it see that it is over.
            return TcpStream::connect((Ipv4Addr::LOCALHOST, self.port)).map(drop);
        }
        if path == "/events" {
            return self.events(&mut stream);
        }
        if path == "/state" {
            let state = serde_json::to_vec(&self.floor.snapshot(&self.build()))?;
            return respond(&mut stream, "200 OK", "application/json", &state);
        }
        let name = if path == "/" {
            "index.html"
        } else {
            path.trim_start_matches('/')
        };
        let Some((kind, mut body)) = self.file(name) else {
            return respond(
                &mut stream,
                "404 Not Found",
                "text/plain",
                b"Nothing here.\n",
            );
        };
        if name == "index.html" {
            // What is known now goes with the page, so that its first picture is already right.
            let state = serde_json::to_string(&self.floor.snapshot(&self.build()))?;
            let page = String::from_utf8_lossy(&body);
            body = page
                .replacen(FIRST, &state.replace('<', "\\u003c"), 1)
                .into_bytes();
        }
        respond(&mut stream, "200 OK", kind, &body)
    }

    /// The path of a request from this computer's own browser, and whether it is this program's own
    /// wish to stop; `None` for any other request.
    fn asked(&self, stream: &mut TcpStream) -> io::Result<Option<(String, bool)>> {
        let mut read = Vec::new();
        let mut piece = [0; 2048];
        loop {
            let count = stream.read(&mut piece)?;
            read.extend(piece.iter().take(count));
            let mut headers = [httparse::EMPTY_HEADER; 64];
            let mut request = httparse::Request::new(&mut headers);
            match request.parse(&read) {
                Ok(httparse::Status::Complete(_)) => return Ok(self.is_welcome(&request)),
                Ok(httparse::Status::Partial) if count > 0 && read.len() < REQUEST => {}
                _ => return Ok(None),
            }
        }
    }

    fn is_welcome(&self, request: &httparse::Request<'_, '_>) -> Option<(String, bool)> {
        let header = |name: &str| {
            let mut same = request
                .headers
                .iter()
                .filter(|header| header.name.eq_ignore_ascii_case(name));
            let value = same.next().map(|header| header.value);
            value.filter(|_| same.next().is_none())
        };
        // A website that points its own name at this address, or that sends a request here, gets nothing.
        let host = header("Host")?;
        let is_ours = ["127.0.0.1", "localhost"]
            .iter()
            .any(|name| host == format!("{name}:{}", self.port).as_bytes());
        let is_own = matches!(
            header("Sec-Fetch-Site"),
            None | Some(b"none" | b"same-origin")
        );
        let path = request.path?.split('?').next()?;
        let is_stop =
            request.method == Some("POST") && path == "/stop" && header(service::OWN).is_some();
        let is_look = request.method == Some("GET");
        ((is_look || is_stop) && is_ours && is_own).then(|| (path.to_owned(), is_stop))
    }

    fn events(&self, stream: &mut TcpStream) -> io::Result<()> {
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n{HEADERS}\r\nretry: 1000\n\n"
        )?;
        let mut known = u64::MAX;
        loop {
            known = self.floor.wait(known, BEAT);
            let state = serde_json::to_string(&self.floor.snapshot(&self.build()))?;
            stream.write_all(format!("data: {state}\n\n").as_bytes())?;
            thread::sleep(SPACING);
        }
    }
}

fn respond(stream: &mut TcpStream, status: &str, kind: &str, body: &[u8]) -> io::Result<()> {
    let length = body.len();
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {length}\r\n{HEADERS}\r\n"
    )?;
    stream.write_all(body)
}
