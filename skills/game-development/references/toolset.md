# Tools, skills and agents for the game

Set up what this game will use in its first two milestones. Add the rest when its work starts. Every unused tool, skill or agent costs
context in every session.

## Adopt before you build

In this order: the engine's own tools and command line; the engine maker's official agent plugin or MCP server; the user's shared tools
from earlier games; a maintained open-source tool; only then a script of your own. Record what was checked and why it was taken or
refused. The survey lists the helpers that are already here.

Enable the engine's plugin, the Blender connection and the language server for this project only. Then prove each one with a harmless
call: list the toolsets, read one object, open one scene. A tool in a settings file is not yet a tool that works.

## Tools

Each is one command without prompts, runs quietly, exits non-zero on failure, and prints a short
result instead of the engine's whole log.

| Tool | Must do |
|---|---|
| **build** | Compile or import the project headless. Print errors once |
| **test** | Run the rules' tests, and the engine's automated tests headless. An empty or crashed run fails |
| **play** | Start the game at a named scene with a named state (weapon in hand, night, low health), so nobody walks there by hand |
| **capture** | Pictures and short clips from fixed cameras, the gameplay camera first, at the target resolution. The same cameras every time |
| **measure** | Frame time per thread and GPU pass on a fixed route, plus memory. Writes numbers that can be compared |
| **import** | Bring an asset in with the project's scale, names, materials, collision and levels of detail, and add it to `docs/assets.md` |
| **check assets** | Fail on missing sources or licences, wrong scale, oversized textures, missing collision, paints outside the palette |
| **package** | The build a player gets. Run it from the first milestone: a game that only runs in the editor is not done |
| **lint** | The strictest setup the stack has. `project-setup` brings it after the plan |

Keep game rules (damage, movement numbers, scoring) in code without engine types where the engine allows it, so they are tested in a
second. Generate scenes and bulk assets from scripts or data where that is practical: agents repeat and review text far better than
clicks in an editor.

Write the traps you hit into `docs/playbook/` with the command that works.

## Agents

Make an agent only for a role that recurs, and start with the first three.

| Agent | Judges or does | Needed when |
|---|---|---|
| **Code reviewer** | Rules, engine lifecycle, threading, memory, networking, against the engine's current practice and the rows of the fundamentals page the change touches | Always |
| **Look reviewer** | Captures against `DESIGN.md`, the approved concepts and the slop page: light, materials, shape, scale, readability, defects | Always |
| **Engine verifier** | That every class, node, setting and flag a plan names exists in the installed version. Read-only | Always: models remember older versions |
| **Feel reviewer** | Clips and numbers: delay from input to result, weight, camera, hit feedback, against the brief and the control, hits and camera rows of the fundamentals page | The core loop is playable |
| **AI behavior reviewer** | Decision logs, clips with the debug view on, and timings, against the brief and the audit of the page for AI behavior | Enemies, companions or crowds are in play |
| **Animation reviewer** | Contact sheets, measurements and slow clips against the audit of the page for animation: answer to input, tells, sliding feet, jumps, hits at a low frame rate | Characters or creatures move |
| **Pose judge** | Only the folder and brief that `scripts/acceptance.py blind` writes: hands, grips, items, poses, single frames. No numbers, no history, a fresh one for each reading | Anything animated or held is about to be called good |
| **Level reviewer** | Routes, sight lines, landmarks, scale, collision, places to get stuck, scattered props, rooms that repeat | There is a level |
| **Asset reviewer** | Topology, texture density, seams, light in the color map, skinning, clipping, all sides, licence and ledger, against the slop page | Assets come in regularly |
| **Performance reviewer** | The measure tool's numbers against the budget, and which pass or thread broke it | A budget is at risk |
| **Audio reviewer** | Loudness, repetition, mix, masking, missing sounds, voices with the wrong intention, music without a form | Sound is in |
| **Interface reviewer** | Menus and HUD at the smallest screen, contrast, focus with a controller, text length. Runs Impeccable's `audit` and aims for 20 of 20 | There is more than a placeholder |
| **Text reviewer** | Everything a player reads or hears, for generic, padded, repeated or false writing and for voices that all sound alike. Use the `text-slop-reviewer` agent where it is installed, else write one: it returns exact cuts and rewrites and edits nothing | There is text beyond placeholders, above all generated text |
| **Playtester** | Plays through the tools: goes everywhere, presses everything, reports what broke with steps | Before each milestone gate |

For each agent write: what it judges against (name the files), what evidence it gets (captures, clips, numbers, a diff), what it returns
(findings with place, evidence and the rule broken, worst first), and that it does not edit. A reviewer gets the evidence, never the
author's opinion of it, and is not told who or what made the work: scores move with the label. Give each the cheapest model that does its
job; judging pictures needs one that sees well.

Give each reviewer the path of the page it judges against, since it has not seen this skill: `fundamentals.md` and `fundamentals-more.md`,
or `ai-behavior.md` and the engine's section of `ai-engines.md`, `animation.md` and in Unreal `animation-unreal.md`, `slop.md` for what is
seen and heard, `slop-text.md` for words, all in this skill's `references` folder. The pose judge is the exception: it gets its folder and
nothing else, since `visual-acceptance.md` tells what is hidden there.

## Skills

Turn a procedure into a project skill once it has worked twice: making a character or prop, capturing and judging the look, adding a
level, balancing, packaging and releasing. Each holds the commands, the order, the traps and how one knows that it worked.
