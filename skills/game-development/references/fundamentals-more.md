# More fundamentals: online play, bodies, animation and the picture

The second half of the fundamentals page, used the same way: read the matching rows before one of these is briefed or built, and take the
rows the game needs into its audit. Skip what the game does not have. Read on 2026-12-30; engine names and defaults move, so check them in
the installed version. Everything needed is on this page; the links are the best live pages for more depth.

## Contents

- Online play
- Bodies and space
- Animation
- The picture
- Runs that find most faults
- Live pages worth reading

## Online play

Choose the model first, since it cannot be added late: a server that decides, with prediction and rewinding (shooters, action, co-op), or
rollback (two to a few players, small state, exact timing).

| Topic | Sound when | Usual fault |
|---|---|---|
| Client-side prediction | The player's own input acts at once, is numbered and kept until the server has answered. On an answer the client takes the server's state and replays what is unanswered. Client and server run the same movement code in the same fixed step. The server checks every move. Only what the player's own input decides is predicted; other players are shown a little in the past, blended between two received states | Small corrections on every answer: the two sides differ in step, order or rounding |
| Corrections | The simulation snaps, the visible mesh catches up over about 0.1 s, and a large error is shown at once. Unreal does this for other players' characters: 0.1 s, and no smoothing beyond 3.84 m | Rubber-banding, or a body that slides through walls while it catches up |
| Cost of replaying | The whole predicted step fits many times into one frame. Unity's guide counts about 22 steps in one frame at 300 ms. Predict few objects and keep physics out where possible | Fine at home, spikes for players far away |
| Lag compensation | For instant hits the server rewinds the other players' hit shapes, pose included, to the moment the shooter saw: the travel time plus the delay used for blending. It works that time out itself, limits it, tests, and puts everything back. About 0.2 to 0.25 s is a fair limit for a competitive game; Valve's public code allows at most 1 s. Slow projectiles are not rewound | Shots that hit on screen and miss, or being hit well behind a wall. Unreal has no rewinding of its own, and trusting the client's hit is open to cheating |
| The peeker's advantage | It is measured and designed for: whoever moves is seen late. Riot found that skilled players notice 10 ms and that 20 to 50 ms decide duels. Tick rate, small buffers, slower accuracy while moving and map design all reduce it | Holding a corner always loses |
| Rollback | Same inputs give the same state, bit for bit. State saves and loads completely, random generator included, and a step runs without drawing. The other side's last input is repeated as the guess. Input delay is as high as the game tolerates (a fighting game about 1 frame, a puzzle game 4 or 5) and the longest rollback is capped, often near 8 frames, all of which must fit into one frame | Desync from a clock, a static variable, unordered containers, or floats that differ between compilers and processors |
| Effects under rollback | Sounds and particles follow the state and stop or fade when it is taken back. Attacks have some start-up frames, which hide the correction | Impact sounds for blows that never happened |

## Bodies and space

| Topic | Sound when | Usual fault |
|---|---|---|
| Collision shapes | Moving things use spheres, capsules, boxes or a few of them together; the detailed mesh is only for scenery that stays still. The player's own hurt shape is slightly smaller than the art. The shape is resized through its own size, never by scaling the body, above all not unevenly | A moving mesh collider: slow, no inside, and in Unity a concave one cannot move by forces or touch another concave one |
| Seams in floors | Floors made of tiles, boxes or triangles are merged or treated as one shape. Godot's tile layers merge 16 by 16 cells; Unity has the Composite Collider 2D; Box2D has chains; Jolt has its internal edge removal | A body trips or hops while sliding over flat ground |
| Rigid bodies | Moved by forces, impulses or velocity. What code moves is kinematic and is given a target or a velocity, so that it pushes. Masses in contact stay within about 10 to 1. Sizes are in metres, not pixels. Bodies are allowed to sleep. Nothing starts inside something else | Setting the position each frame; explosions at the start of a level; stacks that tremble |
| Long, fast-turning bodies | Swept checks follow the path but often not the turn. Swords, bats and propellers use several sweeps or limit their spin | A bat that passes through the ball although the continuous mode is on |
| Trigger volumes | Filtered by layer. What is inside is recorded by identity, and doors act when the first enters and the last leaves. Deleting or disabling something inside is handled by hand, since Unity then sends no exit. A teleport out does send one, at a later physics step, so removing a visitor twice must do no harm. Leaving needs a little more distance or time than entering. The volume is deeper than the fastest visitor moves in one step | A door that stays open for ever, fires twice for one character, or never fires because no side has a body |
| Large worlds | The distance where 32-bit positions show is known and tested. Godot's guide: about 4 km for first person, 8 km for third person, 32 km from above. Beyond it: 64-bit positions (Unreal 5 has them; Godot has a build option, with a cost), drawing relative to the camera, or moving the origin, with everything shifted in the same frame. Shaders, particles and saved data are checked apart: many stay 32-bit | Trembling hands and shadows far from the origin |
| Tilemaps | Cells are data, with layers for ground, collision and rules, and are drawn and loaded in blocks. Tile pictures have a margin. In Godot use one `TileMapLayer` per layer; `TileMap` is deprecated | Thin lines between tiles while the camera moves; one node or object per cell |

## Animation

| Topic | Sound when | Usual fault |
|---|---|---|
| Blending | Clips that are mixed are alike and in step: the same foot is down at the same share of the cycle (sync groups or markers in Unreal, normalized time in Unity). Different moves change over in 0.1 to 0.3 s. Where changes are frequent, inertial or "dead" blending costs one pose instead of two | Feet that shuffle on the spot, or a pose that is neither move |
| Root motion | Code leads normal movement and the clip's speed is matched to it. The clip leads where hands or feet must meet the world: lunges, vaults, heavy blows. The movement goes through the character's collision. In a network game it is limited to what the engine predicts: in Unreal that means montages | Sliding feet, walking through walls, heavy controls, corrections online |
| Inverse kinematics | Laid over the animated pose and blended in. The target stops just short of full reach, a pole or hint fixes the bend, and the target moves smoothly. Feet: the hips drop to the lower foot, and it fades out in the air | A knee that snaps straight or flips |
| Skeletons | Bones per vertex are a budget: 4 is a safe start, engines allow more (Unreal 8 or 12, and unlimited as an option; Unity has a quality setting that cuts them). Distant characters use fewer bones and update less often | A mesh that spikes on phones because the platform dropped the smaller weights |

## The picture

| Topic | Sound when | Usual fault |
|---|---|---|
| Occlusion culling | Measured with it on and off on the fixed route. It pays indoors and in streets, not in an open field. Results may be a frame old, so nothing pops in on a fast turn. Things that move or see through are not baked as blockers | Switched on by habit and slower than before; objects that appear late |
| Baked light | Used where neither light nor walls change; the cheapest good light for weak devices. A second UV set without overlaps, probes for what moves, and one live light where characters need a shadow. The bake is part of the build | A door that opens and leaves its shadow; characters that glow in dark rooms |
| Ambient occlusion | Dims indirect light only, with a short reach (well under 1 m for contact). It is one effect, not baked, screen and global light stacked. A good full-size version costs about 0.6 ms at 1080p on a mid-range card of 2019 | Dark halos around characters, dirty corners in sunlight |
| Normal maps | Imported as data, not color. The green channel suits the engine: Unity and Godot expect Y up (OpenGL), Unreal expects Y down (DirectX). Large shapes are real geometry | Dents where bumps should be, visible seams |
| Texture shimmer | 3D textures have mipmaps (a third more memory) and floors have anisotropic filtering. Cut-out leaves keep their coverage in the small versions. Pixel art and interface at full size need none | Sparkling floors; trees that go bald in the distance |
| Render targets | Mirrors, scopes, cameras and minimaps are small, draw little, update only while seen and not each frame. Unreal's scene capture updates every frame unless told otherwise | A minimap that costs as much as the game |
| Post-processing | Drawn in high range, bloom before the tone curve, interface last. Color grading sits where the engine puts it. Unreal's grading controls work before the tone curve, but its color grading lookup table is applied after it, on clipped sRGB values. Unity's URP grades before the curve in its high range mode and after it in its low range mode. A lookup table made for one place is wrong in the other. Bloom that mixes a little of the blurred picture (about 4 percent) needs no threshold | Washed-out or clipped colors after an engine or mode change; white walls that glow |
| Anti-aliasing | Chosen with the renderer. Multisampling needs forward rendering and only smooths the edges of geometry: not cut-out leaves, not glints. Temporal methods need correct motion vectors for everything that moves, shader movement included. Unreal's desktop default is TSR. The player can choose | Trails behind grass, particles and fast objects; blurred text |
| Field of view | The setting says which angle it means, and tall and wide screens are tested. Players can change it in first person, and turn off or reduce shake, bob, blur and automatic camera moves. Aim speed follows the zoom | Motion sickness; a wide screen that shows less than a normal one |
| Tearing and delay | V-sync is a setting, with a frame limit beside it. On variable-rate screens the limit sits at least 3 frames a second below the maximum. Frame times are even, not only fast. In Unity on desktop and web a v-sync count above 0 overrides the target frame rate. On Android and iOS the v-sync count is ignored: set `Application.targetFrameRate`, since Android otherwise stays at 30. In VR the headset's kit decides | A limit that does nothing; a game that feels heavy although it is fast |

## Runs that find most faults

- **Online:** two players with 100 and 200 ms added, 2 to 5 percent loss and uneven arrival, for ten minutes. Count corrections per minute,
  disputed hits and the worst frame. Try it on day one of a network game, never only on one machine.
- **Rollback:** during all development, roll back and replay one frame in every frame and compare checksums of the state. Stop at the first
  difference and name the field.
- **Bodies:** slide the player along every kind of floor and wall; drop a hundred bodies and wait until all sleep; delete an object inside a
  trigger; stand still at the far corner of the world and view it as a clip.
- **Animation:** a slow clip of the feet from the side while speed changes from stand to run and back, on flat ground, stairs and a slope.
- **Picture:** a slow camera move past fences, leaves, glints and long floors, then a fast turn in a doorway, on the weakest device.
- **Comfort:** half an hour of play with every camera effect at its default, then with all of them off.

## Live pages worth reading

| For | Page |
|---|---|
| Prediction, blending, rewinding, in four short parts with a demo | [Gabriel Gambetta, Fast-Paced Multiplayer](https://www.gabrielgambetta.com/client-side-prediction-server-reconciliation.html) |
| Rollback explained, with what it costs (part 2 of a series on the other models) | [SnapNet, Netcode Architectures](https://www.snapnet.dev/blog/netcode-architectures-part-2-rollback/) |
| Why rewinding is hard in Unreal | [SnapNet, Lag Compensation in Unreal Engine 5](https://www.snapnet.dev/blog/performing-lag-compensation-in-unreal-engine-5/) |
| Measured numbers for the peeker's advantage | [Riot, Peeking into VALORANT's Netcode](https://technology.riotgames.com/news/peeking-valorants-netcode) |
| Rollback in practice, with the sync test | [GGPO developer guide](https://github.com/pond3r/ggpo/blob/master/doc/DeveloperGuide.md) |
| What makes floats differ | [Glenn Fiedler, Floating Point Determinism](https://gafferongames.com/post/floating_point_determinism/) |
| How Unreal moves characters online | [Epic, Networked Movement](https://dev.epicgames.com/documentation/en-us/unreal-engine/understanding-networked-movement-in-the-character-movement-component-for-unreal-engine) |
| Prediction and its cost in Unity | [Unity, Netcode for Entities: prediction](https://docs.unity3d.com/Packages/com.unity.netcode@7.3/manual/prediction-n4e.html) |
| Shapes, sleep, seams, determinism, clearly explained for any engine | [Jolt Physics, architecture](https://jrouwe.github.io/JoltPhysics/) and [Box2D, ghost collisions](https://box2d.org/posts/2020/06/ghost-collisions/) |
| Physics symptoms and cures | [Godot, Troubleshooting physics issues](https://docs.godotengine.org/en/stable/tutorials/physics/troubleshooting_physics_issues.html) |
| When a trigger's exit never comes | [Unity, OnTriggerExit](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MonoBehaviour.OnTriggerExit.html) |
| Precision against distance, as a table | [Godot, Large world coordinates](https://docs.godotengine.org/en/stable/tutorials/physics/large_world_coordinates.html) |
| Root motion and clips in step | Epic, [Root Motion](https://dev.epicgames.com/documentation/en-us/unreal-engine/root-motion-in-unreal-engine) and [Sync Groups](https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-sync-groups-in-unreal-engine) |
| Blending and two-bone solving with code | Daniel Holden, [Dead Blending](https://www.theorangeduck.com/page/dead-blending) and [Simple Two Joint IK](https://theorangeduck.com/page/simple-two-joint) |
| Occlusion methods and their cost | [Epic, Visibility and Occlusion Culling](https://dev.epicgames.com/documentation/en-us/unreal-engine/visibility-and-occlusion-culling-in-unreal-engine) |
| Which anti-aliasing for which renderer | [Epic, Anti-Aliasing and Upscaling](https://dev.epicgames.com/documentation/en-us/unreal-engine/anti-aliasing-and-upscaling-in-unreal-engine) and [Godot, 3D antialiasing](https://docs.godotengine.org/en/stable/tutorials/3d/3d_antialiasing.html) |
| Bloom without a threshold | [LearnOpenGL, Physically Based Bloom](https://learnopengl.com/Guest-Articles/2022/Phys.-Based-Bloom) |
| Even frames, tearing and delay | [Godot, Fixing jitter, stutter and input lag](https://docs.godotengine.org/en/stable/tutorials/rendering/jitter_stutter.html) and [Blur Busters, G-SYNC 101](https://blurbusters.com/gsync/gsync101-input-lag-tests-and-settings/14/) |
| Motion settings players need | [Xbox Accessibility Guideline 117](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-117-visual-distractions-motion) |
