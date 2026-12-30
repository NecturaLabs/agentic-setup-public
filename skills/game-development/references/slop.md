# AI slop you can see and hear: signs, defects, prevention, review

Pictures, textures, models, motion, interface, sound and levels. Words have a page of their own. Read it before something is generated,
and use the audit before it counts as done. Read from the sources at the end on 2026-12-30; signs change with every new model, so look for
newer ones once a year. Limits without a named source are starting points to tune.

## Contents

- What slop is, and what players punish
- How to avoid it
- Pictures and concepts
- Textures and models
- Motion and video
- Interface
- Sound
- Levels and content
- Reviewing: quick looks, checks by script, a fair judge
- The audit
- What proves nothing
- Live pages worth reading

## What slop is, and what players punish

**Slop is output nobody decided anything about and nobody checked.** A picture with a visible sign can be good work, and one without any can
still be slop. Sort each finding, because each is repaired differently:

- **Defect:** wrong by the game's own rules, such as a hole in a mesh or a dead button. Always fixed.
- **Sign:** not wrong, but people read it as generated. Fixed where players see it or where nobody chose it.
- **Generic:** nothing is wrong and nothing was decided. Fix the decision, not the pixels.

What is known about players, late 2025 to late 2026:

- Of 352,296 Steam reviews of 49 games, those that name AI are negative in 92 percent of cases for store pictures, 78 for cutscenes, 66 for
  art in the game, 61 for voices, 57 for writing. Code is 2 percent of the complaints. The sample was chosen, so read the order, not the
  numbers.
- **Being caught costs more than the use.** Crimson Desert's studio apologized for generated paintings in the finished game that were meant
  as placeholders. Clair Obscur lost two awards over leftover textures after saying there was no AI.
- People cannot sort new pictures by eye: 761 adults were right 54 percent of the time, and 80 percent sure. So a sign is a reason to look
  again, never proof, and never an accusation. Keep sketches and layered files, since honest work gets accused as well.

## How to avoid it

**Decide before you generate:**

1. One sentence: what this is and what it is not. It would be wrong for another game.
2. Sources from the subject's own world: its tools, materials, places, period.
3. Three or four rough directions at the same finish, different in shape and light and not only in color. A person picks one.
4. The sheet: colors with their jobs, light, line, texture density, scale, what is forbidden and why. Numbers, no lone adjectives.
5. One finished corner, compared with the sheet. Only then many, in small batches, with a check after each.

**What works when asking a model:**

| Do | Instead of |
|---|---|
| A concrete plan: color values, type, light direction, camera, large plain areas | "Epic, highly detailed, cinematic, masterpiece" |
| Several directions, then a choice | "Make it distinctive", "avoid the AI look": that swaps one default for the next |
| Pictures you may use, each with its role: style, subject or clothes | A picture without a word about what to take from it |
| Naming the exact habits you saw in the first result, then looking again | A long general list of bans |
| One change at a time from the first good file, with the list of what must stay | Edit upon edit of the last result |
| A person repairing design, names and backs | Trying again and again: every try comes from the same taste |

> Weak: "Epic fantasy market, highly detailed, cinematic, vibrant."
>
> Better: "Fish market on a tidal flat at low water, 7 in the morning, overcast. From the play camera, 12 m up, 45 degrees down. Stalls are
> upturned boats on trestles, because the tide takes everything twice a day. Orange floats are the only strong color; the rest is wet grey,
> tar black and pale wood. No lettering. Wide plain mud in front. Six people, all at work, none looks at us."

**Mark every placeholder** in its file name and in the asset ledger, and let the release build fail while one is left.

## Pictures and concepts

Hands, faces and short titles are mostly right in new models. The faults moved to dense detail, long text, sets and repeated edits, so
whoever only counts fingers lets nearly everything pass.

| Look for | How to find it | Repair or prevent |
|---|---|---|
| **Detail without a design**: straps that start nowhere, railings that change their count, tools without a working part | Take five details. Say what each is, what holds it and what moves it; follow each strap and pipe to its end | Redraw it with a function. Larger pictures only sharpen the nonsense |
| **Bodies**: crowds, far figures, animals, held things, pictures inside pictures | At 200 percent, count limbs and trace each hand to a shoulder. What does each finger rest on, and could the thing fall? | Fewer figures, a job for each hand |
| **Letters** that almost are letters, invented logos | Text recognition over every picture and texture: only approved strings | Ask for blank signs, set the words in the engine |
| **Light that no scene has**: shadows in two directions, a rim without a lamp, a soft glow on everything | Lines from things through their shadows; is the brightest place the subject? | Name one main light with direction, color and source, and what stays dark |
| **Everything equally sharp** | At 128 pixels wide, is the subject clear in two seconds? Two large calm shapes? | Order of importance, planned plain areas |
| **A cast**: white is cream, always late afternoon | Measure three things that should be neutral | Name color values and one neutral thing; correct on it |
| **A fine grid or grime** on stone, sky, cloth | Raise contrast strongly; regular dots in the frequency picture | A new session for each picture, generate again |
| **Drift through edits**: another face, crop, warmth | The difference to the source outside the edited area is near zero | Go back to the first good file; paste only the edited area |
| **A set that does not belong together**: the scar changes sides, the house grows | All pictures at one size on one sheet; a table of outline, marks, colors, light side, line, scale | One approved model sheet with every request. Redo the odd one, never bend the sheet |
| **Space**: floor and walls meet at different points, stairs to nowhere | Extend parallel edges; mirror the picture | A rough 3D block-out underneath |
| **The average picture**: one figure in the middle, from behind, glow, mist, sparks | Four tries that differ only in color | Camera height, lens, crop, and what the picture is for |
| **Smooth people** with one face, age and body | The cast in a grid without hair and clothes: can you tell them apart? | Age, weight, work, injury; other bones, not freckles |
| **The first finished picture wins** | Ask what was refused, and why | Rough options side by side, picked on shape and function |

## Textures and models

| Look for | How to find it | Repair or prevent |
|---|---|---|
| **Light painted into the color** | The color map without lighting. On one area of one material, dark side ÷ light side in linear light: 1.0 is clean, under 0.85 is not | Remove light, measure again, repaint what is black. A shadow stays when the lamp moves |
| **Meaningless material maps**: half metal, roughness that copies the color | Metal is nearly all 0 or 1; compare roughness with the inverted color | Split by material, values for each part, wear on purpose |
| **The back was guessed**: flat, repeated, a second face | Eight views around, plus top and bottom | Front, both sides and back of one design, same scale and light, without contradictions. For a hero, one part at a time: check the views before the model is built, then the part in its place before the next |
| **A mirrored part** that is still the other side's | Thumb side, normals, bone axes, text and screws beside the original | Mirror the mesh, then repair winding and axes; parts that differ on purpose are not mirrored |
| **Seams and smears** at crown, armpits, inner legs, underside | A checker texture | New UVs, then texture again |
| **Triangles without order**, hundreds of thousands | Wireframe, count against the budget, joints bent to their limits | New topology: by hand for heroes, automatic for still props |
| **Holes, loose bits, fused parts, inner shells** | By script: parts against the design, edges without exactly two faces, flipped or empty faces | Cut apart, close, rebuild. What moves is its own part |
| **Thin parts** swollen or broken | Thinnest place against the real size | Build antennas, chains, glasses and cloth yourself |
| **Wrong size, pivot, direction**: a hut like a shop door | Box against the list, 5 percent; a person's figure beside each asset | Size in the list before generating |
| **Uneven texture density**, tiny UV islands | Pixels a metre, within a factor of 1.5 between neighbors | Unwrap and pack again |
| **Hands that only pass from the front**: fused or doubled fingers, a thumb on the wrong side, joints in the wrong place | Palm, underside and back, each counted by itself; then a full fist and a grip on the real item | New hand geometry and weights by hand. A hand designed as one rigid piece is judged by how it seats |
| **A body that cannot move**: joined legs, one block of fingers | Rig it and try six poses: arms up and crossed, squat, sit, twist, fist | Neutral pose, arms free, clothes and hair apart |
| **Machines like soap** | Striped reflections run straight over flat faces | Hard surfaces by hand, organic ones generated |
| **Things from different worlds** | All on one plane, one light, one camera; then in grey | A shared master material and sheet; replace what still stands out |

Repair in this order: parts, scale and pivot, holes, topology, UVs, light in the color, material values, seams, rig or collision, levels of
detail. Then turn it in the game's light. Which service is best changes too often to write down: make the same asset in each.

## Motion and video

- **Things forget what they are** behind a hand or after a cut: a cup changes, a face is somebody else. Experts found a visible physical
  error in over 80 percent of demanding clips from five leading models in 2026. Go frame by frame through every overlap and cut.
- **Surfaces crawl** while nothing moves. Subtract neighboring frames of a still camera: a still area is almost black.
- **Physics without a cause:** it moves before it is touched, water without weight, a jump without a crouch. Ask what caused it, and when
  they touch.
- **Bodies without weight:** one speed for everything, both arms at once, an idle that sways like seaweed, sliding feet. The page on
  animation has the measurements.
- **The camera** creeps in or circles for no reason. Every shot has a purpose in a list.
- Keep generated shots under about four seconds, one action, with a first and last frame you made. Cut before the break; never hide it in
  blur.
- No late swap of a cutscene without a review. Vapor World took its generated ones back on the day of release.

## Interface

The look moves in waves, and "not like AI" only lands on the next one:

| Wave | Signs |
|---|---|
| 2023 to 2025 | Purple or indigo gradients, Inter everywhere, three equal cards, emoji as icons, glass. Fading: 9 of 100 launches in November 2026 had the purple |
| From late 2025 | Cream near `#F4F1EA`, sharp serif headings with one word in italics, terracotta near `#D97757`; or near-black with one acid green or orange-red; or a newspaper of hairlines |
| 2026 | The same trimmings on any subject: tiny capitals above every heading, "A · B · C" lines, small monospace labels, an arrow after every link, a pulsing dot |

Each is allowed when somebody chose it for this product. **The most common real fault is no system underneath:** of 100 launches 73 had gaps
off the grid, 58 more than one filled button on the first screen, 53 more than seven sizes of type.

- **Defects first:** invented numbers, ratings and quotes; buttons that do nothing; missing states for empty, loading, failed, very long and
  very many; text under 4.5:1 contrast; charts without unit or question; "accessible and responsive" claimed without a check.
- **Then habits without a job:** numbered markers on things without order, cards inside cards, a colored bar on one side, glow, movement on
  everything. Switch it off: if nothing is lost, it goes.
- **Cover the logo.** Could this be any product? Then take color, line and motion from the product's own world and rebuild.

**In a game**, from experience and not from studies:

- A web page inside the game: rounded cards, hover lifts, a sidebar. The game's own objects give the material instead.
- The fantasy kit (gold filigree, parchment, runes, a gem in each corner) or the science-fiction kit (cyan lines, hexagons, false readouts).
  One detail of this world, used by a rule. Every number shown is real.
- Buttons and words painted into a generated picture. Build them.
- **Icons** as small paintings, each lit differently. All on one sheet at their real size in grey: name each in a second. Outline first, one
  light, two or three tones.
- Everything glows: rarity, health, quest and button compete. One thing at a time is brightest.
- No controller focus, wrong button pictures, text outside the safe area, boxes that break with 40 percent longer words.
- Menus without sound, pressed state or change. Start with the ten most used actions.

## Sound

- **Voices with the wrong intention:** every line falls the same way, stress on the wrong word, two people who do not hear each other. Play
  ten in a row without the picture. Arc Raiders replaced part of its synthetic lines with actors after complaints. Actors for the story and
  for what is heard often; synthetic only with the speaker's consent, and disclosed.
- **Names said three ways, invented syllables, clicks at joins.** A pronunciation list; speech-to-text over all lines, compared with the
  script.
- **Music that goes nowhere:** full from the first second, no theme, an end that just stops. Can you hum it after one hearing? Write theme
  and form yourself, ask for layers, keep tempo and key across the score.
- **Effects without a source:** a sword like a film boom, wood that rings. Order by material, size, force, distance and length, dry; the
  room is added in the engine. Play it without the picture: what is it?
- **One sound again and again:** three to six versions of what is frequent, a little random pitch and level. Listen to it fifty times.
- **Loops:** ten rounds without a click, or a bird that gives it away.
- **Loudness:** Sony's public recommendation, from 2013, is -24 LKFS for the whole mix at home and -18 on a handheld, each
  within 2, with peaks to -1 dBTP at most.

## Levels and content

Little of this has been studied; it rests on craft and on reviews by players.

- **Scatter:** props evenly spread at random angles, nothing leaning, no worn path. Place by story: who was here, what did they do, what
  stopped them. Groups of three to seven around one main thing. Point at ten props and give a reason for each. By script: overlaps,
  floating, out of bounds, blocked ways.
- **No landmark:** from ten random points, can a new player say where they are and where to go? One tall unique shape for each area.
- **Ten thousand bowls of oatmeal,** in Kate Compton's words: every one different, and nobody cares. That will do for grass, not for places,
  people and items. Show five rooms for five seconds each and ask what is remembered.
- **One plan in new clothes:** all floor plans in black and white on one sheet.
- **Light without a source,** purple and orange everywhere, all rooms equally bright. List every light with its reason.
- **Systems because games have them:** crafting, skill trees, three currencies. Which decision does it make, how often, and what is given
  up?
- **Amount instead of content:** take ten of the 500 items. What does only this one have? Cut to the number you can check by hand.
- **Faults from careless code:** settings lost, two displays of one value, hitches, saves that break. Save and load at odd moments, pull out
  the controller, change language and resolution during play.
- **Leftovers:** placeholder names, debug text, a prompt in a file name.

## Reviewing

**Quick looks, in this order:** small (128 pixels wide), blurred, grey, mirrored, logo covered, 200 percent from corner to corner, the whole
set on one sheet, beside its approved concept and beside six plain results of the same model. If a stranger cannot sort those, the look is
the model's.

**By script, in the build where possible:** unknown strings in pictures, distance to the palette, near-duplicates, mesh faults, size,
density, triangles, light in the color map, sliding feet, loudness, contrast, number of type sizes and gaps, placeholders.

**A fair judge:**

- Somebody else, who is not told who made it. Models pass their own mistakes more often, and scores move when work is called "yours".
- The approved concept beside the result, no praise in the brief, one question at a time with yes or no and a place.
- Ask for the three worst faults, not for a grade, and never "is this AI?": the answer is a guess.
- Hide one weak piece among the good ones. A judge that does not find it is not looking.
- A rule's hit is a question, not a verdict. What can be counted, a tool counts; look and feel are the user's.
- **No hit is no verdict either.** Clean scripts say *technical: passed*; the look is a second result with its own evidence. What somebody sees
  and nobody can explain is an open defect, with frame, view and state written down, until the same view shows it gone.

## The audit

`SKILL.md` has the steps, under "To audit". Check and report the rows of all blocks first. Then fix in the order of the blocks, and
run a repaired block again before the next one: a later block means nothing while an earlier one fails. The results go under *Slop*.

| Block | Check | Passes when |
|---|---|---|
| **Decided** | The sentence, the sheet, the refused directions | True for this game only; numbers, not adjectives; a person picked |
| | References and sources in the ledger | Each has a role and a right to be used |
| **Free of defects** | Text in pictures | Only approved strings |
| | Bodies, five details, light, space | Counts right; each detail has a function; one main light; one horizon |
| | Models | Script clean, turned around with top and bottom, light ratio 0.85 or more, six poses |
| | Motion and video | Same thing before and after each overlap and cut; no flags from the page on animation |
| | Characters, hands and held items in play | Accepted as the page on visual acceptance says, apart from every script's result |
| | Sound | Script matches, no click in ten rounds, loudness on target |
| | Interface | Every control does something, all states forced, 4.5:1, keyboard and controller |
| | Numbers, quotes, logos shown | Each has a source |
| | Level | No overlap, nothing floats, every way open |
| **A set** | One sheet and its table | No odd value without a reason |
| | Nearest pairs | A person accepts each |
| **A look of its own** | Small, blurred, grey, mirrored | Subject and order are clear |
| | Logo covered | It names something only this game has |
| | The waves above | Chosen, or gone |
| | The fair judge's three worst | Repaired or answered |
| **Shipping** | Placeholders in the build; store disclosure | None; true, and the same everywhere it is stated |

Store pictures go through it first: they are judged hardest and seen by everyone.

## What proves nothing

Good hands or bad ones. A purple gradient, Inter, a pulsing dot. Smooth skin and symmetry, which people also draw. A yellow cast, true for
many pictures of 2025 and also of any evening. "Shimmer" in music. Glitches, which bad scans have too. And no signs at all: the commonest
mistake is to take a clean, empty picture for a good one.

## Live pages worth reading

| For | Page |
|---|---|
| The current defaults of interfaces, named | [Anthropic, frontend-design](https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md) |
| Ten years of web looks, measured | [Slop Patterns, The Same Page](https://sloppatterns.com/research/the-same-page) and [100 launches measured](https://samvllaco.com/writing/ai-slop-statistics/) |
| How players react, by kind of asset | [GameDevAIHub, Will Players Punish You](https://gamedevaihub.com/will-players-punish-ai-art-in-games/) and [a study of 508,192 Steam reviews](https://arxiv.org/abs/2608.11539) |
| How well people spot pictures | [Epoch AI](https://epoch.ai/data-insights/ai-image-detection-accuracy) |
| Asking for pictures and edits | [OpenAI, Image prompting](https://developers.openai.com/api/docs/guides/image-prompting) |
| Steering a model away from its default look | [Anthropic, Prompting Claude Opus 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5) |
| Light in the color map, with the measurement | [3D RedBox Studio](https://www.3dredboxstudio.com/blog/your-ai-albedo-has-the-light-baked-in) |
| Checking models by script | [Khronos, glTF Asset Auditor](https://github.com/KhronosGroup/gltf-asset-auditor) |
| What generated models still lack | [Survey, From Visual Synthesis to Interactive Worlds](https://arxiv.org/abs/2604.23629) |
| Errors in generated video | [Physion-Eval](https://arxiv.org/abs/2603.19607) |
| Loudness | [Sony, ASWG-R001](https://gameaudiopodcast.com/ASWG-R001.pdf) |
| Difference that matters | [Kate Compton, So you want to build a generator](http://www.galaxykate.com/buildagenerator-kcompton.pdf) |
| Voices replaced after complaints | [Engadget on Arc Raiders](https://www.engadget.com/gaming/arc-raiders-replaced-some-of-its-ai-generated-voice-lines-with-professional-actors-184915627.html) |
