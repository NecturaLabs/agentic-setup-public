# Milestones

## The plan

`docs/plan.md` has one table: milestone, what it delivers, its gate. A gate is something one can measure or see, never "works well".
This order suits most games. Cut it for a prototype.

| | Milestone | Delivers | A gate looks like |
|---|---|---|---|
| 0 | **Foundation** | Project, tools, checks, one empty scene in a packaged build | Build, test, capture and package each run from one command |
| 1 | **Finished corner** | One small place in final quality with one character and the interface | Beside its approved concept, the user says yes; the frame target holds |
| 2 | **Core loop** | What the player does most of the time, in plain shapes, with real controls, sound and feedback | The user plays it for ten minutes and wants to go on; input reaches the screen within the agreed time |
| 3 | **First playable** | Both together: the version the brief describes, start to end | Ten full runs on the weakest device without a fault and with no frame over the target; every tool gate green |
| 4 | **Content** | The rest of the levels, characters, modes and sounds | Every item passes the asset, look and performance checks |
| 5 | **Release** | Options, accessibility, languages, store page, saved games, crash reports | The store's rules and the brief are met on every platform |

Milestones 1 and 2 are independent and may swap or run side by side. Look and play each fail on their own, so each is proved on its
own before content is made. A network game proves two connected players in milestone 2, with delay and loss added.

## The check at every milestone

Run it when a gate is reached, when the user asks how the game stands, and when work resumes after a long pause. It is short: read,
measure, compare, report.

1. **Gate.** Does the evidence meet it? A gate that was missed is said plainly.
2. **Brief.** Does the game still match `docs/game-brief.md`? Name every drift, and ask whether the brief or the game is right.
3. **Look.** Capture the fixed cameras and compare them with `DESIGN.md` and the concepts. For the interface, run Impeccable's `audit` on
   every menu, screen and the HUD, in the running game: see "Clean audits" below. Run the audit of the slop page on every picture, model,
   sound and level that is new. For everything new or changed that is animated or held, run `python3 <this skill>/scripts/acceptance.py
   check docs/acceptance/*.json`: a record that is not accepted, or a move without one, keeps the gate open, whatever the tests say.
4. **Words.** Have the text reviewer read everything a player reads or hears that is new since the last check: interface, dialogue,
   items, quests, hints, store page. Fix it, and have the changed lines read again.
5. **Techniques.** Compare *In use* in `docs/tech.md` with the running game, not with the settings file. An engine can switch a feature
   off silently on a platform, a quality level or a material. Decide every *Later* that was due now.
6. **Fundamentals.** From milestone 2 on, run the audit in the two fundamentals pages for what is new or changed, all of it the first time.
   After an engine upgrade, check every row marked *the engine does it* again. Where characters decide for themselves, run the audit of the
   page for AI behavior as well, and where characters or creatures move, that of the page for animation.
7. **Budget.** Measure the fixed route on the weakest target. Write the numbers beside the last ones.
8. **Services and spending.** Run the survey with balances again. Show what was spent, on what, and what was thrown away. Ask whether the
   services, their order and the spending rule still suit the user.
9. **Engine.** Look for a newer stable version and for changes to features the game uses. Upgrade only between milestones, on a branch,
   with captures and measurements before and after. Recommend staying when nothing needed is gained.
10. **Tools and agents.** Fix those that gave wrong or empty results, add those the next milestone needs, remove the unused.
11. **Licences.** Every asset in the build has its row in `docs/assets.md`, with a licence that allows this use.

## Clean audits

Impeccable's audit gives up to 20 points, four in each of five areas. **Aim for 20 of 20**, and treat anything less as open work: every lost
point is a deviation from the look or a piece of slop that players will see.

- Run it when the first real menu exists, at every milestone, before a store page or trailer is made, and before a release. In between,
  run it on a screen as soon as it is finished.
- Fix what it finds at the cause (a shared style, token or component), then run it again. Go on until it is clean or until only points
  are left that the brief or the engine rules out.
- Name each point that stays open with its reason, and let the user decide. Never tune the score: no ignored rule, hidden element or
  narrowed scope to win a point.
- Some of its checks are for web pages. For an interface drawn by the engine, judge the same five areas from captures and from the
  interface's code, and say which checks did not apply.

## The report

Report in one page: gate passed or not, the technical and the visual result apart, every open fault, the audit score beside the last one,
the numbers, the drifts, and the few decisions only the user can make, each with your recommendation. Then change the documents to what was
decided.
