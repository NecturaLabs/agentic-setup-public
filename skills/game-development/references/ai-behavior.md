# AI behavior: enemies, companions, crowds and bosses

How characters that nobody plays should think, sense, move and fight, in any engine, in 2D and 3D. Read the matching sections before such a
character is designed, briefed or built, and use the audit on what exists. What each engine offers for it is on the engine page for AI.

Everything needed is on this page; the links at the end are the best live pages for more depth. Researched on 2026-12-30. A number with a
game's name was published by its makers or measured on its hardware, often a PlayStation 3 or 4. A number without one is a starting point to
tune in play.

## Contents

- Ten rules
- Choosing the structure
- Building it: decisions, memory, commitment
- Senses, memory and reaction time
- Movement, avoidance and position
- Fights: who attacks, hits and misses, telegraphs, voice
- Groups, pacing, difficulty, companions, bosses, animals and bots
- Performance
- Online games
- Seeing and testing it
- Learned behavior and language models
- Fairness and options
- The audit
- Common faults
- Live pages worth reading

## Ten rules

1. The player judges only what can be seen. Cleverness that no pose, voice or movement shows does not exist for them.
2. Take the simplest decision structure the design needs, and keep it apart from movement and animation.
3. Every choice needs commitment: a margin, a minimum time or a lock. Without it characters dither.
4. Characters act on what they perceived, stored with a time, not on the player's true position. A cheat is deliberate, named and small.
5. Reactions take 0.2 to 0.4 s or more, differ per character and never happen in one frame for a whole group.
6. One manager limits how many attack at once and with which attacks.
7. Threat is shown before damage, and misses can be seen.
8. Path, sight and position requests go through a queue with a budget and are answered in a later frame.
9. Detail falls with importance to the player, not only with distance.
10. Every decision keeps its reason as text, and the running game can show it.

## Choosing the structure

Write down what the player should notice, list the behaviors, then choose. No source shows one structure as best overall.

| Structure | Fits | Fails when |
|---|---|---|
| State machine | Up to about 10 states, one mode at a time, bosses with phases | It grows to 10 to 30 states: each must know all its exits |
| Nested states, with a stack or a memory of the last one | Interrupt and resume. DOOM (2016), Left 4 Dead | Everything still connects to everything |
| Behavior tree | Many behaviors in a mostly fixed order of priority, several authors. Halo 2 ran about 50 | A behavior needs memory (flees, walks back, flees); priorities change with the situation; the whole tree runs each frame for many characters |
| State tree | The choice of a tree with explicit transitions and states that last | A team mixes both styles without rules, and nobody knows where a transition lives |
| Scoring (utility) | Many options without one right answer; choice of target, ability and position in almost any game | An exact action is wanted at an exact moment. Halo 2's author: feasible to tune with 2 or 3 options, almost impossible with 20 |
| Planner searching over actions (GOAP) | Many characters share goals but differ in actions. F.E.A.R. | Plans turn out one or two steps long, or designers want authored sequences |
| Planner over authored tasks (HTN) | Planning in shapes a designer wrote. Guerrilla's Killzone and Horizon games | The world changes faster than plans finish |
| Daily script | Townspeople and crowds. Project Highrise dropped a working planner for scripts and ran 1,000 characters at 60 frames a second | The world is hostile or changes fast |
| Director over spawns, pacing and hints | Replay and horror. Left 4 Dead, Alien: Isolation | It is used to repair bad single behavior, or is seen spawning |
| One brain for a group | Acting together is the normal case. Ghost of Yotei's makers describe a group-first design | Enemies are mostly alone |

- Mixtures are normal: a tree or state machine picks the mode, scoring picks target and position, a planner is only for sequences.
- Where the order is fixed, ask "does this apply?" from the top of a list instead of tuning scores. Where B sometimes beats A, put a
  conditional entry for B above A.
- Start a behavior tree with action, condition, sequence, selector and parallel, and nothing of your own invention.
- A structure nobody can debug costs more than some duplication.

**Wrong when** a new behavior means edits in many states, or nobody can say why a character chose something. **Prove it:** add a throwaway
behavior and count the places touched; freeze any character and read its behavior, the reason and what was rejected.

## Building it: decisions, memory, commitment

- **Sense, think and act are separate, each at its own rate.** Senses write facts. The decision reads facts and writes an intent: go there,
  face that, use this. Movement and animation carry it out every frame. Senses and decisions run 5 to 10 times a second near the player, and
  at once on an event.
- **A decision never plays an animation or sets a position.** Letting the character press the same virtual buttons as a player is a strong
  form of this: it inherits every movement the player has.
- **Facts live in one shared memory** with name, type, owner and lifetime, not inside behaviors. Values that can be derived are calculated
  on request, so they are never stale.
- **Rare things are events, continuous things are polled.** An event goes through the priorities and never jumps over them. Several in one
  frame: only the highest counts.
- **Every action ends in one of four ways:** done, failed with a reason, interrupted, still running. When interrupted it gives back all it
  holds: the right to attack, the cover, the path request, the animation lock.
- **Commitment**, one or more of: a new option must win by about 10 percent; two thresholds (flee below 25 percent health, stop above 40); a
  minimum of 0.5 to 2 s in a fight; a lock until an attack has ended; a constant bias of about 5 percent to one side against left-right
  dithering. If it still oscillates, change the inputs, since a bonus only moves the place where it happens.
- **What breaks a commitment is listed too:** death, stagger, a target that is gone, a path that failed.
- **Tuning is data** that reloads while the game runs, as a base with variants per enemy type.
- **The world offers its uses.** A chair, door, ladder or cover spot stores where to stand, which clip to play and how many may use it. It
  is reserved when chosen, not on arrival, and freed on abort and death.

**Prove it:** in a five-minute fight nobody goes A, B, A within 1 s without an event between. Kill or stagger a character in every phase of
every action: all rights and reservations are back.

## Senses, memory and reaction time

- **Sight is not one cone.** One cone is too narrow close up and too wide far off. Use a wide short zone, a main zone and a far narrow one,
  or let the angle shrink with distance.
- **Seeing fills a meter**, faster with nearness, light, speed and visible body, and drains again. In The Last of Us a typical enemy needed
  1 to 2 s, far less in a fight. No dice per tick: a small chance rolled often always comes up.
- **Test few body points.** The Last of Us began with a weighted set, which players could not predict, and ended with one: the chest while
  sneaking, the top of the head in a fight. Check distance, then angle, then the ray.
- **Hearing:** each sound has a radius and a priority, and its way is measured through rooms and doorways, not through walls. Loud threats
  act at once, faint ones only after several. Splinter Cell: Blacklist halved hearing for guards out of view and far away, and complaints of
  unfairness stopped.
- **Memory of a target:** place, speed, time, source (saw, heard, was told) and certainty. After losing sight, a character may know the true
  place for 2 to 3 more seconds: it reads as intuition.
- **Search has a shape:** to the last known place, then outward over places nobody can see, then an end and a return. Each step has a time
  limit. The Last of Us cut this loop from nearly 2 minutes to about 30 s by sending one enemy to check when the player had moved more than
  5 m.
- **Few alert levels** (unaware, suspicious, searching, fighting), each change with its own pose and line. A group learns by a message with
  a delay, so the player may still silence the one who saw.
- **Reaction time:** about 0.2 s when aiming at a doorway and waiting, about 0.4 s when friend and foe must be told apart, more when
  unaware, far or turned away. These are laboratory means for people, so a floor for fairness and not a target.
- **Fair cheats** help the player unseen: brief intuition, a hint to a general area, an unseen ally who catches up. **Unfair ones** hurt the
  player: shooting at the true position through a wall, a group that knows at once.

**Prove it:** draw the zones, the meter and a ghost at the last known place. Measure the time to be seen at 1, 5, 10, 20 and 40 m, from the
front, side and back, in light and dark, and keep the table. Move the player unseen: the ghost stays.

## Movement, avoidance and position

| Space to search | Good for | Weak at |
|---|---|---|
| Grid | Tiles, 2D, worlds that change often | Large worlds |
| Points and links | Few fixed routes | Leaving the route |
| Navigation mesh | Most 3D ground games; in tiles where the world changes | Jumps, doors and ladders need links |
| Zones above any of these | Large worlds | Keeping both in step |
| Flow field | Many characters to few goals | Many different goals |
| Voxel octree | Flying and swimming | Blocky paths that need smoothing |

- **Make the search smaller before making it clever.** Project Highrise turned 15,000 tiles into about 100 nodes.
- Search memory is reserved ahead. A heuristic weighted 1.1 to 1.5 is much faster and rarely looks longer.
- A path is searched again for a cause: the goal moved far enough, the way is blocked. "No path" and "part of a path" always have an answer:
  hold where the target is in view, go elsewhere, or give up after a time.
- Follow a point further along the path, about a body length ahead at a walk and two or three at a run. Speed matches the clip; playing it
  up to 25 percent faster or slower stops flicker between walk and run.
- **Avoidance (RVO, ORCA) is proven only for two bodies and no walls.** With more they flicker, and at corners they stick. In this order:
  look less far ahead, charge for changing the side of passing, run several avoidance steps before anything moves. A doorway needs a queue,
  not avoidance. People who bump and recover look more human than people who never touch.
- **Choosing a place:** gather candidates, reject cheaply, score the rest from 0 to 1 and take the best. Score the way there too: enemies
  who run at the player to reach "the best" cover look stupid. Use fixed ranges for danger and distance, since rescaling to the best sample
  hides how bad all of them are.
- **Flanking** needs a stable shape: a costly area along the line of the fight sends them wide. Leave the rear open so both sides can
  retreat.
- **Stuck** is progress along the path below 0.25 m in 1 s. Then, step by step: a new path, a sidestep, another goal, a move to a valid
  point if unseen, and a failure reported upward. Count each with its place: a cluster is a fault of the level.
- **Links** (doors, ladders, jumps) have an entry, an exit, permitted users and a reservation. What happens when the user is shot half-way
  is decided and tested. Moving props are avoided while they move and cut out of the mesh once they rest.

**Prove it:** small scenes, run with the real animation: head-on, three-way, corner, doorway, goal against a wall, two groups crossing, a
moving prop, a link interrupted. All arrive without overlap; then watch the clip, since flicker passes tests of numbers.

## Fights: who attacks, hits and misses, telegraphs, voice

- **One manager gives out the right to attack** from a budget. The makers of Kingdoms of Amalur explain it with room for
  12, a soldier at 4 and a troll at 8; attacks have a second budget. Difficulty raises the budgets, not the costs.
- The right is locked during the attack and returned right after it, but **kept for a moment when the holder is staggered**; otherwise the
  next enemy strikes at once and hitting is punished (God of War).
- Choose attackers by what the player can see: on screen first, then angle and distance. An attack from off screen has a sound and a marker.
- The rest are visibly busy on an outer ring: they circle, take the free side, taunt, cover a door.
- **For ranged fire, control the time between hits, not the chance of a hit.** One shared timer for the group; a base such as 0.5 s, doubled
  for crouching, for cover, and for looking away, halved up close and for running at them. Anyone may shoot, but only the holder of the turn
  can hit.
- The first shot from an unseen enemy misses where it can be seen. Misses land in view: the ground at the player's side, the edge of the
  cover, things that break.
- **Every attack has a wind-up, an active part and a recovery** that read in silhouette and in sound. Wind-up 0.5 to 0.8 s for a light blow,
  0.8 to 1.2 s for a heavy one, 1 s or more when it cannot be blocked or comes from off screen.
- **Voice is the cheapest intelligence.** Two lines beat one ("What's your status?" "I'm hit!"). Explain standing still ("I've got nowhere
  to go!"). Try the specific line, then the general one, then a grunt, each with a cooldown per line, speaker and group. Never announce what
  play then contradicts.
- In one study of a turn-based game with 22 AI opponents, 83 percent of players did not recognize the one that acted at random. So spend on
  what shows.

**Prove it:** log for each fight the attackers at once, time between hits (lowest and median), hits by unseen enemies, attacks without a
cue, and rights still held at the end, which must be none. Testers can say why they were hit, 9 times in 10.

## Groups, pacing, difficulty, companions, bosses, animals and bots

- **Roles** have one holder each: shooter, flanker, investigator. One enemy with a clear shot always keeps shooting.
- **Confidence** drives the group: strength on both sides, recent losses. High presses and flanks, low falls back in halves while the other
  half covers (Days Gone uses five levels).
- **A pacing director** estimates each player's intensity from damage and kills near them, builds up to a peak, holds it 3 to 5 s, then lets
  go. Left 4 Dead sent its mobs every 90 to 180 s at normal difficulty, three quarters of them from behind. Spawns are out of sight, and
  near by travel distance. Horror needs release as much as threat.
- **Difficulty** changes attackers at once, time between hits, reaction time and variety first; health and damage last. The rules of
  behavior stay the same, so what was learned still holds. Adapt between fights rather than in them.
- **Rubber bands in races** leave a dead zone around the player, change the driver's skill before the engine's power, and rest at the start.
- **Companions** stay close, on the same side, out of the line of view and fire. They step aside for the player, help on a long cooldown,
  never win alone and never need constant rescue. Whether they may teleport unseen is a choice: The Last of Us refused it, Left 4 Dead used
  it.
- **Bosses** have few phases, each adding one idea, with a clear signal and a safe pause between. Attacks are dealt from a shuffled deck by
  distance and angle. Every combination leaves an opening. Test each phase with the player in a corner, on a ledge and out of reach.
- **Animals** need few states: rest, alert, flee, defend, return. Alarm starts with one and spreads with a delay. They remember the place of
  danger, and warn before they attack.
- **Bots in place of players** have simulated senses, limited turning speed, an aiming error that shrinks while tracking, equal rules, and a
  name that says bot.

## Performance

| Measured | Cost |
|---|---|
| Assassin's Creed Unity, one crowd member | About 25 µs beyond 40 m, 150 µs from 12 to 40 m, 0.5 to 5 ms within 12 m, where at most 40 are allowed |
| Hitman: Absolution, PlayStation 3 | 1,200 people simulated and 500 on screen for 5 ms on the main processor and about 20 ms spread over the co-processors |
| The Last of Us, PlayStation 3 | 20 to 40 path searches a frame in about 4 ms of co-processor time, up to 160 rays for cover |
| Path search on one map | Best code 200 µs, average 2,500, worst 20,000 |

Newer games have not published such figures; measure your own.

- Start with 2 ms on the main thread for all AI at 60 frames a second, 4 ms at 30, and judge the worst frames, not the mean.
- The usual order of cost: animation and movement, sight rays, paths, position queries, and only then decisions. Profile before rewriting a
  tree.
- Timers are offset per character, and the first turn after a mass spawn is random. The queue has a budget in milliseconds and serves the
  oldest first.
- Ask, carry on with something plausible, take the answer later. Requests are cancelled on death.
- **Levels of detail:** near all of it; middle without fine avoidance, deciding twice a second; far only the path, once a second; unseen a
  schedule. A character the player follows or aims at counts as near. Switch out of view, with a gap between the two distances (12 m in, 14
  m out).
- Reused bodies are wiped: target, memory, timers, rights, subscriptions.
- Crowds are calculated per group, share a flow field and keep their data small and flat. A cheap crowd member may borrow a full character
  when the player touches it (Hitman).

**Prove it:** one, two and four times the largest planned group in the worst place, on the weakest device, for five minutes: the 99th
percentile fits the budget.

## Online games

- The server decides senses, choices, damage and the right to attack. Send results and causes (state, target, attack with its start time,
  health, alert level), never the inner memory. A shared seed picks the same animation variant everywhere.
- A wind-up is sent early with its server time and is longer than the worst supported round trip plus 0.4 s: at 150 ms at least 0.55 s. For
  blows against players, believe the dodge the player saw in time.
- The attack budget is per player with a global cap, and the present target gets a bonus so that aggression does not flicker.
- In lockstep and rollback, AI is part of the simulation: fixed ticks, own seeded random numbers, stable order, and path answers applied at
  an agreed tick.
- For a change of host, list which facts must survive (how many live, health, phase) and which may restart (path, clip). Afterwards: rights
  cleared, senses run again, a short grace before anyone attacks.

## Seeing and testing it

- Draw for the chosen character: behavior and reason, target, memory ghosts, zones and meter, path, scores of places, rights held, detail
  level. Log what was rejected and why.
- Record enough each frame to scrub back from the moment of a fault, cheap enough to be always on.
- Commands force one ability, freeze, blind or deafen a character, hide the player, spawn, and show budgets.
- **Most faults need only two characters.** Tiny scenes with a condition and a time limit: armed against passive ends in 30 s; a seated
  guard still sees. Print the seed; where the engine is not deterministic, run 20 times and set a pass rate.
- Let bots play overnight on every map. Fail on a crash, a character stuck for 10 s, a fight without an end, rights not returned, or growing
  memory.
- **Break it on purpose:** a second event during the first reaction; the same one five times; the target teleports, circles at arm's length,
  stands on a roof; a shot during a reload, a ladder, a step into cover; the character placed outside the walkable area.

## Learned behavior and language models

State at the end of 2026: learned racing (Gran Turismo 7) and learned walking (ARC Raiders, where attacks and choices stay authored) have
shipped. A language model as an interface above ordinary AI has shipped in limited form (PUBG Ally's two-week test, chat with some
characters in Where Winds Meet). A language model as the fighting brain has not: choices took 1 to 2 s each.

- **Two layers.** Ordinary AI owns safety, movement and fighting. The model reads a summary and picks from a short typed list of commands
  that the fast layer checks and may refuse.
- **The model never owns state.** Items, quests, prices and doors change only through conditions in code. Players of Where Winds Meet talked
  characters into handing over rewards. What a player types is hostile input.
- **The game is complete without it.** A gesture covers the wait, a hard limit of about 2.5 s falls back to an authored line, and the
  service may be down.
- Decide first whether to speak at all. Filter both directions, limit the topics, offer reporting and muting, and test every language you
  ship.
- A cloud model costs per exchange for the life of the game: set a cap per player. A local one costs video memory and frame time. Pin the
  version.
- Voices need written consent for this use.
- **Leave it out** of tutorials, facts a quest depends on, ranked play, games for children, and anything that must come out the same twice.
- **Learned movement or opponents** need a fast simulator, a clear reward, people who can read failures, and a scripted fallback.

**Rules to look up again before release** (read in December 2026, no legal advice): Steam's content survey asks about generated content that
players see, and for content made while the game runs also for the guardrails; generated adult content while running is refused. Google Play
holds the developer responsible for what is generated. Apple's guideline 4.7 asks chatbots for filters, reporting and age limits. Roblox
restricts long or remembered AI conversations to verified adults. The EU's AI Act wants people told that they talk to an AI; a single-player
game is excused only where that is obvious to everyone. California's rules on companion chatbots spare a game character only if it is
limited to the game and cannot be led to mental health, self-harm, sexual content or other subjects. Trees, planners and path search are not
generated content in this sense.

## Fairness and options

- Separate settings, not one slider: number of attackers, reaction, senses, accuracy, game speed, help from companions. They can be changed
  during play and say what they do.
- Every threat is seen **and** heard, with vibration or captions where possible.
- Say in the options that the game adapts, and offer a fixed mode. Hidden help is accepted craft, but nothing hidden touches ranking, money
  or matchmaking.
- Nothing adapts toward spending or longer sessions, and no character uses friendship to sell or to keep a player from leaving.

## The audit

`SKILL.md` has the steps, under "To audit". Run it together with the audit of the fundamentals page; the results go under *AI behavior*.

| Check | Evidence | Passes when |
|---|---|---|
| Structure fits | The list of behaviors, one sentence of reason | A new behavior needs no edit in unrelated ones |
| Decision apart from movement and clips | Search the decision code for both | None, or listed exceptions |
| Acts on memory | Search for direct reads of the player's position; move the player unseen | The aim stays at the last known place; every cheat is written down |
| Commitment | Log of a five-minute fight | No A, B, A within 1 s unless an event lies between |
| Interrupts | Kill, stagger and remove in every phase | Nothing left held |
| Sight and hearing | Table of times; a sound behind a wall | No hard edge, quick at arm's length, travel distance used |
| Reaction | Log or slow clip | At least 0.2 s, different within a group |
| Alert changes | The clip without sound, then the sound alone | A viewer names the state both ways |
| Limit on attackers | Count per frame at every difficulty | Never above it |
| Telegraphs | Log of wind-ups | Every first attack has a cue of at least 0.5 s, one from off screen at least 1 s with a sound and a marker; later hits of a string may be quicker |
| Search and target out of reach | Hide for two minutes; stand on a roof | The search ends; nobody freezes or stares at a wall |
| Stuck and links | Overnight run; shoot a character on a ladder | Under one per character and hour; always ends in the walkable area |
| Worst frame | Percentiles at twice the planned maximum | The 99th fits the budget on the weakest device |
| Detail and pooling | Walk toward and away from a crowd; reuse an enemy 100 times | No visible switch; it starts calm and empty |
| Companion | Doorways, sneaking, long fights | Never in the way for over 1 s, never gives the player away |
| Reasons | Choose any character | Behavior, reason, target and rejected options are shown |
| Online | 150 ms, 2 percent loss, the host leaves | No early hits, no dead who return, one target for all |
| Options | The menu, in play | Attack rate, reaction, senses and speed can be changed |
| Language model | Service off; 200 hostile prompts for each character | The game completes; nothing changed outside the permitted commands |

## Common faults

| Symptom | Cause | Fix |
|---|---|---|
| Flips between two actions | Near-equal scores, one threshold | Margin, minimum time, two thresholds, other inputs |
| The squad turns in one frame | A shared event without delay | Random delay of 0.2 to 0.4 s, two or more reactions |
| Seen at 10.0 m, never at 10.1 m | Sight as yes or no | A meter |
| Blind to a player beside it | The cone is too narrow close up | A short, wide zone |
| Aims at the wall the player is behind | True position used, or nothing to do without sight | Last known place; watch doors and windows |
| Health gone in a second | Each enemy rolls its own hits | One shared timer |
| Enemies stand and wait | A limit on attackers without a job for the rest | Outer ring, flanks, taunts |
| Nobody attacks after a while | The right was never returned on death or stagger | One exit for every end; check for none after a fight |
| Runs past the player into cover | The way there was not scored | Reject ways that lead at the player |
| Flees, returns, flees | No memory of the danger | Remember the place for a time |
| Stuck at corners and doors | Passing side in avoidance | Shorter look-ahead, a charge for changing sides, a queue |
| Sliding feet, walk-run flicker | Two systems move the body, fixed speeds | One owner of movement; scale the clip |
| Frame spikes at a steady beat | Timers in step | Offsets and a queue |
| A reused enemy spawns angry | Old state kept | One reset, with a test |
| Works in the test, fails in play | Tested without real clips, props and glass | Test scenes with the shipped assets |
| Called stupid although it is good | Nothing of it is shown | Lines, poses, looks, pauses |

## Live pages worth reading

| For | Page |
|---|---|
| Structures compared | [Game AI Pro, Behavior Selection Algorithms](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter04_Behavior_Selection_Algorithms.pdf) |
| Priorities, interruptions and why scores are hard to tune | [Bungie, Handling Complexity in the Halo 2 AI](https://www.gamedeveloper.com/programming/gdc-2005-proceeding-handling-complexity-in-the-i-halo-2-i-ai) |
| What not to build into a behavior tree | [Game AI Pro 3, Overcoming Pitfalls in Behavior Tree Design](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter09_Overcoming_Pitfalls_in_Behavior_Tree_Design.pdf) |
| When a planner pays, and debugging one | [Monolith, Three States and a Plan](https://www.gamedevs.org/uploads/three-states-plan-ai-of-fear.pdf) and [Guerrilla, HTN Planning in Decima](https://www.guerrilla-games.com/read/htn-planning-in-decima) |
| Senses, positions and roles in one shipped game | [Naughty Dog, Human Enemy AI in The Last of Us](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter34_Human_Enemy_AI_in_The_Last_of_Us.pdf) |
| Fair senses, sound through rooms, tiers of voice lines | [Ubisoft, Perception in Splinter Cell: Blacklist](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter28_Modeling_Perception_and_Awareness_in_Tom_Clancy%27s_Splinter_Cell_Blacklist.pdf) |
| Where the reaction times come from | [Game AI Pro 2, Agent Reaction Time](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter05_Agent_Reaction_Time_How_Fast_Should_An_AI_React.pdf) |
| Avoidance and its faults | [Game AI Pro 3, RVO and ORCA: How They Really Work](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter19_RVO_and_ORCA_How_They_Really_Work.pdf) |
| Choosing places without dithering | [Game AI Pro, Taming Spatial Queries](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter05_Taming_Spatial_Queries_Tips_for_Natural_Position_Selection.pdf) |
| Who may attack | [Beyond the Kung-Fu Circle](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter28_Beyond_the_Kung-Fu_Circle_A_Flexible_System_for_Managing_NPC_Attacks.pdf) and [Santa Monica Studio, Evolving God of War's Combat](https://media.gdcvault.com/gdc2019/presentations/Sheth_Mihir_EvolvingCombat.pdf) |
| Time between hits, misses that can be seen | [Game AI Pro 3, Combat AI Accuracy](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter33_Using_Your_Combat_AI_Accuracy_to_Balance_Difficulty.pdf) |
| What players notice, and what they do not | [Game AI Pro 3, Player Perception of AI Opponents](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter04_Player_Perception_of_AI_Opponents.pdf) |
| Voice | [Combat Dialogue in F.E.A.R.](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter02_Combat_Dialogue_in_FEAR_The_Illusion_of_Communication.pdf) |
| Squads | [Squad Coordination in Days Gone](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter12_Squad_Coordination_in_Days_Gone.pdf) |
| Companions | [Ellie: Buddy AI in The Last of Us](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter35_Ellie_Buddy_AI_in_The_Last_of_Us.pdf) |
| A pacing director | [Valve, The AI Systems of Left 4 Dead](https://steamcdn-a.akamaihd.net/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) and [Revisiting the AI of Alien: Isolation](https://www.gamedeveloper.com/design/revisiting-the-ai-of-alien-isolation) |
| Crowds with costs | [Ubisoft, Massive Crowd on Assassin's Creed Unity](https://archive.org/details/GDC2015Cournoyer) and [IO Interactive, Crowds in Hitman: Absolution](https://media.gdcvault.com/gdceurope2012/Presentations/Programming/Kasper_Fauerby_Programming_CrowdsInHitman.pdf) |
| Many characters by doing less | [1000 NPCs at 60 FPS](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter34_1000_NPCs_at_60_FPS.pdf) |
| AI in a networked shooter | [A Reactive AI Architecture for Networked First-Person Shooter Games](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter10_A_Reactive_AI_Architecture_for_Networked_First-Person_Shooter_Games.pdf) |
| Tests and breaking it on purpose | [Automated AI Testing](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter01_Automated_AI_Testing_Simple_tests_will_save_you_time.pdf) and [How to Build Robust AI](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter07_How_to_Build_Robust_AI_for_Your_Game.pdf) |
| A language model above ordinary AI | [KRAFTON and NVIDIA, How PUBG Ally Was Built](https://developer.nvidia.com/blog/how-krafton-built-pubg-ally-a-co-playable-character-powered-by-nvidia-ace/) |
| Where learning stops and authoring begins | [80 Level, Machine Learning in ARC Raiders](https://80.lv/articles/inside-the-magic-of-machine-learning-that-powers-enemy-ai-in-arc-raiders) |
| Steam's questions on generated content | [Steamworks, Content Survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) |
| Difficulty options | [Xbox Accessibility Guideline 108](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-108-difficulty-options) and [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/full-list/) |
