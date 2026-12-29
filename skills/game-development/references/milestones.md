# Milestones

## The plan

`docs/plan.md` has one table: milestone, what it delivers, its gate. A gate is something one can measure or see, never "works well".
This order suits most games. Cut it for a prototype.

| | Milestone | Delivers | A gate looks like |
|---|---|---|---|
| 0 | **Foundation** | Project, tools, checks, one empty scene in a packaged build | Build, test, capture and package each run from one command |
| 1 | **Finished corner** | One small place in final quality with one character and the interface | Beside its approved concept, the user says yes; the frame target holds |
| 2 | **Core loop** | What the player does most of the time, in plain shapes, with real controls, sound and feedback | The user plays it for ten minutes and wants to go on; input reaches the screen within the agreed time |
| 3 | **First playable** | Both together: the version the brief describes, start to end | Ten runs without a fault; every tool gate green on the weakest device |
| 4 | **Content** | The rest of the levels, characters, modes and sounds | Every item passes the asset, look and performance checks |
| 5 | **Release** | Options, accessibility, languages, store page, saved games, crash reports | The store's rules and the brief are met on every platform |

Milestones 1 and 2 are independent and may swap or run side by side. Look and play each fail on their own, so each is proved on its
own before content is made. A network game proves two connected players in milestone 2, with delay and loss added.

## The check at every milestone

Run it when a gate is reached, when the user asks how the game stands, and when work resumes after a long pause. It is short: read,
measure, compare, report.

1. **Gate.** Does the evidence meet it? A gate that was missed is said plainly.
2. **Brief.** Does the game still match `docs/game-brief.md`? Name every drift, and ask whether the brief or the game is right.
3. **Look.** Capture the fixed cameras and compare them with `DESIGN.md` and the concepts.
4. **Techniques.** Compare *In use* in `docs/tech.md` with the running game, not with the settings file. An engine can switch a feature
   off silently on a platform, a quality level or a material. Decide every *Later* that was due now.
5. **Budget.** Measure the fixed route on the weakest target. Write the numbers beside the last ones.
6. **Services and spending.** Run the survey with balances again. Show what was spent, on what, and what was thrown away. Ask whether the
   services, their order and the spending rule still suit the user.
7. **Engine.** Look for a newer stable version and for changes to features the game uses. Upgrade only between milestones, on a branch,
   with captures and measurements before and after. Recommend staying when nothing needed is gained.
8. **Tools and agents.** Fix those that gave wrong or empty results, add those the next milestone needs, remove the unused.
9. **Licences.** Every asset in the build has its row in `docs/assets.md`, with a licence that allows this use.

Report in one page: gate passed or not, the numbers, the drifts, and the few decisions only the user can make, each with your
recommendation. Then change the documents to what was decided.
