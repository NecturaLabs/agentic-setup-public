# Visual acceptance: when something that moves or holds counts as good

For any engine, for a body, a hand, a held item or a moving model that is about to be called finished, fixed or good. Numbers find candidates.
**Only somebody who looked accepts a look**, and `scripts/acceptance.py` refuses the pass until the looking is complete.

## Contents

- Five rules
- Green numbers that hid a visible fault
- What to look at: hands, wrist, item, body, feet
- Taking the pictures
- The record, step by step
- Closing a fault
- How to report

## Five rules

1. **Two results, never one.** *Technical* is what the checks measured. *Visual* is what was seen. Neither stands in for the other, and nobody
   writes "good", "clean" or "passes" about a look on numbers alone.
2. **A visible fault that nobody has explained is open at once**, also when every check is green, and also when you cannot name its cause. The
   check that let it through is a second finding: repair it, and see it fail on the kept picture.
3. **Missing or hidden is not good.** A view that was not taken, a finger behind the item, a frame between two samples: the result is *not
   accepted*, and says what is missing.
4. **Judge the character that ships**: its own body and hands, the item it really carries in play, and the moment of the action. A hand that
   belongs on the magazine during the reload belongs on the handguard at rest; the same picture is right in one and wrong in the other.
5. **The maker does not judge.** A fresh judge does, without the numbers, and with a known failure hidden among the pictures. A judge who does
   not find it was not looking, and that reading does not count.

## Green numbers that hid a visible fault

| The number said | It hid | Ask instead |
|---|---|---|
| Hand to item: 0 cm | One fingertip touched a bar, the other fingers floated, nothing carried the weight. A minimum over "hand" and "any metal" is met by one point | Each finger pad, the thumb and the palm against the part they should hold |
| Six standard views, a grip that passes | A claw had seven tips where the sheet shows three and one opposite: the item and the other tips covered them | The palm with the item hidden, counted against the design before anything about the grip |
| Joints play back exactly as solved | The skin was mangled: a finger weighted to two bone chains, a joint beside its finger instead of inside it | The skinned surface, in the pose, all fingers bent together |
| Forearm and hand in line | The hand was turned half a round about the forearm's own axis | The turn about that axis, and the cuff in a picture |
| First and last pose clear | One frame between them put the elbow through the head, or an aim sweep turned the upper arm half a round | Every frame, on a sheet and in the measurement; aim swept through its whole range, not held at its ends |
| Largest jump within the limit at both ends | A spike and a turn back in the middle | Neighboring frames, the change of direction too |
| Feet still in the picture | The camera followed the body, so the ground moved instead | A camera fixed to the world |
| Joints within their limits | Limits so wide that the arms reloaded overhead | Limits for this action, and the outline of the pose |
| Hand and item correct | The barrel went through the ground during the draw | The item's whole length against ground and body |

## What to look at

State in the record how each part is **built** and judge it against that. Look at the final skinned model at the nearest level of detail,
not at the sculpt or the skeleton. **Anatomy first:** a grip on a wrong hand stays rejected, however well its contacts measure.

**A jointed hand**, each point on its own, from the palm, the underside and the back:

1. *Count* four fingers and a thumb in each view, or what the design has. Fused, split and doubled fingers show from one side only. Compare left
   with right where they are meant to match, and leave a pair that differs on purpose alone.
2. *Shape*: even thickness, nothing pinched or swollen, nails and plates on the right side.
3. *Joints* bend where the knuckles are and carry the skin with them: each bone runs inside its own finger, no finger follows two chains, no
   bend in the middle of a bone, no collapse in the palm.
4. *Curl* runs in order, each finger a little different, none backward, none through its neighbor.
5. *Contact* is a patch: the pads and the palm press on the part of the item meant for them. Fingers that should rest off it, such as the one
   beside the trigger, do so on purpose.
6. *Thumb* and pads close from opposite sides, centered on the bar and not on its top edge, so the item could not fall out.

**A hand built as one rigid piece** (a cupped mechanical grip, a claw, a mitten) has a count and a form, but no curl. It is right when it
seats: the handle lies inside the cup along its length, is held on two sides, does not cut in, and the gap is the one the design shows.
Faults of curl are never charged to it, and "it is rigid" never excuses a cup that floats beside the handle.

**Wrist and cuff:** the turn is shared by the forearm, not taken by the wrist alone; no pinch like a sweet wrapper, no gap, no hand inside
the sleeve. **Item:** the right one, in the right place for the moment, both ends in the picture, clear of ground and body. **Body:** could
somebody of this build do the job like this, with the weight over the feet, elbows and head clear of each other in every frame? **Feet:**
fixed camera, a mark on the floor.

## Taking the pictures

- From the running game, after blending, corrections, physics and attached items, with the recorded input. Plain light, faults larger than
  about 20 pixels, the same cameras each time.
- **Palm and pads are behind the item:** take the same frame twice, with and without it, side by side in one picture or as two looks.
  *Contact* is the close view with the item. The hand alone, everything else hidden, makes a wrong count obvious.
- **Picture and numbers come from the same tick.** Check it on one frame with a strong pose: an offset of one makes both look innocent.
- **Which frame of a stage?** The worst one: where the measurements peak, else the middle of the contact. Then every frame once, on motion
  sheets of 30 at most:

  ```sh
  # frames 40 to 69, each with its number; for a shorter stage a smaller end_frame
  ffmpeg -framerate 60 -start_number 40 -i 'shots/%04d.png' -frames:v 1 -update 1 -vf \
    "trim=end_frame=30,scale=480:-1,drawtext=text='%{eif\:n+40\:d}':fontsize=40:fontcolor=red:x=8:y=8,tile=6x5" sheet-40.png
  ```
- **Gameplay** is a sheet of frames spread over the whole stage, from the camera the player has: the same command with `end_frame` at the
  stage's length and `select='not(mod(n,3))',` before `tile` for every third frame.
- One motion or gameplay sheet may serve several parts, such as body and item, when both are large enough in it. Every other picture is used
  once.
- **The known failure** is the kept picture of an earlier fault from the same camera. None yet? Break the pose on purpose (open three
  fingers, turn the wrist by a quarter, move the item a few centimetres), take it, and put the pose back.

## The record, step by step

Once for each subject, in `docs/acceptance/<subject>.json`, kept in Git with its pictures.

```sh
A=<this skill>/scripts/acceptance.py; R=docs/acceptance/guard-reload.json
python3 "$A" new "$R" --part "left hand=articulated hand" --part "right hand=rigid hand" --part "carbine=held item" --part "body=body" \
  --part "feet=feet" --stage "at rest=0-20" --stage "hand on magazine=21-70" --stage "magazine in=71-110"
python3 "$A" check "$R"                                   # names every gap; run it as often as you like
# after the pictures are entered, as the steps below say:
python3 "$A" fault "$R" --part body --stage "magazine in" --view motion --frame 88 --code through --what "left elbow passes the head"
python3 "$A" blind "$R" <scratch>/reading-1               # for the judge: neutral names, the known failure among them, a brief
python3 "$A" take "$R" <scratch>/reading-1/answers.json --judge b
```

1. `new` lists the views each kind of part needs: `articulated hand`, `rigid hand`, `held item`, `body`, `feet`, `other`. Fill in subject,
   actor, item, input, build, each part's design and what each stage should show, **before** looking, so that the pose is not declared right
   afterward. A hand's `digits` is the number in its design, thumb included. Keep it out of `design`: the judge counts without knowing it,
   and a different count opens a fault by itself. `sheet` names the design's file: a fault can be explained by it later only if it was named
   by then.
2. Take the pictures. For each look enter `picture` (a path relative to the record), `frames` as `[first, last]`, a still as `[48, 48]`, and
   `camera`: `fixed` to the world, `attached` to the character, or `gameplay`. Several views may stand side by side in one picture with their
   names on them, or be split into several looks. Views without the item go into `without_item`, those that show nothing into `hidden`. A
   motion sheet with every frame has `"every": 1`. Enter the technical result as `passed`, `failed` or `not run`, with its report.
3. Look at every picture yourself, at full size. Open each fault with `fault`, then repair the clear ones before a judge spends time.
4. Enter the known failure in `controls`: `part`, `stage`, `views` (those of a real look), `without_item`, `frames`, `picture`, and in `codes`
   what a judge may rightly call it.
5. `blind`, then give `brief.md` and its folder to a fresh judge that sees well. Say nothing about results, the record or a known failure.
6. `take` opens every fault the judge named. `check` exits 0 only when both results stand; run it on all records at a milestone.

## Closing a fault

| `status` | Needs |
|---|---|
| `fixed` | `cause` and `fix` at the source (clip, rig, weights, target, rule), never a hidden mesh, a moved camera or a wider limit. In `recheck`: the same `input`, `view` and `frame`, with new pictures `same` (the one now under judgment), `around` (the neighboring frames) and `gameplay`. Then the new `build` and a new reading |
| `explained` | `reason`, and the part's `sheet` that said so before the fault was found |
| `accepted` | `reason`, and in `by` the person who decided. Never an agent |

When the repair moved the moment to another frame, `moved` says why. A repair that touches a shared rig, clip or target reopens every record
that uses it: take those pictures again. Never delete a fault, narrow the parts or stages, or ask one judge after another until one approves.

The script checks that the looking is complete, not that it was honest: it cannot tell who wrote `answers.json` or who accepted a fault. Never
answer for the judge, and name the judge and every accepted fault in the report.

## How to report

> Guard reload, frames 0 to 110. **Technical: passed**, 14 of 14. **Visual: not accepted.** F1, frame 52, left hand, palm: only the index tip
> touches the magazine, three fingers float; open. Not seen: the underside during "magazine in". Judge b found the known failure.

**Nobody has judged pictures yet**, and somebody asks for a sign-off, a changelog line or a status? The same two results, what the checks at hand
cannot show (compare them with the table above, and name only what applies), and all that is left:

> Guard reload. **Technical: passed**, 14 of 14. **Visual: not accepted**, no pictures judged. The checks cannot show: a wrist turned about the
> forearm (the angle between two lines stays 0), sliding feet (the camera rides on the hips). Left to do: every view, and every frame from a
> camera fixed to the world; one known bad pose among the pictures, from an earlier fault or broken on purpose; a judge other than the maker,
> who gets no numbers and counts only if they find that pose.

A text for others says the same in its reader's words, and never "good", "done" or "almost". The maker's own viewing is no evidence in it.

Say "accepted" only with its scope: which character, item, parts and frames. The user still judges feel in play.
