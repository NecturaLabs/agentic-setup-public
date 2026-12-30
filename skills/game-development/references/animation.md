# Animation of characters, creatures and things that move

For any engine, in 2D and 3D: players, enemies, animals, crowds, weapons, doors, machines. Read the matching parts before a character is
rigged, animated, generated or wired up, and use the audit at the end on what exists. Where a game or a study is named, the number is
theirs, read on 2026-12-30. Every other number is a starting point to tune. Unreal has a page of its own.

## Contents

- Ten rules
- Timing: response, tells, impact, weight
- Rigs and skeletons
- Making clips: sources, generated motion, cleanup, export
- What each kind of character needs
- Playing clips: structure, transitions, foot contact, aim, ragdolls
- Gameplay and animation: who decides
- Online
- 2D
- Cost
- Judging motion you cannot feel: captures and measurements
- The audit
- Common faults
- Live pages worth reading

## Ten rules

1. **The player's character answers at once.** Weight is shown after contact, in follow-through and recovery, never as a delay before it.
2. **An enemy's first attack warns for longer than a person needs to react.** One simple cue with one answer already takes about 0.3 s;
   every further option or attacker adds to it.
3. **One system owns the position, another may own the pose.** Decide for each move whether code or the clip leads, and write it down.
4. **Nothing in the rules waits for a clip to finish or for an event inside it.** Blends, skipped frames and characters off screen lose
   both.
5. **Contact frames are right**: feet, hands, weapon and hit, even where everything between is cheap.
6. **Rough and playable first, tuned in the game, polished last.** Polish on the wrong timing is thrown away.
7. **Blend from the pose and speed the player just saw**, not from where the last clip should have been.
8. **Match the clip to the speed at the source**: the right clip, then a small change of play rate, then a longer or shorter stride, then
   locked feet. Locking feet is the last repair, not the first.
9. **Hold strong poses long and cross between them fast.** Even spacing looks weightless.
10. **Judge from the gameplay camera at full speed, and from the side in slow motion.** Measure sliding feet and jumps between poses.

## Timing: response, tells, impact, weight

Every action has wind-up, contact and recovery. The player's has a short wind-up; an enemy's has a long one, because it is the warning.

| What | Start from |
|---|---|
| First visible change after a press | The next frame drawn, at most 0.03 s |
| Player, light attack: press to hit | 0.07 to 0.13 s. In Skullgirls a whole weak attack needs only five or six drawings, each held as long as it needs; fast attacks in Ghost of Tsushima stay under 0.25 s |
| Player, heavy attack: press to hit | 0.17 to 0.4 s |
| Enemy, first attack: clear tell to hit | 0.5 to 0.8 s for a light blow from one threat, 0.8 to 1.2 s for a heavy one, 1 s or more when it cannot be blocked or comes from off screen; more in a group or with several answers |
| Enemy, later hits of a string | May be under 0.3 s: the player follows a rhythm instead of reacting |
| Blend into an action | 0.05 to 0.15 s for the player, 0.15 to 0.3 s for others; several times longer for a giant |
| Press remembered before it is allowed | 0.1 to 0.15 s |
| Freeze on a hit | 0.05 to 0.08 s light, 0.1 to 0.2 s heavy, both bodies |

- **No room for a wind-up?** Jump to the pose of contact and let torso, cloth, hair and weapon arrive late.
- One **smear** frame directly before contact, one frame of **overshoot** past the pose of impact, then settle. Overshoot suits hits, not
  swings that pass through.
- **Returning to idle** is a stage of its own that any press ends. Easing slowly out of idle feels like input delay.
- **Taking frames out** usually helps more than adding them.
- **When a move may be cut short** is data of the move, not the end of its clip: dodge or block ends wind-up and late recovery, never the
  contact; the next attack is accepted early and starts after the contact; walking ends the last third of the recovery.
- A move that is cut short takes its hit volume, trail, sound, camera effect and movement lock with it. Tie that to leaving the state.
- **Tells** differ in outline and in rhythm. Check them as a black shape on the real background at the real distance: the fist is outside
  the body. Where two attacks begin alike, the part that differs is still long enough to react to. Every tell has a sound as well.
- **Hits** answer in layers: a flinch on the struck side at once, then a clip for the direction, then a stagger or fall. Small hits flinch
  without interrupting, so damage always shows and nobody is locked for ever.
- **Weight** comes from the hips: they drop before a push and press down after a landing, head and arms follow late.
- **Jumps:** time in the air is 2 × √(2 × height ÷ gravity). One metre takes 0.9 s at 9.81 m/s². For 0.55 s raise gravity to about 26 and
  pose for it; a 0.9 s clip played faster looks wrong. A study found that people notice too little gravity sooner than too much.
- **Idle** is one breath of 2 to 6 s with a rare small action, begun at a random point in each copy, and left on any frame.
- Tails, straps and hair follow late and never hide the main pose.

## Rigs and skeletons

- **One exported skeleton per family of bodies**, with fixed names and one root at ground level between the feet, without scale. The root
  carries only travel and facing; the pelvis carries the body. Bobbing on the root breaks everything built on it.
- **The animator's rig is not the exported skeleton.** Controls and constraints stay in the source file. Deforming, twist, target and
  attachment bones go out.
- **Units and axes are written down once.** glTF is in metres with Y up and Z forward; Unreal is in centimetres with Z up. A root scaled by
  100 looks right until something is attached to it.
- No negative or uneven scale anywhere in the skeleton. Mirror by turning bones.
- **Weights:** four bones a vertex is the portable limit. Shoulders, hips and faces gain from eight where platform and engine allow it. What
  is over the limit is dropped, which shows as a crack or a lump.
- **Bones follow the body that is there.** Three fingers and a thumb get four chains, also under a skeleton made for five: the spare chain
  moves no skin, and no finger is shared by two. Trace each finger's cross-sections: the bone runs through their middle. After any change to
  weights or joints, look at the whole hand again and fit every grip anew.
- **Twist bones**, about two for each forearm, upper arm and thigh, driven by the joint and not by keys. Shoulders above 90 degrees and
  elbows or knees beyond 100 need a helper bone or shape.
- **Target and attachment bones** are keyed or baked in every clip or in none. A mixture makes hands jump.
- **Faces:** bones for jaw and eyes, shapes for lips and brows. Fifteen mouth shapes are a common set for speech.
- **Moving clips to another body:** line up the two rest poses first, map chains and not single bones, scale the pelvis's travel by leg
  length, then put feet and hands back on their contacts. Shoulders, wide bodies and held things need a pass by hand.
- **Creatures:** three or more spine bones for anything that gallops; the same chain in every leg, also where the knee seems to bend back;
  neck and tail as chains that lag.

| Body | Bones | Weights |
|---|---|---|
| Hero on PC or console | 120 to 250, plus the face | 8 |
| Ordinary enemy or companion | 60 to 110 | 4 to 8 |
| Phone, web, standalone headset | 40 to 75 | 4, far away 2 |
| Crowd | 20 to 40, no fingers or face | 2 to 4 |
| Door, prop, weapon | 1 to 15 | 1 |

**Prove it** with one test clip, played in the engine on the nearest three levels of detail: squat, reach up, arms crossed, hip bent past
100 degrees, full fist. Look for lost volume, twisted wrists, a collapsed armpit, armor cutting in. All fingers bend at once: one bent
alone, its neighbors at rest, hides skin that is pulled from both.

## Making clips

### Where they come from

| Source | Good for | Watch |
|---|---|---|
| Keys by hand | Fights, creatures, stylized work, strict timing | Slow for large realistic sets |
| A few key poses plus code | Small teams. Overgrowth moves its rabbits with 13 key poses, driven by distance and springs | Somebody owns the code |
| Motion capture | Realistic movement, large sets | Contacts, cleanup, the actor's size |
| Capture from video | Reference, gestures, background people | Depth, hidden limbs, feet |
| Generated from words | Drafts and background people | See below |
| Libraries | Prototypes, and release where the licence allows | Mixed styles and skeletons |

### Generated motion, as of December 2026

- **Usable as a draft:** people walking, gesturing, dancing, simple fighting. **Not ready:** animals, people touching each other, things in
  hands, seamless loops, exact timing. The makers name sliding feet and ignored prompts themselves.
- **Read the licence of the exact model.** NVIDIA calls its Kimodo model for the SOMA skeleton ready for commercial use. Tencent's HY-Motion
  1.0 excludes the European Union, the United Kingdom and South Korea, which rules it out for a game sold worldwide. Tools that put out the
  SMPL body need a commercial agreement for it.
- Mixamo's clips may be part of a game but not handed on as files, nor used to train a model. That rests on a forum answer from 2022: read
  Adobe's current terms.
- It passes the same checks as captured motion: contacts, slide, jumps, loop, root, timing. Keep model, version, prompt and licence beside
  the clip.

### Cleanup, in this order

1. Scale, frame rate and root. 2. Mark the contacts. 3. Take out spikes and jitter without smoothing the contacts. 4. Lock feet and hands
to the marks. 5. Time it to the table of the design. 6. Push the key poses. 7. Start and end on the shared poses. 8. Loop. 9. Bake to the
exported skeleton.

- Mark contacts by the **speed of the toe**: slower than a limit between 0.1 and 0.5 m/s, with flicker of a few frames filtered out. At 30
  samples a second a running foot touches for one or two of them, so keep the source at 60 and save space by compression.
- **A loop** meets itself in position and in speed. Decide once whether the last frame repeats the first; the wrong choice is a hitch in
  each round. All gaits start on the same foot at the same point of the stride.
- **Write the clip's own speed into its data.** People in one capture ran at 4 m/s forward, 3 sideways and 2 backward, and walked at 1.75,
  1.5 and 1.25. A character that moves at 6 needs a clip made for 6.
- **Additive clips** (breathing, recoil, flinch, lean, aim) store the difference from one named pose, which stays in the file. The wrong
  pose is why a body leans afterward. No travel in them.

### Export

Blender's FBX exporter is set wrong for most games. These are its defaults against what to use:

| Setting | Default | Use | Else |
|---|---|---|---|
| Add Leaf Bones | on | off | Extra bones change the skeleton |
| Only Deform Bones | off | on, with the target bones marked | Control bones arrive in the engine |
| NLA Strips, All Actions | on | off, one clip a file | Unexpected or mixed clips |
| Simplify | 1.0 | 0 | Keys vanish and contacts swim |
| Scale | – | 1.0 on the armature, units settled in one place | A root scaled by 100 or 0.01 |

One skeleton file for every clip, unique bone names, one root, a whole number for the frame rate. In glTF test that the importer reads the
second set of weights and cubic curves.

**Names and list.** `A_Guard_Sword_AttackHeavy_F_01`: character, set, action, direction, variant, with Start, Loop and End for stages. Keep
a list that a script can read: clip, trigger, length, who moves the body, loop, when it may be cut, hit window, contacts, source, licence.

## What each kind of character needs

The least before it looks finished:

| Kind | Clips |
|---|---|
| Player, third person | Idle with 2 small actions; walk, run and sprint in the directions the game uses; start, stop, turn on the spot, sharp turn; jump, rise, fall, light and heavy landing; each action in three stages; hit from 4 sides, stagger, knockdown, get up from front and back, 2 deaths; use at 3 heights |
| Player, first person | Draw, idle, move, sprint, fire, empty, reload half and full, strike, use, lower at a wall. The others see a separate full body |
| Enemy | Idle, notice, fighting idle, walk and run, 2 to 4 attacks each with its own tell, flinch, stagger, 2 deaths, get up |
| Creature | Its gaits with the steps between them, turning while moving, an attack for each range, rest, alert, hit, death |
| Crowd | 3 idles, 2 walks, a run, a panic, a reaction, all begun at different points |
| Door, chest, lever | Open, close, locked, blocked, and turning back halfway |
| Machine | Start, loop by speed, stop, damaged |

- **Four legs:** a walk has four beats, a trot moves diagonal pairs, a gallop gathers in the air. Pass through trot or canter between walk
  and gallop. Turning on the spot always needs steps.
- **Many legs:** groups take turns, a foot steps when it is too far from its place, neighbors never lift together, the body follows the
  feet.
- **Riders** follow the saddle, and their hands the reins, in the mount's rhythm. **Wings** glide down, beat to climb and brake.
- **Machines** need a cause: start, load, play in the joints, stop. Wheels turn by distance ÷ radius. A door is a number from 0 to 1 that
  code moves, not a skeleton.
- **Weapon in first person:** the strongest shape on the first frame of a shot, a short settle, the reticle never covered, the view hardly
  turned. Overwatch draws arms with a field of view of their own, so the player's setting does not spoil the pose.
- **Faces:** blink every 2 to 6 s and on large turns of the gaze; close the lips fully on M, B and P; clear every shape when a line is cut.

## Playing clips

**Take the smallest structure that works:**

| Need | Use | Move on when |
|---|---|---|
| A few clear states | A state machine | More than about ten states, or transitions cross |
| Speed and direction | A blend space of clips in step | The poses at its corners are too different |
| Other upper body | A layer masked from the spine up | The hips must take part: use whole-body clips |
| Aim | Additive poses by angle | Beyond about 90 degrees: turn the feet |
| A large realistic set | Motion matching | See below |

- **Transitions.** A crossfade plays both sides; when ten players change at once, it costs twenty. *Inertialization* plays only the new clip
  and lets the difference fade: cheap and quick, but it can overshoot. *Dead blending* continues the old motion for a moment and fades
  across; it stays between the poses but drifts in long blends. Test each on fast, opposite moves.
- Never blend across a large change of facing, or between clips that lead with different feet: step in between, or keep them in step.
- After a teleport, respawn, change of mesh or of level of detail, clear history, springs and cloth.
- **In step:** mark left and right footfalls in every gait and blend by the point in the stride, not by seconds. Play rate is real speed ÷
  the clip's speed; stay within 0.85 to 1.15 for realistic bodies and 0.7 to 1.4 for stylized or small ones.
- **Motion matching** picks the best next pose from a large set. It wants clean contacts, starts, stops, turns and strafes in short takes,
  and somebody who tunes it. In one published comparison a movement set took 52 MB, 90 µs for a search and about 9 µs a frame on average;
  the learned version 5 MB and about 200 µs a frame. It suits realistic, varied movement. For snappy, stylized or 2D games, or with fewer
  than about 50 good clips, a blend space with good starts and stops wins. It does not make a character quick to answer.

**Who moves the body:**

| | Good at | Costs |
|---|---|---|
| Code leads, clip in place | Quick, exact, simple online. The player's movement | Feet slide unless speeds match |
| The clip leads (root motion) | True weight. Attacks that travel, climbing, takedowns, large bodies | Slower answers, harder online |
| Both, the picture pulled toward the body | A compromise | Limit the pull to half the character's own speed, or a standing one glides |

- **Bending travel to a target** (motion warping): between 0.7 and 1.4 times the clip's own distance and up to 45 degrees, before contact
  and never under a planted foot. Beyond that another clip is needed.
- **Starts, stops and landings** choose the moment in the clip by the distance left, not by the clock.
- **Two bodies in one move** share one origin at the point of contact and one clock. Shadow of War sets every orc to one fixed size for it.
  Check the space first, and decide what both do when one is killed or taken away. The Last of Us plays many hits as separate clips for
  attacker and victim and keeps true pairs for grips.

**Fitting the pose to the world.** Order: pelvis, feet, spine and gaze, hands, fingers. Hands come last, since the spine moves the weapon.

- Lock the **toe**, not the heel. Never stretch the leg further than the clip does. Lower the hips only as far as the lower foot needs on a
  slope or step; lowering them to hide a reach that is too long bends the legs in every step.
- One hand is led by the weapon, the other follows and is let go for reloading.
- Gaze is shared by eyes, head, neck and chest, at most about 70 degrees to the side, eased over 0.2 to 0.4 s, and let go behind the back.
- Bad foot placement looks worse than a little sliding: switch it off where it does not help.
- **Springs** for tails and straps do not depend on the frame rate, limit their step, and reset on a teleport.

**Ragdolls.** A short clip for the direction first, then a body whose joints still pull toward a pose, then limp, as in Uncharted 4.
Hand over the speed of the last two poses and the hit. Joints have limits, neighbors do not collide, and a body is at most about ten times
as heavy as its neighbor. To get up: front or back by the pelvis, move the character there, check for room, blend from the pose as it lies.

## Gameplay and animation: who decides

- **Gameplay decides what and when; animation decides how it looks** and reports contacts. For each move write down who owns position, turn,
  timing, end and interruption.
- **Hit windows are gameplay data** in seconds, and the clip is fitted to them. Test the path of the weapon between two poses, not the pose:
  a window of 0.05 s is a single frame at 20 frames a second. One hit for each target and swing.
- **Events in clips are for effects**: steps, trails, sounds. They get skipped by a jump in time, doubled in a blend of two clips, lost at
  low weight, off screen or on a server, and fired after an interruption. What matters runs on a timer or state that surely ends.
- Footsteps come from the clip with the most weight, with a short lock against repeats.
- **Pause and slow motion:** choose for every clip whether it follows game time or real time. Nothing fires twice at speed 0.
- **Replays and rollback** never read the blended pose. They run on fixed steps with recorded movement.

## Online

- Send **the move and when it began**, not poses: move, start tick, speed, target, random seed. Each machine rebuilds the pose.
- The owner plays at once, others see it later. When the server refuses, blend out quickly and give movement back.
- Travel that a clip leads runs inside the predicted movement on both sides. A clip played beside it causes corrections.
- **Poses on the server** only where limbs are hit. VALORANT animates there every fourth frame and blends stored poses when a shot is
  checked: 75 percent saved.
- Freeze on a hit is a picture only, unless the simulation knows about it.
- Look at it from the owner, from another player and from the server, at 100 to 150 ms with loss.

## 2D

| | Frame by frame | Bones |
|---|---|---|
| Strong at | Expression, pixels, any shape | Many outfits, blending, small data |
| Costs | Each direction, outfit and weapon again | Rigging; can look like paper cut-outs |

- **Uneven holds beat an even rate.** Start from idle 0.3 to 0.5 s a drawing, walk 0.1 to 0.15, run 0.06 to 0.1, impact 0.12 to 0.2, and
  tune.
- **Pixels:** one size of pixel in the whole game, no turning or scaling of finished sprites in a strict style, drawn at whole pixels while
  the simulation keeps fractions.
- **One pivot** on the ground between the feet, the same in every sheet. A character that twitches when its clip changes has two.
- Sheets have 2 pixels between frames with the edges extended.
- Mirroring moves the sword to the other hand and turns the light: accept it knowingly.
- Dead Cells draws from simple 3D figures, rendered about 50 pixels tall without smoothing. New timing is cheap that way.
- With bones in 2D, clipping and changes of page or blend mode cost most. Detach hidden parts instead of making them clear.

## Cost

- **Measured:** The Witcher 4's demo moves over 300 full characters at 60 frames a second on a PlayStation 5 with about 52 ms of processor
  time a frame, spread over 12 threads: 0.06 to 0.12 ms for the cheapest, about 1.6 ms for the best. That ran on Unreal's new, still
  experimental animation framework; do not expect it from Animation Blueprints. A hundred ordinary characters took 4 to 5 ms in one of
  Epic's talks.
- **Start from** 2 to 3 ms on the main thread for all characters at 60 frames a second, and measure with the largest crowd the game can
  have.
- **Save in this order:** still things do not animate; fewer updates for small and unimportant ones; fewer bones far away (fingers, face,
  twist); no foot placement, cloth or helpers there; one pose shared by many; poses baked into textures for true crowds.
- Characters off screen may stop drawing poses, never stop playing by the rules.
- **Compression** is judged at the end of the chain: fingertip, sword point, foot. The open ACL codec made 4,276 MB of Paragon's clips 184
  MB; Unreal's automatic choice, at that time, 392 MB. The Last of Us kept most clips at 10 samples a second.
- Zoom at far characters through a scope: that is where saved updates show.

## Judging motion you cannot feel

Stills do not prove feel. Say what you could not judge, and give the user the clip.

**Record the game, not the clip.** A source clip hides every fault that blending, foot placement and physics add at run time.

1. **Play with real input:** starts, stops, all eight directions, quick reversals at several rhythms, moves cut off halfway, jump and
   landing, aim swept slowly and fast through its whole range, firing and reloading. Repeat with other body proportions and at a low, a
   normal and a high frame rate, with the same input in seconds.
2. **Capture** with a fixed step at 60 a second, no motion blur, on a grey floor with a 10 cm grid and contact shadows. Let the animation
   run a moment before the first frame, above all without a window. Three passes: the gameplay camera at full speed, the side and the front
   at a quarter.
3. **Store the final pose of every step**, after blending, foot placement, physics and attached things: frame number, time, input, state,
   camera, root, joints, visible props. Check that each picture has its pose, none dropped, doubled or blended, and that the move really
   happened. Compare one take without the recorder: some capture paths disturb the pose.
4. **For a close look, replay exactly that performance in Blender:** the skinned mesh and rig, with the recorded transforms of every bone
   and prop baked on at the recorded rate. Set the frame rate again after the last import, since an importer may change it, then save,
   reopen and compare rate, joints and the item's tip with the engine's numbers before trusting it.
5. **Views:** slightly raised three-quarter without perspective, plain clay, props in another color, no background, the whole figure large.
   Then orbit **the same frame**: front and back for stance and knees, both sides for weight, elbows and reach, palms, soles and the far
   side of props. The camera is fixed to the world: one that follows a bone hides bobbing and sliding.
6. **Sheets:** every frame, since a fault of one frame hides between samples (every fourth of a loop only for a first look), with number and
   state; the paths of toes, hands, weapon tip and pelvis; the key poses in black at the size of play; under them a timeline of state, clip,
   weight, speed, events and hit window.
7. **Look at every step.** Rank the peaks from the table below and view both sides of each, then the parts nothing flagged, at full speed,
   slowly and step by step. Write down what a frame shows before judging it: contacts, hips, spine, hands, face, trailing parts, and repair
   in that order.
8. **A clean table never overrules an awkward pose.** What looks wrong is an open fault, and the check that missed it is another. Keep a few
   takes known to be bad, and see that the audit still finds them. Keep the original frames and the same frames before and after a repair.
9. Somebody who did not make it names the action from the recording. A wrong answer is a fault.
10. **The table below never accepts a look.** The page on visual acceptance does, with a record, a blind judge and a known failure among the
    pictures.

**Measure**, on every frame and on the final pose. A minimum, an average or two endpoints pass while one part is plainly wrong, so report the
worst value for each finger, side and frame:

| What | How | Flag |
|---|---|---|
| Sliding foot | Path of the toe over the ground while the source clip says it stands | Over 20 mm a step for a hero, 50 mm for others, 10 mm sideways. In a study people saw about 21 mm forward on a marked floor and 84 mm on a plain one, and far less sideways |
| Jump between poses | Position now − 2 × last + the one before, for each main bone | Over 3 cm at 60 a second, outside marked hits |
| Turn between poses | Angle between two frames for pelvis, spine, head | Over 20 degrees at 60 a second, outside marked snaps |
| Out and back | A joint that leaves and returns within three frames | Any, outside marked hits |
| Hand on a prop | Each finger pad, the thumb and the palm by itself, skin against the part of the prop meant for it at this stage; never the nearest point of the hand to the nearest point of anything | Any that should hold is over 1 cm away for a hero, or inside it; no two patches that press from opposite sides of the bar, measured in the bar's own frame. A rigid hand: the handle outside its cup |
| Turn of the wrist | The hand's rotation relative to the forearm, split into swing and twist about the forearm's axis, against the rest pose | Twist the design does not allow. A straight line from elbow to knuckles says nothing about it |
| Skin | Length of each edge in the pose ÷ in the rest pose, over the whole hand, wrist, knee | Single edges that grow or shrink far more than their neighbors; both directions count |
| Item against ground and body | The whole item, muzzle and stock included, swept between frames | Any overlap the action does not ask for |
| Body against itself | Forearm, elbow, hand and item against head, torso and legs, every frame | Any overlap deeper than clothing gives |
| Limits for the action | Hand height, elbow and shoulder angles against a range written for this move, not the joint's anatomy | Outside it, such as a reload above the head |
| Stretched leg | Hip to ankle ÷ (thigh + shin) | Over 0.98 where the source clip has less |
| Feet and ground | Lowest point of a standing foot | More than 1 cm below or 2 cm above |
| Speed | Clip's speed against real speed | More than 10 percent apart |
| Answer | Frames from the press to the first bone that turns 2 degrees | More than 2 at 60 a second |
| Loop seam | Last pose against first, position and speed | Over 0.5 cm or 1 degree |

## The audit

`SKILL.md` has the steps, under "To audit". The results go under *Animation*.

| Check | Evidence | Passes when |
|---|---|---|
| Answer to input | Capture with the presses shown | First change within 2 frames at 60; contact within the time of its class |
| Enemy tells | Frames from the unique pose to the hit; outline sheet | At least 0.5 s for a first attack, and named rightly by a fresh viewer |
| Cutting moves short | A test that interrupts every move at every frame | No stuck state, no hit volume, trail or sound left |
| Sliding, jumps, seams | The measurements above on walk, run, start, stop, turn, each transition | Nothing flagged without a reason |
| Who owns the body | The list of moves | One owner of position and turn at any time |
| Hits at a low rate | The same swing at 20, 30, 60 and 120 frames a second | The same targets |
| Events | Log at 20 frames a second and with interruptions | No rule lost, no effect doubled |
| Off screen, and on a server | Camera away; no drawing | The same result |
| Online | Three views at 120 ms with loss | No jump on an accepted move |
| Skeletons | Script against the master skeleton | The same bones, one root, no scale |
| First frames | The first five after a spawn and a change of mesh | No rest pose with arms spread |
| Crowds | Largest number, timed; the group on video | Within budget, nobody in step |
| How it looks | `scripts/acceptance.py check` on the record of each move, apart from every row above | Exit 0: every view seen, no fault open, the judge found the known failure |
| Coverage | The list against the game's states | Every state has a clip, or a named stand-in |
| Comfort | The settings | Sway, bob and shake can be reduced; no tell is only a small change of pose |
| Licences | The list | Filled in, and valid wherever the game is sold |

## Common faults

| It looks or feels | Cause | Fix |
|---|---|---|
| Slow to answer at a good frame rate | Wind-up on the player's move, a slow way out of idle, a long blend | Start near the contact pose, blend 0.05 to 0.1 s |
| An attack that never ends | It waits for an event | End by the state's timer |
| Floating | Too little gravity, even spacing, no press on landing | Gravity and poses together |
| Skating | Speeds differ, clips out of step, warping over a planted foot | Clip, step, rate, stride, then lock |
| Feet crossing in a blend | Gaits begin on different feet | A common start, blending by the stride |
| A lean that stays | Additive clip from the wrong pose | Rebuild it from the named pose |
| Hands floating beside the weapon | Hands solved before the spine, or target bones missing in some clips | Hands last, bake targets in all |
| A hand that "touches" and holds nothing | The check took the nearest point of the whole hand | Targets and a check for each finger and the thumb |
| A wrist like a wrapped sweet, a gap at the cuff | The turn sits in the wrist alone, or the target's axis is half a round off | Correct the target's axis, share the turn with the twist bones |
| An item through the ground or the head for a moment | Only first and last pose were looked at | Another path between them, every frame checked |
| Both sides posed the same | Copied keys | One side 2 to 4 frames later |
| A hitch in every round | Doubled last frame | Trim it |
| Two steps for one | Both clips of a blend send the event | The heavier clip only |
| Knees bent all the time | Hips lowered to save the reach | Limit the reach to the clip's |
| A ragdoll that explodes | Overlapping bodies, uneven masses, a large step | Limits, masses, filter, smaller steps |
| A marching crowd | One clip, one start | Random start, speeds of 0.95 to 1.05, more clips |
| Drunk generated motion | No contacts, drifting root | The cleanup, in order |

## Live pages worth reading

| For | Page |
|---|---|
| Strong poses, smears, taking frames out | [Skullgirls: Making Fluid and Powerful Animations](https://www.youtube.com/watch?v=Mw0h9WmBlsw) (talk) |
| Tells and reaction times | [Sucker Punch, Melee Combat in Ghost of Tsushima](https://www.youtube.com/watch?v=1ih5BxnJu2I) (talk) |
| Whether code or the clip leads, with code | [Daniel Holden, Code vs Data Driven Displacement](https://theorangeduck.com/page/code-vs-data-driven-displacement) |
| Contacts and locked feet, with code | [Daniel Holden, Inverse Kinematics and Foot Locking](https://theorangeduck.com/page/inverse-kinematics-foot-locking) |
| Transitions | [Inertialization in Gears of War](https://www.youtube.com/watch?v=BYyv4KTegJI) (talk) and [Dead Blending](https://theorangeduck.com/page/dead-blending) |
| Motion matching and capturing for it | [Ubisoft, The Future of Games Animation](https://www.youtube.com/watch?v=KSTn3ePDt50) (talk) and [Learned Motion Matching](https://theorangeduck.com/page/learned-motion-matching) |
| Much movement from few poses | [Wolfire, An Indie Approach to Procedural Animation](https://www.youtube.com/watch?v=LNidsMesxSE) (talk) |
| Creatures as simulations | [The Rain World Animation Process](https://www.youtube.com/watch?v=sVntwsrjNe4) (talk) |
| Fights between two bodies | [Naughty Dog, The Last of Us Melee System](https://www.youtube.com/watch?v=Ox2H3kUQByo) and [Monolith, Multi-Character Combat Animations](https://www.youtube.com/watch?v=j0Bl_nBonos) (talks) |
| Ragdolls that still act | [Naughty Dog, Physics Animation in Uncharted 4](https://www.youtube.com/watch?v=7S-_vuoKgR4) (talk) |
| Arms and weapons in first person | [Blizzard, First Person Animation of Overwatch](https://www.youtube.com/watch?v=7t0hLZd_8Z4) (talk) |
| Poses on a server | [Riot, VALORANT's 128-Tick Servers](https://www.riotgames.com/en/news/valorants-128-tick-servers) |
| How much sliding people see | [Prazak and others, Footskate Cleanup](https://mprazak.info/assets/sca2011.pdf) |
| Compression, measured | [ACL, Paragon results](https://github.com/nfrechette/acl-ue4-plugin/blob/develop/Docs/paragon_performance.md) |
| 2D from 3D figures | [Motion Twin, Dead Cells](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-) |
| Cost of 2D bones | [Spine, Metrics](https://esotericsoftware.com/spine-metrics) |
| Licences of generated motion | [HY-Motion 1.0](https://github.com/Tencent-Hunyuan/HY-Motion-1.0/blob/master/License.txt) and [Kimodo](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1) |
