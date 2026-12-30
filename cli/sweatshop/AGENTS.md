# agent-sweatshop — agent guidelines

A Rust 1.88+ program (edition 2024) that serves one local page of the coding agents at work. The page is TypeScript with three.js.
Its skill is `skills/agent-sweatshop/`; the root `AGENTS.md` applies too.

## Commands

From `cli/sweatshop`:

- Test: `cargo test --locked`
- Lint: `cargo clippy --all-targets --locked -- -D warnings`, `cargo fmt --check`, and
  `python3 ../../lint/rust/check_cargo_lints.py --managed ../../lint/rust/cargo-lints.toml .`
- Run your build: `cargo run -- serve --port 8801 --page page`. It takes the page's files from disk, so a reload shows a change.

From `cli/sweatshop/web`, with the Bun version that `ci.yml` in agentic-setup-public names:

- Once: `bun install --frozen-lockfile`
- Lint and types: `bun run check`
- Test: `bun test`. It rehearses whole floors and reports whatever goes through something else; `SEED=<n>` plays another run.
- Build: `bun run build` writes `../page/page.js`, which is committed, since `cargo install` has no Bun. CI in agentic-setup-public builds it again and compares.
- Models: `blender -b --factory-startup --python-exit-code 1 -P ../models/robot.py` writes `src/models.txt`. Build the page afterwards.

## Map

- `src/machine.rs` finds the agents of one computer; `record.rs` reads one agent's record; `work.rs` puts a tool call into plain words;
  `limits.rs` reads usage limits; `estimate.rs` keeps what agents tell of whole projects; `floor.rs` keeps the latest word of every computer; `remote.rs` follows others over SSH; `http.rs` serves it.
- `web/src/state.ts` holds what the server told; `outlook.ts` works out how far it is and the time left; `pages.ts` deals projects into pages; `plan.ts` places the rooms; `theatre.ts` plays them;
  `actor.ts` is one agent's life; `robot.ts` and `poses.ts` move its body; `pets.ts`, `quadruped.ts` and `parrot.ts` are the pets;
  `board.ts` is the board; `stage.ts` draws.

## Conventions

- **Never show what a record holds beyond a short summary.** A command's text may hold a key: `work.rs` turns it into a sentence or takes the
  description its agent wrote. Fixtures are made up, never copied from a real record.
- **Never invent progress.** What no record tells is shown as unknown.
- The page stays on `127.0.0.1`, checks the host name and keeps its content policy: no inline script, no inline style, nothing from elsewhere.
- Nothing goes through anything else. A new pose, tool or animal joins the rehearsals in `robot.test.ts` or `floor.test.ts`. Fix the
  movement, not the tolerance.
- A page out of sight draws nothing, and movement follows the system's wish for less of it.
- Words on the page are short and plain, and say "clankers" for the agents.
- Every part works on Linux, macOS and Windows. What only one of them has stays behind `cfg` with a fallback.
