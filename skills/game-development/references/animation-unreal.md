# Animation in Unreal Engine

What Unreal adds to the general page on animation: read that one first. Read on 2026-12-30 in the source of 5.9.0 and on Epic's pages;
nothing here was run. Labels are the flag on the plugin or class. Check both again in the installed version, and give every experimental
part an owner and a way out.

## Contents

- Rules
- Which feature, its status, the setting to check
- The path for a small team
- Animation Blueprints
- Montages and notifies
- Movement without sliding, Motion Matching
- Warping, root motion, online
- Rigs, retargeting, physics, faces
- Crowds and cost
- Import, names, tools for agents
- Evidence for how it looks
- The audit
- Common faults
- Live pages worth reading

## Rules

1. **Ship on Animation Blueprints.** The new framework (UAF) is experimental, and its own notes speak of two competing runtimes, one of them
   being dropped.
2. **The Event Graph stays empty.** Read the game's state once in *Blueprint Thread Safe Update Animation*, through Property Access.
3. **Never *Root Motion from Everything* for a networked character.** The source calls it unsuitable, and it puts the graph on the game
   thread.
4. The movement component moves the character. Clips follow it by distance matching and warping.
5. Actions are montages, and gameplay ends them, not a notify.
6. A **Chooser** picks the set for the state, then Motion Matching picks the pose.
7. Doors, lifts and simple machines are moving static meshes. A skeletal mesh costs game thread time even when it stands still.
8. Switch the **Animation Budget Allocator** on before writing a scheme of your own.
9. Decide per class what a server and an unseen character still animate.
10. Judge in play with the Rewind Debugger and at 20 frames a second, not in the asset's preview.

## Which feature, its status, the setting to check

| Need | Feature | Status in 5.9 | Check |
|---|---|---|---|
| The graph | Animation Blueprint | Shipping | Multithreaded update on; switch on *Warn About Blueprint Usage* |
| | UAF | **Experimental** | Watch it, do not build on it |
| Picking clips by rules | Chooser | No flag, off | Its Proxy Table asset is experimental |
| Picking poses | Pose Search | No flag, off | Pairs of characters in it are experimental |
| Transitions | Inertialization, Dead Blending | Shipping | The node stands **after** what asks for it |
| Stride, direction | Animation Warping | No flag, off | Ignored below 10 cm/s of root speed |
| Feet on the ground | Foot Placement node | **Experimental** node | Plants below 60 cm/s; near characters only |
| Mesh behind the capsule | Offset Root Bone, Steering, Slope Warping | **Experimental** nodes | Offset Root Bone has no largest error: set 20 to 30 cm and 45 to 60 degrees |
| Starts, stops by distance | Animation Locomotion Library | Beta, off | Clips need a distance curve |
| Reaching a target | Motion Warping | Beta, off | *Ignore Z Axis* is **on**; no speed limit |
| Movement | Character Movement | Shipping | Mover is experimental and being reworked |
| Rigs, procedural poses | Control Rig | No flag, on | Modules and physics in it are beta, dynamics and Locomotor experimental |
| Another body | IK Rig and Retargeter | No flag, on | The rest pose matched first |
| Physical reactions | Physics Control | No flag, off | |
| Cloth, hair | Chaos Cloth, Groom | No flag | Cards for hair far away and on weak platforms |
| Learned skin | ML Deformer | No flag, off | Heroes with training data only |
| Paired scenes | Contextual Animation | **Experimental** | Use Motion Warping instead |
| Many the same | Animation Sharing | No flag, on | |
| Crowds | Mass, AnimToTexture | **Experimental** | |
| Budget | Animation Budget Allocator | No flag, off | `a.Budget.Enabled` is 0 |
| Compression | ACL | The default | |
| Drafts from words | Kimodo plugin | **Experimental** | Licence of the model |

## The path for a small team

1. The third-person template, or one slice of Epic's Game Animation Sample, moved to your character. The sample shows features, not how to
   build a game, and it changes with each release.
2. Character Movement, one main Animation Blueprint, one post-process graph for corrections.
3. Idle, start, loop, stop, sharp turn and turn on the spot in a state machine. Motion Matching where you use the sample's clips or a set as
   good.
4. One interface of linked layers for weapons, as Lyra does.
5. Montages for actions, through the ability system where the game has one. Motion Warping for vaults and grips.
6. Foot placement near the camera, a physics asset, reactions by Physics Control, a ragdoll on death.
7. Budget, levels of detail, then tests and an asset check by script.

## Animation Blueprints

- **On the game thread after all?** Root motion from everything, a call that is not thread safe, a breakpoint, or the character selected for
  debugging in the editor. So time a build, never the selected character.
- Work of one state sits in its node's functions (*On Become Relevant*, *On Update*). Settled hot code moves to
  `NativeThreadSafeUpdateAnimation`.
- **State machines** take three transitions a frame, skip the first blend and **start over when they become relevant again**: switch that
  off where the state must last. Rules read one boolean worked out earlier.
- An inertial blend asked for without an Inertialization or Dead Blending node after it snaps. A cached pose used twice can lose the
  request: one node after the reuse.
- **Linked layers:** the main graph holds the structure; weapon graphs share one base and hold clips and numbers. Each linked instance
  costs. Montages play on the main instance: root motion from a linked one is not taken over.
- **Order:** movement, slot for the whole body, upper body, aim, hit reaction, warping, feet, hands, gaze, physics. Nodes that adjust bones
  run at every level of detail until *LOD Threshold* is set (-1 means always). The post-process graph has its own threshold.

## Montages and notifies

- Blends are 0.25 s by default: 0.05 to 0.1 s for the player's attacks.
- Montages in one slot group stop each other. Whole body and upper body sit in different groups if both may play.
- Handle *completed*, *blend out* **and** *interrupted*, and *cancelled* in the ability task. Interruption is a normal end.
- **A notify is *Queued* by default** and comes after the evaluation. Changing a section from a notify needs a *Branching Point*.
- Its weight limit is close to zero, so a clip at one percent still sends it: set 0.5 for footsteps. Clips that follow in a sync group send
  none. Motion Matching can send steps twice: use its filter.
- Notify objects are shared between characters: keep no data in them.
- **Hit windows:** a notify state marks the time, a component does the work. It sweeps the weapon's sockets from the last place to this one,
  with more samples in a long frame, and also ends with the montage.

## Movement without sliding, Motion Matching

- **In this order:** measure each clip's root speed and match the movement speeds; sync groups with left and right markers; distance
  matching for start, stop, turn and landing; stride warping for the rest; orientation warping between directions; foot placement last.
- Only markers that every clip in the group has count. Landing is driven by the distance to the ground.
- **One owner of the turn.** Orientation warping and a turning capsule together turn twice.
- **Motion Matching:** clips have root motion enabled, a schema holds the path ahead and the feet, a history node covers the matching node.
  - Defaults: blend 0.2 s, a pose not taken again for 0.3 s, a search in every update. For ordinary characters search every 0.05 to 0.1 s.
  - Few channels, few samples; a database for each state (idle, starts, loops, stops, turns, jumps). Those searched together share a
    normalization set.
  - The predicted path uses the same acceleration, friction and turning as the real movement: a wrong path gives a late character.
  - To answer at once, the Chooser forces the set of starts in the frame of the press.
  - It does not choose montages. Look with the Rewind Debugger, and find misses with `a.MotionMatch.CompareAgainstBruteForce`.
  - Epic has published no cost per character: measure.

## Warping, root motion, online

- Motion Warping needs root motion in the clip, a named window and a target of **exactly** that name; else nothing happens and little is
  said.
- **For vaults switch *Ignore Z Axis* off** and use a movement mode that may rise: walking and falling ignore the clip's height. Restore the
  mode on every way out. Set *Max Speed Clamp Ratio* to about 2, so a bad target throws nobody.
- 5.8 changed how a warp point turns the character: check older content.
- *Montages Only* is the mode for networked characters. Client and server do not compare which montage plays: your code or the ability
  system starts it on both.
- **Root Motion Sources** (constant, radial, move to, jump) suit dashes, leaps and knock-back, whose distance changes without a new clip.
- **What an unseen character and a server still do:**

| Option | Still runs | For |
|---|---|---|
| Always Tick Pose and Refresh Bones | Everything | Servers that trace against moving limbs. The default of a plain skeletal mesh |
| Always Tick Pose | The graph, not the bones | The default of a Character's mesh |
| Only Tick Montages and Refresh Bones When Playing Montages | Montage and bones | Weapon traces on the server |
| Only Tick Montages When Not Rendered | Montage and notifies | The usual choice in Fortnite |
| Only Tick Pose When Rendered | Nothing | Decoration |

  Without refreshed bones the sockets stand still. That is why a sword hits on a host that plays along and misses on a dedicated server.

## Rigs, retargeting, physics, faces

- A Control Rig at run time holds only the bones it uses, solves forward only, and has a limit by level of detail. For feet and hands a
  two-bone solver is cheaper and calmer than Full Body IK.
- **Retargeting:** two IK Rigs, chains, pelvis, matched rest poses, then the steps from top to bottom. 5.8 split the leg into leg and foot:
  check older ones. For shipped characters bake the clips to the target skeleton.
- Keep Epic's bone names, target bones included (`ik_foot_root`, `ik_hand_gun` and the rest), where Epic's clips are to fit.
- **Ragdoll:** capsule collision off, mesh profile, simulate from the pelvis, hand over the speed. To get up: store the pose, move the
  capsule to the pelvis, front or back, blend. Online only the root is sent.
- Cloth and springs reset on a teleport. Cloth does not run on dedicated servers.
- Helper graphs for shapes cost: 1.4 ms for one MetaHuman on a PlayStation 5, 0.4 ms in RigLogic. Epic's speakers let most console games
  begin MetaHumans at level of detail 2.
- **First person:** the engine draws arms and weapon with a field of view of their own (*First Person* on them, *World Space Representation*
  on the body others see).
- **From Sequencer to play:** end near the first pose of play, choose *Restore* or *Keep State* on purpose, stop the sequence before control
  returns.

## Crowds and cost

- Near: full graph. Middle: light graph within the budget, shared poses. Far: instances with baked poses.
- **Budget:** the mesh component is `USkeletalMeshComponentBudgeted`, `a.Budget.Enabled 1`, a significance for each. It aims at 1.0 ms by
  default. `a.Budget.Debug.Enabled 1` shows it.
- **Update rate by size on screen**, where the budget is not used: off until `bEnableUpdateRateOptimizations` is set on the mesh. Full above
  a Screen Size (as in the LOD settings) of about 0.98, every second frame above about 0.69, then every third. The source's thresholds, 0.24
  and 0.12, are squared screen radii.
- Fixed bounds save time; too small ones make limbs vanish at the edge of the screen.
- Merge a character's parts in the editor, or let them follow one leader pose.
- Skinned Nanite has no morph targets.
- Unused curves cost in every blend: delete them. Raise ACL's measuring distance for giants and long weapons.

## Import, names, tools for agents

- FBX goes through Interchange. Set the sample rate to 30 or 60 yourself, and switch on *Do Not Import Curve With Zero*.
- **Blender:** an armature object named `Armature` at the top of the file is dropped on import; under another name it becomes an extra root
  bone. Choose once.
- Root motion is off in each clip until switched on. Animation modifiers (motion extraction, footsteps, markers) are applied by script, so
  an import repeats them.
- Names from Epic's list: `SK_` mesh, `SKEL_` skeleton, `PHYS_`, `ABP_`, `AM_` montage, `AS_` sequence, `BS_` blend space. Its own templates
  stray from it: choose, write down, check by script.
- **For agents:** `unreal.AnimationLibrary` in Python reads poses, notifies, markers, curves and flags, enough to measure sliding and loops.
  The toolsets for graphs, the Rewind Debugger and captures are experimental. In the graph toolset, a state left out of the text is
  **deleted**, and a property left out returns to its default: commit before each write. The capture toolset records 15 frames a second by
  default: set 60 to judge motion.

## Evidence for how it looks

The page on visual acceptance says what has to be seen. Here is how Unreal gives it; the names were read in the source of 5.9.0, not run.

- **The final pose** is there when `OnBoneTransformsFinalized` fires (`RegisterOnBoneTransformsFinalizedDelegate`): after the Animation
  Blueprint, the post-process graph and physics. Sockets and attached items are read then, not from the sequence.
- **Fingers against the item:** skinned points from `USkeletalMeshComponent::ComputeSkinnedPositions`, grouped by finger, against the
  collision of the part to be held. `GetClosestPointOnPhysicsAsset` answers for the nearest body of the whole mesh, so one fingertip
  satisfies it.
- **Turn of the wrist:** `FQuat::ToSwingTwist` or `GetTwistAngle` on the hand's rotation relative to the lower arm, about the arm bone's
  length. Read that axis from the skeleton: left and right may point opposite ways.
- **The item that is carried in play** comes from the character's class and its state, not from the preview mesh of the skeleton asset.
- **Palm behind the item:** hide the item's component for a second picture of the same frame (`SetVisibility`); the pose must not change, so
  do not detach or unequip it. An item with a skeleton may stop updating while it is not drawn, and hands that follow its bones with it:
  compare the hand's transforms in both pictures.
- **Feet:** a camera actor placed in the level. The character's own camera and a camera on a socket both follow.
- **Every frame:** the fixed step and the picture for each frame from the capture commands, one name for the picture and the row of numbers.

## The audit

With the audit of the general page:

| Check | Evidence | Passes when |
|---|---|---|
| Event Graph and threads | The graph; an Insights capture of a build | Empty; no graph updates on the game thread |
| Root motion | Class defaults | Montages Only where networked |
| Inertial nodes | Each machine and slot that asks | One after it |
| Notifies that change sections | A script's list | Branching Point, or code |
| Footsteps | Weight limit, follower clips | About 0.5, once for each step |
| Ends of montages | The code | Completed, interrupted, cancelled |
| Unseen and server | The option for each class; a dedicated server | The same hits as on a host |
| Network | 100 to 150 ms with 2 percent loss, three views | No jump, no doubled montage |
| Warping | Names, height, speed limit | They match; a vault lands within 5 cm |
| Motion Matching | Tags, normalization, comparison with the full search | No wrong clip anybody sees |
| How it looks | The section above, in the record of the visual acceptance | Accepted there. No row of this table replaces it |
| Cost | `stat anim`, the budget's view, at the largest number | On target |
| Spawning | The first three frames | No rest pose |
| Levels of detail | Thresholds of adjusting nodes and the post-process graph | Set |
| Experimental parts | Enabled plugins against the table above | An owner and a way out for each |
| After an upgrade | Retargeting, warping, physics and cloth beside old recordings | The same, or accepted |

## Common faults

| Seen | Cause | Fix |
|---|---|---|
| The montage plays, the character stays | Root motion off in the clip, or a linked instance | Switch it on; the main instance |
| The montage does nothing | Slot node missing, or another slot or skeleton | Add it after the movement |
| The vault stops at the wall's top | Height ignored by the warp or by walking | Height on, another movement mode |
| Swords miss on a dedicated server | Bones not refreshed | The option above |
| Feet pump on slopes | Two solvers | One |
| Motion Matching flickers | Clips that cover the same, a weak wish to continue | Remove doubles, favor the running clip more |
| Late starts | One database for everything | The Chooser forces the starts |
| Slower only while you look | The debugged character runs on the game thread | Clear the debug object |
| A new skeleton with each import | The armature's name, extra bones | Repair the source file |
| Cloth explodes | A teleport without reset | Reset |

## Live pages worth reading

| For | Page |
|---|---|
| Speed, and what Fortnite does | [Epic, Performance Tips and Tricks: Animation](https://dev.epicgames.com/community/learning/knowledge-base/xBZp/unreal-engine-performance-tips-tricks-animation) and [Animation Optimization](https://dev.epicgames.com/documentation/unreal-engine/animation-optimization-in-unreal-engine) |
| Motion Matching | [Epic, Motion Matching](https://dev.epicgames.com/documentation/unreal-engine/motion-matching-in-unreal-engine) and the [Game Animation Sample](https://dev.epicgames.com/documentation/unreal-engine/game-animation-sample-project-in-unreal-engine) |
| Layers and warping in a finished sample | [Epic, Animation in Lyra](https://dev.epicgames.com/documentation/unreal-engine/animation-in-lyra-sample-game-in-unreal-engine) |
| Notifies | [Epic, Animation Notifies](https://dev.epicgames.com/documentation/unreal-engine/animation-notifies-in-unreal-engine) |
| Clips in step | [Epic, Sync Groups](https://dev.epicgames.com/documentation/unreal-engine/animation-sync-groups-in-unreal-engine) |
| Targets | [Epic, Motion Warping](https://dev.epicgames.com/documentation/unreal-engine/motion-warping-in-unreal-engine) |
| Root motion and online moves | Epic, [Root Motion](https://dev.epicgames.com/documentation/unreal-engine/root-motion-in-unreal-engine), [Networked Movement Abilities](https://dev.epicgames.com/community/learning/tutorials/ywD1/unreal-engine-best-practices-for-networked-movement-abilities-cmc) and [Replicated Movement](https://dev.epicgames.com/community/learning/knowledge-base/15El/unreal-engine-a-holistic-look-at-replicated-movement) |
| Another body | [Epic, IK Rig Retargeting](https://dev.epicgames.com/documentation/unreal-engine/ik-rig-animation-retargeting-in-unreal-engine) |
| Finding faults | [Epic, Animation Rewind Debugger](https://dev.epicgames.com/documentation/unreal-engine/animation-rewind-debugger-in-unreal-engine) |
| Is the new framework ready? | [Epic, UAF questions and answers](https://dev.epicgames.com/community/learning/knowledge-base/nWWx/unreal-engine-unreal-animation-framework-uaf-faq) |
| What changed | Release notes of [5.9](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-9-release-notes) and [5.8](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-8-release-notes?application_version=5.8) |
| Names | [Epic, Asset Naming Conventions](https://dev.epicgames.com/documentation/unreal-engine/recommended-asset-naming-conventions-in-unreal-engine-projects) |
