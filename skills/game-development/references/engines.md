# Choosing the engine

## Match, then suggest

The survey knows launchers, usual folders and unpacked copies, and it misses others (Steam, GameMaker, Defold, a renamed folder). Ask the
user before you call an engine missing.

Start with what is installed. Go through the brief and ask of each installed engine: does it reach every platform, can it draw the look
on the weakest device, does it carry the network or world size, can its editor run on this machine, and does the user know it? An
engine that is installed, known and good enough beats a better one that is neither.

**Suggest another engine only when no installed one fits**, and say which line of the brief rules them out. Ask one question: your
recommendation first, then at most three alternatives, each with what it makes easy, what it makes hard and what it costs.

| Engine | Suggest first for | Think twice for |
|---|---|---|
| **Unreal Engine** | Realistic or large 3D worlds, shooters and third-person games, cinematic light, networked action | 2D, phones, small downloads, the web (experimental in 5.9, without its large-scale geometry, shadow and ray tracing features), weak development machines (32 GB of memory and 8 GB of video memory recommended) |
| **Unity** | Mobile, stylized 3D, 2D and 3D in one project, many platforms, XR | Terms that change with company revenue; consoles need a paid plan |
| **Godot** | 2D, small and mid-size 3D, open source, light machines, fast starts | High-end 3D; consoles go through porting companies; projects in C# cannot be exported to the web |
| **Three.js** | Games that live on a web page, instant play from a link, small 3D scenes, custom rendering | Everything an engine brings and it does not: editor, physics, animation tools, consoles |
| **Others** | 2D on the web: Phaser, or PixiJS as a renderer. 3D on the web with an editor or more built in: PlayCanvas, Babylon.js. Pure 2D: GameMaker, Defold. Code-only in Rust: Bevy | Smaller communities, and models know their current versions less well |

Web libraries need no installation, so they count neither as installed nor as missing. Read on 2026-12-29. Versions, prices and terms move: check the vendor's own page before you quote one, and tell the user about any
royalty, seat price or revenue limit before they choose.

Installing an engine is the user's step. Give the official source, the download size, the licence they accept, and the command where
there is one.

## Research the version that will be used

First look up the engine's **newest stable release** and compare it with the installed one. Where a newer one exists, tell the user what it
would bring this game, what it risks (plugins, a very fresh release, a large download) and which you recommend. A new project is the
cheapest moment to move up.

Models remember older versions, and every later choice rests on this one. Before choosing techniques, read about the exact installed or
chosen version, in this order: release notes, the vendor's documentation for that version, its source or headers, its issue tracker,
then talks and articles from this year. Write into `docs/research.md`, each finding with its date and link:

- **What is new and production-ready** that this game could use, and which older way it replaces.
- **What is experimental, deprecated or removed.** An experimental feature needs a reason, a test on this machine and a fallback.
- **What each target platform lacks**, from the feature tables: graphics API, ray tracing, texture formats, memory.
- **Agent and automation tools**: command line, headless mode, remote control, official plugins, test and profiling tools.
- **Known faults** on this operating system and graphics card.
- **How two or three games like this one were made**, where their developers told it.

Check every feature name that ends up in a plan against the installed version itself: its headers, its settings, its class list.

## The engine's own agent tools

Use these before writing your own. As read on 2026-12-29:

| Engine | Tools |
|---|---|
| Unreal | The built-in Unreal MCP plugin (experimental, 5.8 and later; local only and without a password, so never expose its port) with toolsets for the editor and for Fab, Epic's plugin for Claude Code, command-line tools for build, cook, tests and scripts |
| Unity | The official `unity` command line (`build`, `test`, `run`, `mcp`), Unity's plugin for coding agents |
| Godot | `godot --headless` with `--import`, `--script`, `--check-only`, `--export-release`; community MCP bridges, to be judged like any third-party code |
| Three.js | Documentation written for models (`threejs.org/docs/llms.txt`), the browser's own tools |
| Phaser, PixiJS, PlayCanvas, GameMaker | Official skills, MCP servers or a command line; look on the vendor's site |

## Before the engine is final

Make an empty project and prove the whole way on this machine: create, build, run without sound, capture a picture, and export or
package for the hardest platform in the brief. An engine that cannot do that here is not chosen yet.
