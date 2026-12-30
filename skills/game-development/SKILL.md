---
name: game-development
description: Takes a game from an idea to an approved, set-up project and checks it at each milestone — finds the machine's game engines, Blender and asset services (Meshy, Tripo, Higgsfield, ElevenLabs, Codex and Azure Foundry images, Fab) with their balances, interviews the user until the brief is approved, locks a visual direction on picked concepts, chooses engine, rendering, animation, audio and game-feel techniques within a frame budget, sets up tools and specialist agents, and audits the fundamentals (movement, camera, hits, physics step, drawing cost). Use when a new project is a game or interactive 3D world (project-setup hands over to it), when choosing an engine, art style or asset source for one, when an existing game reaches a milestone or needs its direction, technology, assets or fundamentals checked, or when a mechanic is to be briefed. Not for one known bug (debugging), not for driving an engine's editor (its own plugin), fetching a single asset, or a game's website or menus alone (a frontend skill).
license: Apache-2.0. See the repository LICENSE
compatibility: The survey script needs Python 3.11 or later. Everything else works in any harness that can run commands and ask the user questions.
metadata:
  version: "0.2.0"
---

# Game development

Owns what has to be true before a game is built, and checks at each milestone that it still is: what the game is, what it looks
like, which engine and techniques carry it, where its assets come from, and which tools and agents build it. The user decides all of
these. You bring evidence and a recommendation to each.

## Two gates

Nothing new of the game is built before both are passed. Tools, documents, concepts and trials in an empty project are not "the game".

1. **The brief is approved.** The user has read `docs/game-brief.md` and said yes to it.
2. **The look is approved.** The user has picked a direction and approved concepts made for it, and `DESIGN.md` records it.

A user who wants to skip a gate may; say once what it risks and record that it was skipped.

## Setup

| Step | Do | Read |
|---|---|---|
| 1. Survey | Run `python3 <this skill>/scripts/survey.py --balances`, add what only your own tool list shows (a connected MCP server or plugin), and show the user one short table: what is here, what is signed in, what is left. Ask whether an engine or service is missing from it, and look again with `--search <folder>` | [assets.md](references/assets.md), "Services" |
| 2. Interview | Ask in rounds, with a recommendation on every question, until you could describe an hour of play without guessing. Settle the spending rule and who makes pictures here too, since step 4 already needs both. Write the brief. **Gate 1** | [interview.md](references/interview.md); [assets.md](references/assets.md), "Spending" |
| 3. Engine | Match the brief to the installed engines first; suggest another only when none of them fits. The user picks. Look for a newer stable release, then research the version that will be used | [engines.md](references/engines.md) |
| 4. Look | Directions as concepts from the gameplay camera, one picked, then locked through Impeccable. **Gate 2** | [visual-direction.md](references/visual-direction.md) |
| 5. Techniques | Give every area of the technique list a verdict for this game, within a frame budget | [techniques.md](references/techniques.md) |
| 6. Assets | Agree the source order and which service makes models, sound, music and voices | [assets.md](references/assets.md) |
| 7. Toolset | Adopt or build the tools, skills and agents this game needs | [toolset.md](references/toolset.md) |
| 8. Plan | Milestones, each with a gate that can be measured | [milestones.md](references/milestones.md) |

Steps 3 to 6 inform each other: a look may rule out an engine, and a platform may rule out a look. When a later answer breaks an
earlier one, say so and ask again rather than bending the later one.

`project-setup` hands over here once it knows the project is a game, and goes on after step 8 with the repository, instruction file,
linting and CI. Started without it in a new project, do the steps here, then load `project-setup` for the rest.
The first files need a home: before step 2 writes the brief, make sure the folder is a Git repository, with Git LFS
for pictures, models and sound. The engine's ignore file joins in step 3.

**An existing game is adopted, not restarted.** Its work goes on. Read what it has, list which of the documents below are missing, and
write those from what is there, for the user to confirm. Its look is documented as it is (Impeccable's `document`). The gates hold for a
new direction and for new parts of the game, not for what already runs.

Keep it in proportion. A throwaway game (tic-tac-toe in a terminal, an evening's experiment) needs none of this: build it. A jam entry or
prototype gets a short brief, one round of concepts and only the techniques that carry its idea.

## Milestones and changes of mind

Come back at each milestone and run the check in [milestones.md](references/milestones.md). Every choice stays open: when the user
changes one (a service, the spending rule, the style, the scope), change it in its document at once, say what else it touches, and
carry on. A changed look updates Impeccable's documents first and goes through gate 2 again, for the part that changed
([visual-direction.md](references/visual-direction.md), section 6).

## Fundamentals

[fundamentals.md](references/fundamentals.md) says when movement, camera, hits, physics, drawing and memory are built soundly, with starting
numbers. Read its matching rows before such a mechanic is briefed or built. Run it as an audit when the core loop is first playable, at
each later milestone, and when a game is adopted. Asked only for the audit or for one
mechanic's brief, do only that: no survey, no interview, no gates. Writing the gameplay code is not this skill's work.

## What the project keeps

| File | Holds |
|---|---|
| `docs/game-brief.md` | The approved brief, with what the game is not |
| `PRODUCT.md`, `DESIGN.md` | Impeccable's files, kept true through Impeccable: who plays and why; the look as rules and numbers. They follow the user's latest word on style |
| `docs/concepts/` | The approved concepts, each with its prompt and source |
| `docs/tech.md` | Every technique area: in use, later, or not here, with the reason and measurements; the last audit of the fundamentals |
| `docs/assets.md` | Services and who leads, the spending rule, and a ledger of every imported or generated asset |
| `docs/plan.md` | Milestones and their gates |
| `docs/research.md` | Dated findings on the engine version and on reference games, with sources |

The project's own layout wins where it has one.

## Rules in every step

- **Ask with a recommendation.** Use the harness's selection UI, at most four questions a round, the recommended option first and
  marked, each option saying what it leads to. Never ask what the survey, the repository or an earlier answer already says.
- **Never favor a service or an engine for its own sake.** Show what each is good at, what is left on it and what its licence allows,
  then let the user choose.
- **Money and accounts are the user's.** Never buy, top up, subscribe or accept terms. Paid generation follows the spending rule the
  user chose. Keys are never printed, logged or committed.
- **Look before you claim.** A script that ran proves nothing about how something looks, moves or sounds. Capture it from the
  gameplay camera, view it at full size, and compare it with the approved concept.
- **Impeccable leads everything visual**: the look, every menu and screen, their audits and their documents.
- **No slop, in pictures or words.** Generated text, art and menus are drafts. A reviewer that did not make them reads or views them before
  they count as done, and Impeccable's audit is run at every checkpoint with 20 of 20 as the aim.
- **Prove a technique here before a plan rests on it.** Engine features can be experimental, unsupported on a platform, or broken in
  one build. Try the smallest scene that uses it on this machine first.
- **Run quietly.** Start engines, editors and games without sound and without taking the user's focus.
