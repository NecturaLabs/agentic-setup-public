---
name: game-development
description: Plans, sets up and audits games. Surveys engines, Blender and asset services, interviews for a brief, locks the art style, chooses engine (Unreal, Unity, Godot, Three.js), rendering and audio, plans assets, milestones and tools. Briefs and audits mechanics (movement, camera, hits, physics, multiplayer, enemy AI, animation) and AI slop in art, levels, sound and dialogue. Use when the user wants to make or plan a video game, prototype, game jam entry, 3D world or design document (GDD), asks which engine, art style or assets fit, wants a game restyled, reaches a game milestone, wants a game mechanic or animation checked, signed off or reported done in a status or changelog line, or says a game's enemies or NPCs feel dumb, animation is stiff, feet slide, controls feel laggy, FPS drops or stutters, or art or dialogue looks AI-made. Not for gameplay code, a crash or wrong result (debugging; feel and frame rate stay here), engine editor control (its plugin), fetching one asset, or a game website (a frontend skill).
license: Apache-2.0. See the repository LICENSE
compatibility: The two scripts need Python 3.11 or later. Everything else works in any harness that can run commands and ask the user questions.
metadata:
  version: "0.4.1"
---

# Game development

## Pick the mode

| The request | Do |
|---|---|
| A new game | **Setup**, steps 0 to 8 |
| An existing game, first time here | **Adopt it**, under Setup, then **Audits** for every topic the game has |
| A milestone, or "how does the game stand?" | The check in [milestones.md](references/milestones.md) |
| Does this pose, grip, clip or model look right? Is it "done", "fixed" or "good now"? A sign-off, status or changelog line for it | Read [visual-acceptance.md](references/visual-acceptance.md) before you answer, however small the request, and answer as its "How to report" says |
| One mechanic, enemy, animation or effect to brief or check, or only an audit, also in a game that is new here | **Audits and briefs** only |
| "Darker", "less realistic", "I don't like the menus" | [visual-direction.md](references/visual-direction.md), section 6 |
| A jam entry or prototype | **The short way**, under Setup |

[Impeccable](https://github.com/pbakaus/impeccable) leads everything visual, and `PRODUCT.md` and `DESIGN.md` change only
through it: [visual-direction.md](references/visual-direction.md), "Who leads", also for when it is not installed.

## Setup

**Two gates.** Nothing of the game itself is built before both are passed. The user may skip one: say once what it risks and record it.

- **Asked out of order** ("which engine?" before there is a brief): recommend one as provisional, name the answers that would change it, and
  start with steps 0 to 2 all the same.
- **A step that cannot run here** (the survey without a shell) stays open and is never dropped in silence: every answer names it, what it needs
  and what goes on meanwhile.

| Step | Do | Done when (repair until it is) | Read |
|---|---|---|---|
| 0. Home | Run its commands below in the project's folder | `git lfs track` lists the media types | – |
| 1. Survey | Run the survey, add what only your own tool list shows (a connected MCP server or plugin), show one table: engine or service, installed, signed in, what is left | The user confirmed that no engine or service is missing | [assets.md](references/assets.md), "Services" |
| 2. Interview | Rounds of questions, the spending rule and who makes pictures included. Write the brief | You can tell an hour of play without guessing. **Gate 1:** the user read `docs/game-brief.md` itself and said yes | [interview.md](references/interview.md); [assets.md](references/assets.md), "Spending" |
| 3. Engine | Match the brief to the installed engines, research the version that will be used (`docs/research.md`). Add its `.gitignore` before the first commit | The user picked, and an empty project was created, built, captured and packaged for the hardest platform here | [engines.md](references/engines.md); the commands for Godot, Unity, Unreal and Three.js are under "Before the engine is final" |
| 4. Look | Show the directions Impeccable deals, or two or three readings of a settled look, as concepts of one moment from the gameplay camera. Prove the pick in more scenes | **Gate 2:** the user picked a direction, approved the concepts made for it, and `DESIGN.md` holds its rules, each as checkable as "shadows are blue-violet, never darker than 12 percent" | [visual-direction.md](references/visual-direction.md) |
| 5. Techniques | Give every area of the technique list a verdict within the frame budget: *in use*, *later* or *not here*, with the reason | Every area is in `docs/tech.md`, the new and expensive ones with their cost measured here: "shadow, in use: 4 cascades to 60 m, 1.1 of 16.7 ms" | [techniques.md](references/techniques.md); [engines.md](references/engines.md), "Measuring a frame" |
| 6. Assets | Agree the order of sources and the service for models, sound, music and voices | `docs/assets.md` names the leads and their licences: "sound effects: ElevenLabs, paid plan, may ship" | [assets.md](references/assets.md) |
| 7. Plan | Write the milestones | Every gate in `docs/plan.md` can be measured or seen: "the user plays the core loop for ten minutes and wants to go on" | [milestones.md](references/milestones.md) |
| 8. Toolset | Adopt or build the tools, skills and agents of the first two milestones | Each tool answered a harmless call: "listed the open scene's objects" | [toolset.md](references/toolset.md) |

```sh
# step 0
git init && git lfs install --local && git lfs track "*.png" "*.jpg" "*.tga" "*.exr" "*.psd" "*.glb" "*.fbx" "*.blend" "*.wav" "*.ogg" "*.mp3" "*.mp4"
# step 1; the second line looks in a folder it missed
python3 <this skill>/scripts/survey.py --balances
python3 <this skill>/scripts/survey.py --search <folder> --json
# step 3; <project>: the engine project's own folder; <name>: Godot, Unity or UnrealEngine (for Three.js, Vite writes the file)
curl -fsSL https://raw.githubusercontent.com/github/gitignore/main/<name>.gitignore >> <project>/.gitignore
git lfs track "*.uasset" "*.umap"      # Unreal only
```

**Adopt it.** Do step 1. List which of `PRODUCT.md`, `DESIGN.md` and `docs/` `game-brief.md`, `research.md`, `tech.md`, `assets.md` and `plan.md` are missing, and write only those from what is there, the look
as it is (Impeccable's `document`), not redesigned. The user's yes to them passes both gates for what exists; each new part or direction has
to pass its own.

**The short way.** Steps 0 to 3 with a one-page brief, step 4 with one round of concepts, step 5 only for the techniques that carry the
idea, the rest marked *later*. Steps 6 to 8 cover only what the prototype itself uses. Only a throwaway skips it all.

When a choice changes, even in a finished step, update its document at once and name what else it touches. If it breaks an earlier choice (a
look the engine cannot draw), put that one to the user again.

After step 8 load `project-setup` for the instruction file, linting and CI, unless it handed over to this skill.

## Audits and briefs

Read the topic's page first:

| Topic | Page |
|---|---|
| Movement, camera, hits, physics, drawing and effects, frame rate and stutter, memory | [fundamentals.md](references/fundamentals.md) |
| Online play, rigid bodies, triggers, large worlds, tilemaps, the picture | [fundamentals-more.md](references/fundamentals-more.md) |
| Enemies, companions, bosses, crowds | [ai-behavior.md](references/ai-behavior.md), then the engine's section of [ai-engines.md](references/ai-engines.md) |
| Moving characters, creatures and faces | [animation.md](references/animation.md), [visual-acceptance.md](references/visual-acceptance.md) and the "Animation" rows of [fundamentals-more.md](references/fundamentals-more.md); in Unreal also [animation-unreal.md](references/animation-unreal.md) |
| Art, models, levels, interface or sound that is generated or looks it | [slop.md](references/slop.md) |
| Story, dialogue, item texts, hints, store page | [slop-text.md](references/slop-text.md) |

**To brief**, turn the matching rows into numbers with units, edge cases, what must not happen, and the clip or test that proves it.

> Dash: 4.5 m in 0.18 s, then 0.6 s cooldown. Pressed up to 0.1 s early, it still fires. Never through a wall: swept capsule. Proof: the
> same recorded input at 30 and 144 frames a second ends within 2 percent.

**To audit:**

1. Choose the rows: mark each *to check*, *the engine does it* or *not here*, with the reason.
2. Collect evidence: file and line or setting, then a clip or number from play. Use the project's own capture and measure
   commands ([toolset.md](references/toolset.md)); without them, those in [engines.md](references/engines.md), "A clip from play" and
   "Measuring a frame". Look at a clip as one sheet, here three seconds as 30 pictures:

   ```sh
   ffmpeg -i <clip> -vf "fps=10,scale=480:-1,tile=6x5" -frames:v 1 sheet.png
   ```

   That shows one frame in six: to accept a motion, view every frame.

3. **Look.** Open a fault for everything visible that nobody has explained. Bodies, hands and held items have a
   record, made as [visual-acceptance.md](references/visual-acceptance.md), "The record, step by step", says. This names what it lacks:

   ```sh
   python3 <this skill>/scripts/acceptance.py check docs/acceptance/<subject>.json
   ```

4. Report worst first: row, place, evidence, what the player notices, the fix, and which rows were not proved. Write the result of every row
   with the date into `docs/tech.md`, under the topic.
5. Fix only what was asked for or belongs to the milestone, at its cause. Repeat the run that showed the fault until it passes or the user
   accepts it, and update that row.

> `tunnelling`: fails. `Bullet.cs:41` moves 2.4 m a step without a sweep; `captures/wall.mp4` shows 7 of 50 shots pass a 0.2 m wall. Fix:
> sweep the path.

## Rules in every step

- **The project's own layout wins** over the paths named here.
- **Ask with a recommendation**, in the harness's selection UI, at most four questions a round, the recommended option first and marked,
  each saying what it leads to.
- **Never buy, subscribe, accept terms** or generate outside the spending rule.
- **Nothing is done before it was checked in the running game**: what is seen, captured from the gameplay camera and viewed at full size
  beside its concept; what is heard, recorded in play and checked as in [slop.md](references/slop.md), "Sound". What was generated also
  needs a reviewer that did not make it, with the slop pages. Passing checks never accept a look: that is done only
  as [visual-acceptance.md](references/visual-acceptance.md) says.
- **Run quietly**: engines, editors and games start without sound and without taking the user's focus.
