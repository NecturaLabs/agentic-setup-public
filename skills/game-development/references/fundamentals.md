# Fundamentals: building them right and auditing them

The technique list decides what the game uses. This page says when the basics under it are built soundly: movement, camera,
hits, physics, drawing and memory. Read the matching rows before one of them is briefed or built, and use all of them as the audit.

Each row names its page in the Game dev field guide, `https://kevintngo.github.io/game-dev-guide/concepts/<name>/`: a live demo, the
cause of the fault and a line to put in a prompt. Open the page when a row fails or is new to you. It does not know this engine version:
the engine's own documentation wins.

## Contents

- Briefing a mechanic
- The audit
- What the engine already does
- The checks: time and physics, control, hits, camera and motion, world and characters, light and surfaces, drawing cost, memory and spikes

## Briefing a mechanic

"Add a jump" leaves every choice to chance. A brief for a mechanic, a system or an effect says:

1. **What the player does, sees and feels**, and which engine feature carries it.
2. **Numbers with units**: seconds, metres, metres per second, share of the screen. Never frames. The numbers below are starting points for
   a character of human size; tune them in play and keep the tuned ones as named data, not inside the code.
3. **The edges**: pressed too early, too late or twice; two at once; the pool is empty; the target is gone; pause, respawn, teleport.
4. **What must not happen**, taken from the row's fault.
5. **How it is proved**: the test, measurement or clip, at a low and a high frame rate.

## The audit

Run it when the core loop is first playable, at each milestone after that for what changed, when an existing game is adopted, and when a
fault has the look of one below. It reads and measures; fixes come after the report.

1. **Choose the rows.** Mark each *checked*, *the engine does it* (name the setting and its value in this project) or *not here* (why).
   A technique the game does not need is never a finding.
2. **Look at the code and the settings**, and note file and line.
3. **Prove it in the running game.** Code that looks right is not evidence. These runs find most faults:
   - The same recorded input at 30, 60 and 144 frames a second: jump height, distance, damage, cooldowns and
     camera path agree within a tolerance written down first (for example 2 percent). Replay the input by time, not by frame.
   - One frame of 250 ms in the middle of play: nothing flies off, falls through or loses a press, and play goes on at normal speed. Time
     beyond the cap is lost on purpose; a network game then corrects to the server's clock.
   - The fastest object against the thinnest wall, many times, from several angles.
   - Collision shapes, hit shapes and paths drawn on screen during a real fight.
   - The engine's overdraw, draw call and streaming views on the fixed route, on the weakest target, with the worst frames listed.
   - A slow camera move along lit walls, decals, glass and foliage, near and far, viewed as a clip.
4. **Report**, worst first: row, place, evidence, what the player notices, the fix. Say which rows were not proved. Faults that change with
   the frame rate or lose input come before faults of looks.
5. **Fix only when fixes were asked for or belong to the milestone's work**: at the cause, then repeat the run that showed it, and keep that
   run as a test where the engine allows it. Fixed or not, write the result of each row into `docs/tech.md` under *Fundamentals*, with the
   date.

## What the engine already does

Use the engine's own feature and check that it is on; writing a second one beside it is a finding. The defaults surprise. Read on
2026-12-30 in Unreal 5.9's source, Unity 6.3's manual and Godot's current class reference; check them in the installed version:

| | Fixed physics step | Drawing between steps | Checking the path of fast bodies |
|---|---|---|---|
| **Unreal** | Off: physics follows the frame, a frame counting for at most 1/30 s. Two project settings, both off and marked experimental: substepping only splits long frames, async physics gives a truly fixed step (1/30 s unless changed). Character movement splits long frames itself (0.05 s, 8 iterations) | Comes with async physics | `bUseCCD` per body, off |
| **Unity** | On: `FixedUpdate`, with a cap in *Maximum Allowed Timestep* | *Interpolate* per Rigidbody, off | *Collision Detection* per Rigidbody, *Discrete* |
| **Godot** | On: `_physics_process`, 60 a second, at most 8 steps a frame | `physics_interpolation`, off | `continuous_cd` per body, off |
| **Web libraries** | None: write the loop, or use the physics library's own | None | The physics library's, usually per body |

Engines also cull by view, batch, sort glass and find paths. There the audit is about what defeats them: wrong bounds, one merged mesh,
materials that break the engine's batching, a path asked for every frame.

## The checks

### Time and physics

| Page | Sound when |
|---|---|
| `delta-time` | Speeds, timers and blends are per second. No blend of the form "10 percent closer each frame": use `1 - exp(-rate * dt)`. Long frames are clamped (about 0.05 s) for what is drawn or moved by frame; a shared clock in a network game is never clamped silently |
| `fixed-timestep` | Physics and anything that must repeat exactly runs in fixed steps, often 1/60 s. Steps per frame are capped, and time beyond the cap is dropped, not saved up. Presses are read every frame and used inside the step. Drawing blends the last two states; camera and interface follow the frame |
| `tunnelling` | A body that can move more than about half its size in one step has its path checked by a sweep, a ray or the engine's continuous mode. The player's character may always be swept; slow props need not be. Thin walls get a thicker collider only on the side nobody reaches |
| `raycasting` | Rays have a length and a layer mask, ignore their owner, and become a swept sphere where thickness matters |
| `spatial-partitioning` | "What is near me" goes through the engine's query or a grid once there are more than a few dozen objects. Cells are at least as large as the largest object and the neighboring cells are searched too, or objects are filed under every cell they touch |
| `transform-hierarchy` | Local and world values are never mixed. Parents that rotate children have even scale. Detaching says whether the world position is kept |
| `quaternions`, `gimbal-lock` | Turns are combined and blended as quaternions, by the short way round, not by adding to stored angles. Where the design wants pitch and yaw, pitch stops just short of 90 degrees |

### Control

| Page | Sound when |
|---|---|
| `acceleration-and-friction` | Speed moves toward a target with its own rates for starting, stopping and turning round, and lands on it exactly. Tuned as times: full speed in about 0.2 s for a precise character. Instant movement is a choice in the brief, not an accident |
| `coyote-time` | A jump still counts 0.05 to 0.15 s after walking off an edge, only once, not after a jump, and reaches the normal height |
| `input-buffering` | A press up to 0.1 to 0.15 s early is kept and used once, for jump, attack and dodge, also through hit stop |
| `state-machines` | One state at a time from one table of allowed changes, in place of flags that can contradict. Every state has a way out. Things that happen together (moving, reloading) are separate machines |

### Hits

| Page | Sound when |
|---|---|
| `hitboxes-and-hurtboxes` | Simple shapes decide, not the visible mesh. Wind-up, active and recovery times are data. One swing hits each target once, unless its data says more. A fast swing is swept between frames. Against computer opponents the shapes favor the player in doubt; between players they are the same for all. They can be drawn on screen |
| `invincibility-frames` | Contact does not hurt on every frame: about 1 s for a player, far less for a dodge. The window is shown, ends when its effect ends, and flashes at most three times a second. What must always kill ignores it |
| `hit-stop` | 0.05 to 0.15 s, longer for heavier blows, shorter in long combos. Only the two involved stop; sound, effects, shake and input go on, and the push comes after. In a network game it is either part of the shared simulation, the same on every machine, or only a pause in what is drawn; never one machine's own pause |
| `screen-shake` | One capped value that hits add to and time drains, squared for strength, moved by smooth noise. Added after the camera has found its place, so aim never moves. Players can turn it down to nothing |

### Camera and motion

| Page | Sound when |
|---|---|
| `camera-smoothing` | Damping that is the same at every frame rate, position and look-at point apart, with a largest distance and a wall check after it. A respawn or teleport cuts at once |
| `camera-dead-zone` | Small moves leave the picture still. The zone is a share of the screen, not metres, and the view leads in the direction of travel. The same idea keeps a resting stick silent |
| `easing` | Moves with a known end use a curve: fast start for what arrives, slow start for what leaves. Interface moves stay under 0.3 s. A moving target gets smoothing instead |
| `squash-and-stretch` | Volume is kept, the pivot is at the point of contact, about 20 to 30 percent at most, and only the visible mesh changes, never the collider |
| `billboarding` | Turned after the camera has moved, in world space. Anything that stands on the ground turns around the vertical axis only |

### World and characters

| Page | Sound when |
|---|---|
| `pathfinding` | A path is searched again when the map changes or the goal has moved a set distance, at most a few times a second per character, and is smoothed. Large groups with one goal share a flow field |
| `steering-behaviours` | Followers slow down on arrival, keep apart through a neighbor lookup, and get their route from pathfinding. They do not tremble when forces cancel |
| `procedural-terrain` | The seed is stored and gives the same world again. Neighboring pieces sample world coordinates, so no seam shows. Something other than noise gives places a character |
| `chunk-streaming` | Pieces unload further out than they load, so a border does not flicker. Loading runs in the background, nearest and ahead first. Changes are saved before a piece goes, and what crosses a border has an owner |

### Light and surfaces

| Page | Sound when |
|---|---|
| `surface-normals` | No dark or missing faces on imported or generated meshes, hard edges are split. Walkable ground is decided by the normal's angle |
| `pbr-materials` | Metalness is 0 or 1 except at thin borders, metals have something to reflect, and no light or shadow is painted into the base color. Generated textures fail this often |
| `uv-mapping` | Even texture density, seams hidden, gaps between islands, a second set without overlaps where light is baked |
| `texture-atlases` | Padding with repeated edge colors, checked at the smallest mip in use. Nothing that tiles is inside, and what loads together is packed together |
| `shadow-maps` | Resolution is spent on what the player sees: tight range, cascades outdoors, few casters. An object outside the view still casts its shadow into it |
| `shadow-acne` | No stripes on lit surfaces, and no gap between feet and shadow. A tighter map and a normal bias come before more depth bias |
| `z-fighting` | No two faces in one plane, decals have a depth offset, the near plane is as far out as play allows (0.1 m or more), and large views use reversed depth |
| `transparency-sorting` | Glass and smoke draw after solids, far to near, without writing depth. Leaves and fences are cut out, not blended. Large crossing sheets are split |
| `fragment-shaders` | Few texture reads, soft instead of jagged steps, time that wraps before it loses precision. Cost is judged with the effect filling the screen |

### Drawing cost

| Page | Sound when |
|---|---|
| `frame-budget` | Every system has a share and some is left over. Worst frames are logged with their cause, on the weakest device, and CPU and GPU are told apart before anything is changed |
| `frustum-culling` | Bounds fit what shaders and animation move, so nothing vanishes at the screen edge. Large areas are not one mesh. What is hidden behind walls needs occlusion culling |
| `instancing` | Repeats share mesh and material and differ by data per copy. Large fields are split so that parts can be skipped. Check which batching the engine uses: Unity's SRP Batcher accepts many materials of one shader variant and is broken by property blocks |
| `level-of-detail` | Switching goes by size on screen, with an overlap, and no pop is seen. Unneeded where the engine's virtual geometry carries the mesh |
| `overdraw` | Smoke, foliage and stacked panels are measured with the camera inside them: fewer and denser cards, trimmed to their picture, faded out near the lens |
| `particle-systems` | A fixed limit per effect, with a rule for when it is reached. One draw per kind, short lives, size and color from age |

### Memory and spikes

| Page | Sound when |
|---|---|
| `object-pooling` | Used where the profiler shows spikes from making and freeing, not by habit. Every reuse resets all state, old references are caught, and an empty pool has a rule |
| `time-slicing` | Thinking, sight checks and searches are spread evenly over frames and get the real time since their last turn. Being hit jumps the queue. What the eye follows is never sliced |
