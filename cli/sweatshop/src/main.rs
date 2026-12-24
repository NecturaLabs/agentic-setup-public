//! The `agent-sweatshop` command.

use agent_sweatshop::config::{Asked, Config};
use agent_sweatshop::floor::{self, Floor};
use agent_sweatshop::{http::Server, service};
use clap::{Args, Parser, Subcommand};
use std::io::{self, Write};
use std::path::PathBuf;
use std::process::ExitCode;

/// A live picture of the coding agents at work, on a page that only this computer can open.
///
/// ~/.config/agent-sweatshop/config.json may add other computers, names and jobs.
#[derive(Debug, Parser)]
#[command(version)]
struct Cli {
    #[command(subcommand)]
    does: Does,
}

#[derive(Debug, Subcommand)]
enum Does {
    /// Serve the page in the background and print its address
    Start(At),
    /// End it
    Stop(At),
    /// End it and start it again, with a new program or configuration
    Restart(At),
    /// Say who is at work, in words
    Status(At),
    /// Print the address of one project, several, or all
    Url {
        #[command(flatten)]
        at: At,
        /// Show only this project; may be given again
        #[arg(long = "project", value_name = "NAME")]
        projects: Vec<String>,
        /// The board with every project's plan instead of the rooms
        #[arg(long)]
        board: bool,
    },
    /// For a session-start hook: ask the agent to keep its steps, while the sweatshop runs
    Remind(At),
    /// Serve the page in the foreground
    Serve {
        #[command(flatten)]
        at: At,
        /// Take the page's files from this folder, to work on them
        #[arg(long, value_name = "FOLDER")]
        page: Option<PathBuf>,
    },
    /// Print this computer's agents as lines of JSON; other computers run this
    #[command(hide = true)]
    Collect {
        /// Read what is asked, a line of JSON, from the input
        #[arg(long)]
        asked: bool,
        /// Delete this program's own file: it was sent here for one run
        #[arg(long)]
        passing_through: bool,
    },
}

#[derive(Args, Clone, Copy, Debug)]
struct At {
    /// The port on 127.0.0.1
    #[arg(long, default_value_t = 8799)]
    port: u16,
}

fn main() -> ExitCode {
    match run(Cli::parse().does) {
        Ok(code) => code,
        // Whoever read this has seen enough, as `head` does.
        Err(error) if error.kind() == io::ErrorKind::BrokenPipe => ExitCode::SUCCESS,
        Err(error) => {
            service::note(&format!("agent-sweatshop: {error}"));
            ExitCode::FAILURE
        }
    }
}

fn run(does: Does) -> io::Result<ExitCode> {
    let mut out = io::stdout();
    match does {
        Does::Start(At { port }) => {
            Config::load()?; // say what is wrong with it here, not in a log
            service::start(port)?;
            writeln!(out, "{}", service::address(port, &[]))?;
        }
        Does::Restart(At { port }) => {
            Config::load()?;
            service::stop(port)?;
            service::start(port)?;
            writeln!(out, "{}", service::address(port, &[]))?;
        }
        Does::Stop(At { port }) => {
            writeln!(
                out,
                "{}",
                if service::stop(port)? {
                    "stopped"
                } else {
                    "not running"
                }
            )?;
        }
        Does::Status(At { port }) => return status(port, &mut out),
        Does::Url {
            at,
            projects,
            board,
        } => {
            let sign = if projects.is_empty() { '?' } else { '&' };
            let view = if board {
                format!("{sign}board")
            } else {
                String::new()
            };
            writeln!(out, "{}{view}", service::address(at.port, &projects))?;
        }
        Does::Remind(At { port }) => {
            if service::is_running(port) {
                writeln!(out, "{}", service::reminder())?;
            }
        }
        Does::Serve { at, page } => {
            Server::new(Floor::open(&Config::load()?), at.port, page).serve()?;
        }
        Does::Collect {
            asked,
            passing_through,
        } => {
            if passing_through {
                std::fs::remove_file(std::env::current_exe()?)?;
            }
            let asked = if asked {
                let mut line = String::new();
                io::stdin().read_line(&mut line)?;
                serde_json::from_str(&line)?
            } else {
                Asked::default()
            };
            floor::collect(asked, |word| {
                serde_json::to_string(word).is_ok_and(|line| writeln!(out, "{line}").is_ok())
            });
        }
    }
    Ok(ExitCode::SUCCESS)
}

fn status(port: u16, out: &mut impl Write) -> io::Result<ExitCode> {
    if !service::is_running(port) {
        writeln!(out, "not running")?;
        return Ok(ExitCode::FAILURE);
    }
    writeln!(out, "{}", service::address(port, &[]))?;
    let Some(state) = service::ask(port) else {
        writeln!(
            out,
            "another version of it runs; `agent-sweatshop restart` replaces it"
        )?;
        return Ok(ExitCode::SUCCESS);
    };
    for place in state
        .machines
        .values()
        .filter(|place| place.lost > 0 || !place.met)
    {
        writeln!(out, "no word from {}", place.label)?;
    }
    for agent in state.agents {
        let steps = agent
            .quest
            .map(|quest| format!(" ({} of {})", quest.done, quest.of));
        writeln!(
            out,
            "{}: {}{}: {}",
            agent.project,
            agent.name,
            steps.unwrap_or_default(),
            agent.text
        )?;
    }
    Ok(ExitCode::SUCCESS)
}
