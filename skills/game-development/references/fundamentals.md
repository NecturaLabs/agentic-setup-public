# Fundamentals: building them right and auditing them

The technique list decides what the game uses. This page says when the basics under it are built soundly: movement, camera,
hits, physics, drawing and memory. Read the matching rows before one of them is briefed or built, and use all of them as the audit.

Each row names its page in the Game dev field guide, `https://kevintngo.github.io/game-dev-guide/concepts/<name>/`: a live demo, the cause
of the fault and a line to put in a prompt. Open the page when a row fails or is new to you. The rows were checked against the sources at
the end of this page on 2026-12-30; where they differ from the guide, the rows win, and the installed engine's documentation wins over both.

Online play, rigid bodies, triggers, large worlds, tilemaps, animation, anti-aliasing and the rest of the picture are on the second page of
fundamentals. The audit below covers both.

## Contents

- Briefing a mechanic
- The audit
- What the engine already does
- The checks: time and physics, control, hits, camera and motion, world and characters, light and surfaces, drawing cost, memory and spikes
- Live pages worth reading

## Briefing a mechanic

"Add a jump" leaves every choice to chance. A brief for a mechanic, a system or an effect says:

1. **What the player does, sees and feels**, and which engine feature carries it.
2. **Numbers with units**: seconds, metres, metres per second, share of the screen. Never frames. The numbers below are starting points for
   a character of human size; tune them in play and keep the tuned ones as named data, not inside the code.
3. **The edges**: pressed too early, too late or twice; two at once; the pool is empty; the target is gone; pause, respawn, teleport.
4. **What must not happen**, taken from the row's fault.
5. **How it is proved**: the test, measurement or clip, at a low and a high frame rate.

## The audit

`SKILL.md` has the steps, under "To audit". On this page also:

- Besides the milestone checks and adoption, run it whenever a fault has the look of one below.
- For *the engine does it*, name the setting and its value in this project. A technique the game does not need is never a finding.
- Faults that change with the frame rate or lose input come before faults of looks.
- Keep the run that showed a fault as a test where the engine allows it.
- The results go under *Fundamentals*.

Code that looks right is not evidence. These runs find most faults:

- The same recorded input at 30, 60 and 144 frames a second: jump height, distance, damage, cooldowns and
  camera path agree within a tolerance written down first (for example 2 percent). Replay the input by time, not by frame.
- One frame of 250 ms in the middle of play: nothing flies off, falls through or loses a press, and play goes on at normal speed. Time
  beyond the cap is lost on purpose; a network game then corrects to the server's clock.
- The fastest object against the thinnest wall, many times, from several angles.
- Collision shapes, hit shapes and paths drawn on screen during a real fight.
- The engine's overdraw, draw call and streaming views on the fixed route, on the weakest target, with the worst frames listed.
- A slow camera move along lit walls, decals, glass and foliage, near and far, viewed as a clip.

## What the engine already does

Use the engine's own feature and check that it is on; writing a second one beside it is a finding. The defaults surprise. Read on
2026-12-30 in Unreal 5.9's source, Unity 6.7 LTS's manual and Godot 4.8's class reference; check them in the installed version:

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
| `fixed-timestep` | Physics and anything that must repeat exactly runs in fixed steps, often 1/60 s. Steps per frame are capped, and time beyond the cap is dropped, not saved up. Presses are read every frame and used inside the step. Drawing blends the last two states, and a teleport resets that blend; camera and interface follow the frame |
| `tunnelling` | A body that can move more than about half its size in one step has its path checked by a sweep, a ray or the engine's continuous mode. The player's character may always be swept; slow props need not be. Thin walls get a thicker collider only on the side nobody reaches. Know the mode's limits: Unity's swept modes need sphere, capsule or box shapes and miss fast turning; its speculative mode sees turning but can bounce off seams |
| `raycasting` | Rays have a length and a layer mask, ignore their owner, and become a swept sphere where thickness matters. A cast that starts inside a shape is handled: Unity reports no hit for it, so test for overlap first |
| `spatial-partitioning` | "What is near me" goes through the engine's query or a grid once there are a few hundred objects or the profiler shows the pair checks. Cells are at least as large as the largest object and the neighboring cells are searched too, or objects are filed under every cell they touch |
| `transform-hierarchy` | Local and world values are never mixed. Parents that rotate children have even scale. Detaching says whether the world position is kept |
| `quaternions`, `gimbal-lock` | Turns are combined and blended as quaternions, by the short way round, not by adding to stored angles. Where the design wants pitch and yaw, pitch stops just short of 90 degrees |

### Control

| Page | Sound when |
|---|---|
| `acceleration-and-friction` | Speed moves toward a target with its own rates for starting, stopping and turning round, and lands on it exactly. Tuned as times: full speed in 0.1 to 0.2 s for a precise character (Celeste: 0.09 s). Instant movement is a choice in the brief, not an accident |
| `coyote-time` | A jump still counts 0.05 to 0.15 s after walking off an edge (Celeste: 0.1 s), only once, not after a jump, and reaches the normal height |
| `input-buffering` | A press up to 0.1 to 0.15 s early is kept and used once, for jump, attack and dodge, also through hit stop |
| `state-machines` | One state at a time from one table of allowed changes, in place of flags that can contradict. Every state has a way out. When the table no longer fits on a page, states are nested, not multiplied. Things that happen together (moving, reloading) are separate machines |

### Hits

| Page | Sound when |
|---|---|
| `hitboxes-and-hurtboxes` | Simple shapes decide, not the visible mesh. Wind-up, active and recovery times are data. One swing hits each target once, unless its data says more. A fast swing is swept between frames. Against computer opponents the shapes favor the player in doubt; between players they are the same for all. They can be drawn on screen |
| `invincibility-frames` | Contact does not hurt on every frame: about 1 s for a player, far less for a dodge. The window is shown and ends when its effect ends. Nothing flashes more than three times a second, least of all in saturated red or across a fifth of the screen. What must always kill ignores it |
| `hit-stop` | 0.05 to 0.08 s for a light blow, 0.1 to 0.2 s for a heavy one, shorter in long combos (Celeste 0.05 s, fighting games around 10 frames of 1/60 s). Only the two involved stop; sound, effects, shake and input go on, and the push comes after. In a network game it is either part of the shared simulation, the same on every machine, or only a pause in what is drawn; never one machine's own pause |
| `screen-shake` | One capped value that hits add to and time drains, squared for strength, moved by smooth noise. Added after the camera has found its place, so aim never moves. Players can turn it down to nothing |

### Camera and motion

| Page | Sound when |
|---|---|
| `camera-smoothing` | Damping that is the same at every frame rate, position and look-at point apart, with a largest distance and a wall check after it. It follows the drawn position of its target, not the last physics step. A respawn or teleport cuts at once. Unreal's spring arm evens out the frame rate but sets no largest distance until told |
| `camera-dead-zone` | Small moves leave the picture still. The zone is a share of the screen, not metres, and the view leads in the direction of travel. The same idea keeps a resting stick silent: a round zone, rescaled so that movement starts at zero, tested on several controllers and open to the player |
| `easing` | Moves with a known end use a curve: fast start for what arrives, slow start for what leaves. Interface moves take 0.1 to 0.3 s, 0.4 s at most for a large panel, and leaving is quicker than arriving. A moving target gets smoothing instead |
| `squash-and-stretch` | Volume is kept, the pivot is at the point of contact, about 20 to 30 percent at most, and only the visible mesh changes, never the collider |
| `billboarding` | Turned after the camera has moved, in world space. Anything that stands on the ground turns around the vertical axis only |

### World and characters

| Page | Sound when |
|---|---|
| `pathfinding` | A path is searched again when the map changes or the goal has moved a set distance, at most a few times a second per character, and is smoothed. Large groups with one goal share a flow field |
| `steering-behaviours` | Followers slow down on arrival, keep apart through a neighbor lookup, and get their route from pathfinding. They do not tremble when forces cancel: scoring a ring of directions and taking the best (context steering) holds up better than adding forces |
| `procedural-terrain` | The seed is stored and gives the same world again. Neighboring pieces sample world coordinates, so no seam shows. Something other than noise gives places a character |
| `chunk-streaming` | Pieces unload further out than they load, so a border does not flicker. Loading runs in the background, nearest and ahead first. Changes are saved before a piece goes, and what crosses a border has an owner. A teleport loads its destination first |

### Light and surfaces

| Page | Sound when |
|---|---|
| `surface-normals` | No dark or missing faces on imported or generated meshes, hard edges are split. Walkable ground is decided by the normal's angle: about 45 degrees by default in Unreal, Unity's character controller and Godot |
| `pbr-materials` | Metalness is 0 or 1 except at thin borders, metals have something to reflect, and no light or shadow is painted into the base color. Non-metals stay between about 0.02 (charcoal) and 0.81 (fresh snow) in linear value. Generated textures fail this often |
| `uv-mapping` | Even texture density, seams hidden, gaps between islands, a second set without overlaps where light is baked |
| `texture-atlases` | Padding with repeated edge colors, checked at the smallest mip in use. Nothing that tiles is inside, and what loads together is packed together. For pictures of equal size a texture array does the same without bleeding and may tile |
| `shadow-maps` | Resolution is spent on what the player sees: tight range, cascades outdoors, few casters. An object outside the view still casts its shadow into it. New Unreal projects use virtual shadow maps instead: there the cost is redrawing, so moving lights, swaying foliage and loose bounds are what to look for, and large casters should be Nanite |
| `shadow-acne` | No stripes on lit surfaces, and no gap between feet and shadow. A tighter map and a normal bias come before more depth bias |
| `z-fighting` | No two faces in one plane, decals have a depth offset, the near plane is as far out as play allows (0.1 m or more), and large views use reversed depth: built into Unreal, Unity on current graphics APIs and Godot since 4.3, off by default in three.js (`reversedDepthBuffer`) |
| `transparency-sorting` | Glass and smoke draw after solids, far to near, without writing depth. Leaves and fences are cut out, not blended. Large crossing sheets are split. Engines sort whole objects by their center, so overlapping ones need a priority set by hand |
| `fragment-shaders` | Few texture reads, soft instead of jagged steps, time that wraps before it loses precision (Godot wraps after 3600 s, and advises under 64 s on phones). Cost is judged with the effect filling the screen |

### Drawing cost

| Page | Sound when |
|---|---|
| `frame-budget` | Every system has a share and some is left over. Worst frames are logged with their cause, on the weakest device, in a built game and not the editor, and CPU and GPU are told apart before anything is changed. On phones plan for about 65 percent of the frame, or heat will slow it down |
| `frustum-culling` | Bounds fit what shaders and animation move, so nothing vanishes at the screen edge. Large areas are not one mesh, nor one instanced batch: Godot's `MultiMesh` is drawn all or not at all. What is hidden behind walls needs occlusion culling |
| `instancing` | Repeats share mesh and material and differ by data per copy. Large fields are split so that parts can be skipped. Use the engine's current way: instanced static meshes or Nanite in Unreal; the SRP Batcher and the GPU Resident Drawer in Unity's URP and HDRP, both defeated by property blocks, with the material's own instancing box left off; `MultiMesh` in Godot; `InstancedMesh` or `BatchedMesh` in three.js |
| `level-of-detail` | Switching goes by size on screen, with an overlap, and no pop is seen. Automatic in Godot on import and in Unity's Mesh LOD, which still deforms the full mesh of a skinned character. Unneeded where Nanite carries the mesh; Nanite does not work with forward rendering, multisampling or VR stereo |
| `overdraw` | Smoke, foliage and stacked panels are measured with the camera inside them: fewer and denser cards, trimmed to their picture, faded out near the lens. Under Nanite, cut-out leaves are the expensive kind and modeled ones the cheap kind |
| `particle-systems` | A fixed limit per effect, with a rule for when it is reached. One draw per kind, short lives, size and color from age. Few emitters with many particles beat many with few. Bounds are fixed where the effect stays in place |

### Memory and spikes

| Page | Sound when |
|---|---|
| `object-pooling` | Used where the profiler shows spikes from making and freeing, not by habit. Every reuse resets all state, old references are caught, and an empty pool has a rule. Use the engine's own pool (`UnityEngine.Pool`, Niagara's pooling method) before writing one |
| `time-slicing` | Thinking, sight checks and searches are spread evenly over frames and get the real time since their last turn. Being hit jumps the queue. What the eye follows is never sliced. In Unreal the Significance Manager ranks who may wait |

## Live pages worth reading

Everything needed is above; these go deeper.

| For | Page |
|---|---|
| The fixed step and drawing between steps | [Glenn Fiedler, Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/) and [Godot, Physics interpolation](https://docs.godotengine.org/en/stable/tutorials/physics/interpolation/physics_interpolation_introduction.html) |
| Damping that ignores the frame rate | [Rory Driscoll, Frame Rate Independent Damping](https://www.rorydriscoll.com/2016/03/07/frame-rate-independent-damping-using-lerp/) |
| What each fast-body mode misses | [Unity, Speculative CCD](https://docs.unity3d.com/6000.7/Documentation/Manual/speculative-ccd.html) |
| Why angles are the wrong way to store a turn | [Godot, Using 3D transforms](https://docs.godotengine.org/en/stable/tutorials/3d/using_transforms.html) |
| State machines, grids and pools, with when not to use them | Robert Nystrom, [State](https://gameprogrammingpatterns.com/state.html), [Spatial Partition](https://gameprogrammingpatterns.com/spatial-partition.html), [Object Pool](https://gameprogrammingpatterns.com/object-pool.html) |
| Movement numbers of a shipped precise platformer | [Celeste, the player's source](https://github.com/NoelFB/Celeste/blob/master/Source/Player/Player.cs) |
| Hit stop in one series, as formulas | [SmashWiki, Hitlag](https://www.ssbwiki.com/Hitlag) |
| Flashing that is safe | [Xbox Accessibility Guideline 118](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-118-photosensitivity) |
| Cameras in side view: windows, snapping, looking ahead | [Itay Keren, Scroll Back](https://www.gamedeveloper.com/design/scroll-back-the-theory-and-practice-of-cameras-in-side-scrollers) |
| How long an interface move may take | [Nielsen Norman Group, Animation Duration](https://www.nngroup.com/articles/animation-duration/) |
| When to search a path again; one field for a crowd | Amit Patel, [Moving Obstacles](https://theory.stanford.edu/~amitp/GameProgramming/MovingObstacles.html) and [Flow Field Pathfinding](https://www.redblobgames.com/pathfinding/tower-defense/) |
| Terrain from noise, and what noise cannot do | [Red Blob Games, Terrain from Noise](https://www.redblobgames.com/maps/terrain-from-noise/) |
| Streaming a large world | [Epic, World Partition](https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine) |
| Measured colors for materials | [Epic, Physically Based Materials](https://dev.epicgames.com/documentation/en-us/unreal-engine/physically-based-materials-in-unreal-engine) and [Filament, Materials](https://google.github.io/filament/main/materials.html) |
| Shadow maps, their faults and their cures | [Microsoft, Shadow Depth Maps](https://learn.microsoft.com/en-us/windows/win32/dxtecharts/common-techniques-to-improve-shadow-depth-maps), [Godot, Lights and shadows](https://docs.godotengine.org/en/stable/tutorials/3d/lights_and_shadows.html), [Epic, Virtual Shadow Maps](https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-shadow-maps-in-unreal-engine) |
| Why depth runs out of precision | [NVIDIA, Visualizing Depth Precision](https://developer.nvidia.com/blog/visualizing-depth-precision/) |
| Sorting glass, banding, other limits | [Godot, 3D rendering limitations](https://docs.godotengine.org/en/stable/tutorials/3d/3d_rendering_limitations.html) |
| Finding what limits the frame | [Unity, Profiling best practices](https://unity.com/how-to/best-practices-for-profiling-game-performance) and [Epic, Performance Profiling](https://dev.epicgames.com/documentation/en-us/unreal-engine/introduction-to-performance-profiling-and-configuration-in-unreal-engine) |
| Which batching to use in Unity | [Unity, Choose a draw call method](https://docs.unity3d.com/6000.7/Documentation/Manual/optimizing-draw-calls-choose-method.html) |
| Nanite: what it is for and what it cannot do | [Epic, Nanite](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine) |
| Effects that stay cheap in numbers | [Epic, Niagara scalability](https://dev.epicgames.com/documentation/en-us/unreal-engine/scalability-and-best-practices-for-niagara) |
