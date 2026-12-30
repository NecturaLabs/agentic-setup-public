# AI behavior in each engine

What each engine offers for characters that nobody plays, what is ready, and which defaults surprise. How such characters should behave is
on the page for AI behavior; read that first, then only your engine's section here.

Checked on 2026-12-30 against Unreal 5.9's source, Unity 6.6 and 6.7 LTS documentation, the class references of Godot 4.7 and 4.8, and the
package registries for the web. Everything needed is here; the links add depth. Defaults, versions and labels move, so check them in the
installed version, and the project's own settings before relying on a default. *Community* marks what no maker confirmed.

## Contents

- Unreal
- Unity
- Godot
- Web: Three.js, Babylon.js, PlayCanvas, Phaser
- GameMaker, Defold and Bevy

## Unreal

### Which system

| Need | Use | State in 5.9 | Check |
|---|---|---|---|
| Decisions of one character | **StateTree** through `UStateTreeAIComponent` on the AIController | Not marked experimental. Epic puts new work here | Tasks tick every frame unless told otherwise |
| Decisions in a project that has them | **Behavior Tree** with Blackboard | Shipping, not deprecated, whatever posts say. Epic has published no recommendation between the two | Do not migrate for speed alone; a tree can run a StateTree |
| Sight, hearing, damage | **AI Perception** | Shipping. `UPawnSensingComponent` is deprecated since 5.5 | Affiliation, trace budget, maximum age |
| Choosing a place | **EQS** | Shipping | Its time budget is 10 ms a frame |
| Benches, levers, stations | **Smart Objects** | Not marked, off by default; the gameplay plugins above it are experimental | Claim, move, use, release on every way out |
| Paths | **Recast navigation mesh** | Shipping | Generation at run time is off (`Static`) |
| Avoidance for a few dozen | **Detour Crowd** or **RVO**, never both | Shipping | Crowd: 50 agents at most by default |
| Hundreds of extras | **Mass** with ZoneGraph | Experimental | Not for bosses, companions or a few dozen fighters |
| Attacks, cooldowns, effects | **Gameplay Ability System** | Off by default | Replication mode `Minimal` for characters without a player |
| Movement | **CharacterMovement** | Shipping | *NavMesh Walking* for cheap characters. Mover is experimental and, in Epic's words, little work went into scaling |
| Learned behavior | **Learning Agents** | Experimental | Test bots, driving, physics |
| Planner | None | `HTNPlanner` (beta, off) has a planning core, but the component that should run it is empty | Use StateTree with utility selection |

### StateTree

- It starts in BeginPlay. Without a pawn at that moment it fails and stays off: untick the automatic start and set `bStartAILogicOnPossess`,
  which is off by default.
- `AutoPossessAI` is *Placed in World*. A character spawned during play gets no controller and stands still until this says *Placed in World
  or Spawned*.
- A parent is rejected when none of its children can be entered: give it a last child without conditions.
- All tasks of the active states run together, and the **first** to finish completes the state. Set completion to *All*, or exclude helper
  tasks.
- Transitions are tried from the leaf to the root. Shared ones ("died", "player seen") belong on the parent.
- Choosing an active state again runs Exit and Enter again; turn `bShouldStateChangeOnReselect` off for tasks that hold something.
- **Sleep is the main saving.** A tree without ticking tasks, *On Tick* transitions or waiting events stops ticking by itself. So switch
  `bShouldCallTick` off where it is not needed, and use events. A task that does not tick does not get its bound values refreshed.
- A custom tick rate on one active state holds for the whole active tree; the shortest interval among the active states wins.
- *Move To* accepts partial paths, so it can succeed at the nearest reachable point. Compare the distance, or forbid partial paths.
- **Fault reported in 5.8:** a state whose tasks are all excluded from completion sometimes completes at once (UE-384337). Epic's staff
  wrote that the fix would not come to 5.x, yet the 5.9.0 source clears the bits in question, which was read and not run; one user still
  reports it in 5.9. Keep one task in every state that counts, and recompile all trees after an upgrade.

### Senses, queries and trees

- **"It does not see the player" is usually affiliation.** The shipped settings detect enemies only, and a pawn without
  `IGenericTeamAgentInterface` counts as neutral. Give both sides a team, or detect neutrals and filter by tag; Blueprint alone needs the
  second way.
- Sight: 30 m, lost at 35 m, 90 degrees to each side, which is wider than most designs want. Hearing: set the range on the component; the
  value in the shipped settings file is not read.
- **One ray per target, to its center.** A head above cover is not seen until the target implements `IAISightTargetInterface::CanBeSeenFrom`
  for several points.
- Budget: 6 rays a tick, or 10 asynchronous ones, and 5 ms. With 30 characters and 4 targets a full round takes about 20 frames. Raise the
  budget, or stop pawns from registering as things to see by themselves (`bAutoRegisterAllPawnsAsSources=false`).
- The time limits of sight (`MaxTimeSlicePerTick`, 5 ms) and of EQS below are ceilings, not shares of your budget: both together must fit
  the time set aside for AI.
- A maximum age of 0 never forgets. Losing sight arrives as an update with *Successfully Sensed* off.
- **EQS:** lower the testing time from 10 ms to 1 ms, written 0.001 (0.002 at 30 frames a second): try it with
  `ai.eqs.MaxAllowedTestingTime`, then keep it as `MaxAllowedTestingTime` in `DefaultGame.ini` under `[/Script/AIModule.EnvQueryManager]`,
  since the console value is not saved. Built-in generators are not cut off by it, so keep grids at 50 to 150 points, cheap tests first,
  path tests last. Each character asks every 0.5 to 2 s at staggered times, and checks the place again before going.
- **Behavior trees** react through decorators that observe a key and abort, not through services that poll. A failed EQS task clears its
  key.
- An ability owns animation, damage and cooldown; the logic asks for it by tag and waits for its end. No such StateTree task ships: write it
  once.

### Navigation

- `Static` never changes. *Dynamic Modifiers Only* changes costs and blocks, for doors and danger. *Dynamic* rebuilds from geometry and
  costs most.
- Defaults in cm: cell 19, tile 1000, agent radius 34, height 144, step 35, slope 44 degrees. The resolution *High* equals *Default* until
  its cell size is lowered.
- Each body size needs its own entry under *Supported Agents*, which is a whole further mesh.
- A search stops after 2048 nodes and returns part of a path: give long trips goals on the way.
- *Move To* notices being stuck only after about 5 s. Fighters need a check of their own at 1 to 2 s.
- Jumps and ladders: Nav Link Proxy with *Smart Link Is Relevant*. Generated links are experimental.
- Large worlds: navigation invokers on the characters, with generation set to *Dynamic*; goals outside the generated area fail. The mesh for
  World Partition is still experimental, and unloaded cells have none.
- RVO does not know the mesh and pushes characters off ledges. Detour Crowd does know it: use `ADetourCrowdAIController`, raise the limit of
  50 (the ones above it get no avoidance at all), and turn separation on for groups in melee.

### Cost, network, debugging

- Above about 20 walking characters, movement and animation usually cost more than thinking. *NavMesh Walking* skips the floor checks; turn
  overlap events off on the capsule too.
- The Significance Manager only scores: you call it each frame and act on the result. The Animation Budget Allocator does nothing until the
  budgeted mesh component is used **and** `a.Budget.Enabled` is 1.
- Controllers, trees, senses and navigation live **on the server only**. A client finds no controller: replicate a state tag, the target and
  the focus on the pawn.
- **Gameplay Debugger** (`'`, then the number keys) for the state now, **Visual Logger** (`VisLog`) for ten seconds ago, the StateTree
  debugger for a timeline with breakpoints, Unreal Insights for the frame that spikes. `stat AI`, `stat AI_EQS`, `stat AICrowd`.
- Tests: `AFunctionalAITest` in a small map, with `-FixedSeed` for repeatable chance.
- For agents: 5.9 has an experimental MCP server (its server start is off) with experimental toolsets for navigation, StateTree and
  automation tests. Without them, tree assets cannot be edited as text: write tasks in C++ and let an editor script build the asset.

Live pages: [StateTree](https://dev.epicgames.com/documentation/unreal-engine/overview-of-state-tree-in-unreal-engine), [its
selectors](https://dev.epicgames.com/documentation/unreal-engine/statetree-selectors-overview) and
[debugger](https://dev.epicgames.com/documentation/unreal-engine/statetree-debugger-quick-start-guide), [AI
Perception](https://dev.epicgames.com/documentation/unreal-engine/ai-perception-in-unreal-engine), [World Partitioned Navigation
Mesh](https://dev.epicgames.com/documentation/unreal-engine/world-partitioned-navigation-mesh), [why Mass tasks tick
once](https://forums.unrealengine.com/t/statetree-task-only-ticking-once/747998), [5.9 release
notes](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-9-release-notes?lang=en-US).

## Unity

### Which system

| Need | Use | State | Check |
|---|---|---|---|
| Decisions in code | Your own state machine in C#, free of `MonoBehaviour` | Always there | The easiest to test and to edit as text |
| Decisions as graphs | **Unity Behavior** 1.0.17 | Released, but **in maintenance**: Unity said in 2026 that fixes come and new features do not | Editor 6000.6.3f1 or later on 6.6 |
| Paths on a mesh | **AI Navigation** 2.0 | Released, maintained | One agent type per body size |
| Path queries in jobs | `NavWorld` and `NavQueryBuffer` | Since 6.5; `NavMeshQuery` is obsolete | The result is nodes, not corners |
| Crowds in ECS | Nothing from Unity | Entities is a core package | A flow field in Burst jobs, or a third party |
| Learned behavior | **ML-Agents** 4 with **Sentis** | Released | Test bots, driving, physics |
| Senses | Nothing built in | | Distance, then angle, then one ray, on a timer per character |

Third parties, by need: *A\* Pathfinding Project* for stronger paths and avoidance, *Behavior Designer Pro* or *NodeCanvas* for designers
who need trees with a future, *Agents Navigation* for thousands of units. All are paid; look at the last release before buying.

### Unity Behavior

- For a long project keep the logic in C# classes that the nodes only call, so that the graph can be replaced.
- **Test in a built player.** Versions 6000.6.0 to 6000.6.2 broke graphs in builds while they worked in the editor.
- Reactions need an observer: conditions abort nothing by default. Put a *Conditional Guard* under a sequence or *Try In Order* and choose
  *Lower Priority*, *Self* or *Both*.
- Before 1.0.16, navigation nodes stayed *Running* forever when the goal could not be reached.
- Read blackboard values in `OnStart`, not in `OnSetup`, where the character's own values may be missing.
- Each character copies its graph: start about 10 a frame, and reuse them. For fewer updates, disable the component and call it from a
  manager 5 to 10 times a second.

### Navigation

- The agent **type** decides where a body fits. The radius on `NavMeshAgent` is only for avoidance.
- One `NavMeshSurface` per type, limited by layer and to physics colliders. At run time build once, then `UpdateNavMesh`, which is
  asynchronous.
- **The path budget is shared: 100 nodes a frame for all agents** (`NavMesh.pathfindingIterationsPerFrame`; Unity advises 50 to 500). Fifty
  goals set in one frame wait with `pathPending`. Stagger them, and set a new goal only when the target has moved about 1 m.
- Arrived means `!agent.pathPending && agent.remainingDistance <= agent.stoppingDistance`. A `PathPartial` walks to the nearest point and
  stops there.
- The usual starting values slide round corners. For quick enemies use an acceleration of 5 to 10 times the speed and a turn of 360 to 720
  degrees a second. *Auto Braking* off for patrols. The stopping distance is at least both radii together.
- Place with `Warp`, never by setting the transform.
- Avoidance is a local help, not a crowd: around one target give each a place on a ring. Lower numbers have priority.
- Obstacles cut the mesh only with *Carve* ticked, and then only once they stand still, which is the right default. **Never have agent and
  obstacle active on one object.**
- One thing moves the body: with physics, a kinematic Rigidbody without interpolation; with root motion, `updatePosition` off and
  `nextPosition` set.
- **Since AI Navigation 2.0.16** trees painted on a terrain are part of the bake, so a forest can lose its paths. Bake again and compare.
- Up to about 200 agents with staggered goals and low avoidance quality is a sound start; Unity publishes no limit.

### Debugging, servers, tests

- Behavior: the *Debug* menu of the open graph, with breakpoints. Navigation: the overlay in the Scene view. Unity has nothing like a visual
  log: keep the last 20 decisions of each character with reason, and draw them for the chosen one.
- `NavMesh.CalculatePath` is synchronous. Watch it, sight rays, Animator updates and garbage in the profiler, in a development build.
- On a dedicated server: agents path, meshes for baking at run time are readable, and no hit waits for an animation event. Clients have
  `NavMeshAgent` disabled and receive position and a state.
- Not for this: the Animator Controller as the brain, visual scripting, coroutines as states, `OffMeshLink`.

Live pages: [Behavior, its future](https://discussions.unity.com/t/update-on-behavior-package-support-and-team-presence/1718517), [observer
aborts](https://docs.unity3d.com/Packages/com.unity.behavior@1.0/manual/observer-abort-mechanics.html), [NavMesh
Surface](https://docs.unity3d.com/Packages/com.unity.ai.navigation@2.0/manual/NavMeshSurface.html), [agents with other
components](https://docs.unity3d.com/Packages/com.unity.ai.navigation@2.0/manual/MixingComponents.html), [AI Navigation
changes](https://docs.unity3d.com/Packages/com.unity.ai.navigation@2.0/changelog/CHANGELOG.html), [6.7 upgrade guide with
`NavWorld`](https://docs.unity.com/en-us/engine/6000.7/manual/upgrade-guides/upgrade-guide-unity67).

## Godot

### Which system

| Need | Use | State | Check |
|---|---|---|---|
| Decisions | Your own state machine, or an add-on | Godot ships no tree, senses or crowd | |
| Behavior trees and nested states | **LimboAI**, in C++ | Active. 1.9 needs Godot 4.8, 1.8.1 is for 4.6 and 4.7 | Never take "latest" without looking at the engine version |
| Behavior trees in GDScript | **Beehave** 2.9 | Active, small team | Slower per node, easy to read |
| Paths on a mesh | `NavigationServer`, `NavigationAgent` and the nodes around them | Usable, still marked experimental in 4.8 | The first path comes only after the first sync |
| Paths on tiles | `AStarGrid2D` | Stable | Diagonals cut corners by default |
| Senses | `Area` for range, then a ray | Stable | Rays only in `_physics_process` |

- Up to about five states: an `enum`, a `match` and one function that changes state. More: one script per state. A state asks for a change,
  only the machine makes it.
- A machine that is a child node runs after its parent, so its velocity arrives one step late: let the character call it.

### Navigation

- **The first path is empty.** The server updates after a physics frame, on a thread of its own. Wait until
  `NavigationServer3D.map_get_iteration_id(map)` is above 0; never ask in `_ready()`.
- Each physics step: stop if finished; `get_next_path_position()` exactly once; set the velocity; `move_and_slide()`. The agent never moves
  the body.
- With avoidance, which is **off** by default, hand the velocity to the agent and move only in `velocity_computed`.
- The agent's radius is for avoidance only. Each body size needs its own `NavigationMesh` on its own map, not its own layer.

| `NavigationAgent` | 3D | 2D | Advice |
|---|---|---|---|
| `path_desired_distance` | 1 | 20 | At least one step of movement, or it turns back for a missed point |
| `target_desired_distance` | 1 | 10 | Too small circles the goal |
| `path_max_distance` | 5 | 100 | Too small trembles when pushed |
| `neighbor_distance` | 50 | 500 | Far too large for a group: 5 to 10 radii |
| `max_speed` | 10 | 100 | At least the real speed |

- Baking: the mesh's cell size equals the map's (0.25). The radius is rounded **up** to whole cells, so 0.3 becomes 0.5 and a door closes:
  use 0.1 for tight rooms. Read static colliders, not visible meshes, which stall the renderer during play.
- Baking on a thread still collects the geometry on the main one. Collect once, then `bake_from_source_geometry_data_async()`; large worlds
  in chunks with a border.
- A door switches a region or link on and off; nothing is baked again.
- A link only says that a way exists. Play the jump on `link_reached`. An end too far from the mesh is silently ignored.
- Obstacles either push agents or cut the mesh at the next bake (*Affect Navigation Mesh*); pushing is on by default.
- Avoidance knows no walls: the body must stop at them.
- **4.6 and 4.7.0:** after a pause every agent joins avoidance, also those with it off. Fixed in 4.7.1.
- `AStarGrid2D`: `update()` erases solid cells and weights, so set them after it. Diagonals: *Only If No Obstacles*. Jump point search
  ignores weights.

### Cost, debugging, tests

- A new goal when the target has moved about 1 m, at most 2 to 4 times a second, at staggered times. A goal that cannot be reached costs
  most, since everything is searched: limit `path_search_max_distance` and remember the failure for a second.
- Above about 200 characters, replace agent nodes with server calls and one manager, and draw with `MultiMesh`. Measure it: Godot publishes
  no limit.
- *Debug > Visible Navigation*, `debug_enabled` on the agent, and the navigation monitors. Time that grows with the number of characters is
  usually `move_and_slide`.
- `godot --headless` with a test add-on, a set seed, and "arrives within N physics frames". Behavior runs only where
  `is_multiplayer_authority()` is true.

Live pages: [Using NavigationAgents](https://docs.godotengine.org/en/stable/tutorials/navigation/navigation_using_navigationagents.html),
[Using navigation meshes](https://docs.godotengine.org/en/stable/tutorials/navigation/navigation_using_navigationmeshes.html), [Optimizing
navigation](https://docs.godotengine.org/en/stable/tutorials/navigation/navigation_optimizing_performance.html),
[Obstacles](https://docs.godotengine.org/en/stable/tutorials/navigation/navigation_using_navigationobstacles.html), [LimboAI
releases](https://github.com/limbonaut/limboai/releases), [Beehave releases](https://github.com/bitbrain/beehave/releases/).

## Web: Three.js, Babylon.js, PlayCanvas, Phaser

None of them ships decisions or senses. Dates are from the package registry.

| Need | Library | Last release |
|---|---|---|
| Navigation mesh, crowd, obstacles in 3D | **recast-navigation** (WebAssembly; wrappers for Three.js and PlayCanvas) | 0.44.0, October 2026 |
| The same in plain JavaScript, with links that change during play | **navcat**, by the same author | 0.5.0, December 2026; pin it |
| Babylon.js | Navigation plugin **V2** in `@babylonjs/addons`, built on recast-navigation. V1 will be deprecated | With each Babylon.js release |
| Behavior trees | **mistreevous** | 4.3.1, July 2025 |
| State machines | Plain objects; **XState** 5 for bosses and game flow, not for hundreds | December 2026 |
| Steering, memory, goals | **Yuka**: read the code first | 0.7.8, September **2022** |
| Paths on tiles | **EasyStar.js**: small, complete, unmaintained | 0.4.4, October **2020** |

- **Build the mesh ahead** and ship the file whenever the level does not change.
- recast-navigation: `await init()` before anything; radius, height and climb are in **voxels**, the usual cause of an empty mesh;
  `maxAgents` is fixed when the crowd is made; `destroy()` all of it on a level change.
- Step the crowd at a fixed rate with interpolation: `crowd.update(1 / 60, delta, maxSubSteps)`.
- **Waits run on the browser's clock** in mistreevous and XState and go on while the game is paused: give them the game's time
  (`getDeltaTime`, `clock`).
- About 2 to 3 ms a frame for all AI on a middling phone. Update a sixth of the characters each frame. Move mesh building, then long paths,
  into a worker, and send typed arrays.
- A tab in the background stops: cap the time step on return at about 0.1 s.
- Sight: a ray against a simple collision mesh with `three-mesh-bvh`, not the visible scene. In Phaser: a tile search every 300 to 500 ms
  per character, one flow field for a horde.
- Decisions do not import the engine, so they run in Node. Test that every spawn point reaches the start with the shipped mesh.

Live pages: [recast-navigation-js](https://github.com/isaac-mason/recast-navigation-js), [navcat, with a
comparison](https://github.com/isaac-mason/navcat), [Babylon.js navigation
V2](https://doc.babylonjs.com/features/featuresDeepDive/crowdNavigation/v2Intro), [mistreevous](https://github.com/nikkorn/mistreevous),
[XState](https://stately.ai/docs/xstate).

## GameMaker, Defold and Bevy

- **GameMaker:** `mp_grid_create`, `mp_grid_add_instances` and `mp_grid_path` for paths, one grid per level, cells at least the size of the
  character. `mp_potential_step` gets stuck in hollow rooms. Free each path in *Clean Up*. No trees or crowds: a state machine and a flow
  field in a `ds_grid`.
  [mp_grid_path](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Movement_And_Collisions/Motion_Planning/mp_grid_path.htm)
- **Defold:** the extension `defold-astar` for tiles, `defold-detour` for 3D meshes. [Graph
  Pathfinder](https://github.com/selimanac/defold-graph-pathfinder) is closed source and asks sponsorship for commercial use. States in a
  Lua table, events as messages, decisions on a timer.
- **Bevy:** nothing built in, and each crate fits one Bevy version, so choose crates before upgrading. For 0.20:
  [vleue_navigator](https://github.com/vleue/vleue_navigator) (paths), `bevy_rerecast` (building the mesh), `bevy_landmass` (agents and
  avoidance), `bevy_northstar` (grids), `bevior_tree` (trees). `big-brain` and `oxidized_navigation` have stood still since 2024.
