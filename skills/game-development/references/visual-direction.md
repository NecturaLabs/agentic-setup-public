# Locking the look

## Contents

- Who leads
- 1. Gather what is already decided
- 2. Show directions
- 3. Prove the pick with a concept set
- 4. Write the rules down
- 5. Prove it in the engine
- 6. When the user changes the direction

## Who leads

Changing a style after the assets exist costs the assets. So the user looks at pictures of the game before there is a game, picks,
and the pick becomes rules that every later asset is held to.

[Impeccable](https://github.com/pbakaus/impeccable) leads all visual and interface work, here and for the rest of the project: its
steps, its decision page, its craft rules, its audits, and its documents `PRODUCT.md` and `DESIGN.md`, which every screen, asset and agent
is held to. Load it for any menu, HUD, store page or change of style. It is made for websites and apps, so this page adds what a game
needs and names the few places where a rule for a web page cannot fit a view of a game. Three things to hold on to:

- **Take its path for a project without a look yet**: `document` in seed mode. It sets the direction and stops before implementation. Do
  not go on to its build, finish review or comp-to-code steps. Once the pick is made and the seed is written, come back here to step 3.
- **It makes pictures with whatever image tool it finds.** Tell it which service the user chose, and count its pictures against the
  spending rule. No rule yet means no pictures yet: settle it first.
- **It knows no game platform.** In `PRODUCT.md` write `web` as the platform, the nearest it accepts, and name the real ones (PC, console,
  phone) and the engine under Operating Context.

Where it is not installed, offer it to the user (it is a plugin). If they decline, do the same steps with your own page or image files and
the selection UI.

## 1. Gather what is already decided

Take the look, the references and the refusals from the brief. Study the references themselves: screenshots from play, not posters.
Write down what makes each one work, as things you can see: value contrast, saturation, shape language, light direction, line, texture
density, camera distance.

Let Impeccable's `init` write `PRODUCT.md` from the brief instead of asking again. The game itself is an Experience in its terms; menus,
shop and settings are Operate.

## 2. Show directions

Run Impeccable's direction round with its decision page, and let its script deal the directions. Give it the look, the references and the
refusals from the brief as fixed points. When the user has already settled the whole look, Impeccable skips the round: then show two or
three readings of *that* look instead, as concepts on the same page or as files. Either way the user picks from pictures, and the choices
are truly different in shape and light, not one style in several colors and not the usual look of the image model.

**What every card's picture must be**, in place of Impeccable's rules for a finished web page:

- **The gameplay camera.** The view a player has most of the time, at the real distance and screen shape. Key art and portraits sell
  a style that play never shows.
- **The same moment on every card**: the same place, characters and action, so only the style differs.
- **Something this engine and hardware can draw** at the frame target. Say on the card what it will cost in work and in frame time.
- **Free of generated interface.** Image models draw fake menus with false text. Leave the interface out here.

A request for one card: "Play camera, 12 m up at 50 degrees, 16:9. The knight parries two wolves at the ford, at dusk. Flat gouache shapes,
one warm light from the left. No interface, no letters." The next card changes the style and the light and nothing else.

Each card also says in words: the idea, its palette, its materials and light, what is hard about it, and which assets it would need
(owned, free, generated, by hand).

Say how many pictures the round needs and what they cost before the first one. With no image service, build the directions from
real parts: free assets lit in Blender or the engine from the gameplay camera, or painted-over screenshots. Never make the user choose
from words alone.

"None of these" is a good answer. Ask what comes closest and what is wrong with it, and run another round.

## 3. Prove the pick with a concept set

One picture is not a style. For the picked direction make:

| Concept | Shows |
|---|---|
| Two or three places from the gameplay camera | The style survives other scenes, the brightest and the darkest one included |
| The main character, and an enemy or key object | From the front, both sides and the back, on a plain ground: the views a model is made from |
| Friend, enemy, pickup and danger at play distance | Each is told apart at a glance, also without color |
| The interface during play, and one menu | **Built for real** (a page in the engine's screen shape, with the real font and words) and laid over a concept. Never a generated picture |
| A material sheet | The six to ten surfaces that make up most of the screen |

Look at every picture yourself first, with the list for pictures on the slop page: details nobody could build, light from two sides, letters
in the background, scale, marks that change between pictures, one style that drifts. Hands are the least of it now. Redo those before the
user sees them. Then show the whole set side by side and ask for a yes or changes. **Only a clear yes passes gate 2.**

Generated concepts guide the work. They are not assets, and nobody else's character, logo or screenshot goes into a prompt or an
upload without the right to use it.

## 4. Write the rules down

Save the approved set in `docs/concepts/` with prompts, tool and date. Extend the `DESIGN.md` that the seed
wrote as soon as the look is approved: a game cannot wait until it is built, as a website can. Leave its front matter as small as the
seed made it, and put the rules and numbers below into the body, read off the approved concepts and marked as targets until the engine
has shown them. The interface's tokens come from Impeccable's `document` once the interface exists. A game needs:

- **North star**: one sentence that settles arguments, and what the look is *not*.
- **Color**: the palette with its jobs. What the brightest and most saturated things on screen may be. Team, danger and rarity colors.
- **Light**: every kind of light with its color or temperature, strength and purpose. Time of day. Exposure, fixed or adapting, and in
  what range.
- **Materials**: the allowed surfaces with roughness, wear and texture density, and those that never appear.
- **Shape and scale**: silhouettes, proportions, edge softness, the size of a person, a door and a step in engine units.
- **Readability**: what must be told apart at which distance, and what yields to it. Effects never hide play.
- **Camera, motion and effects**: field of view, shake, blur, how fast things ease, how large and how long an effect may be.
- **Interface**: type, sizes at the smallest supported screen, plates, icons, contrast, safe areas, controller focus.
- **How a change is checked**: the fixed cameras and the command that captures them, beside the concept to compare with.

Write rules that can be broken visibly ("no paint outside the palette file"), each with its reason. A mood is not a rule.

## 5. Prove it in the engine

A concept is a promise the engine has not made yet. The first visual milestone is **one finished corner** of the game: final light,
materials, one character and the interface, running at the frame target. Capture it from the camera of its concept, show both side by
side, and let the user confirm before more is built in that style. What the engine cannot reach changes in `DESIGN.md` with the user's
yes, never quietly.

From then on, only the user changes the direction. Everyone else, agents included, keeps the rules or proposes a change.

## 6. When the user changes the direction

A remark such as "darker", "less realistic" or "I don't like these menus" is a change of direction, not a repair of one screen.

1. Say back what you understood, and which rules, screens and finished assets it touches, with the cost of redoing them.
2. **Change the documents first, through Impeccable**: a refinement updates the rules and values in `DESIGN.md`; a new look is a replacement
   world with its own direction round; a change in who plays or why goes into `PRODUCT.md` through `init`. Never leave two directions in
   one file, and never fix screens while the document still says the old thing.
3. Show new concepts for what changed, beside the old ones, and get a yes: gate 2 for that part. Replace the pictures in `docs/concepts/`.
4. Bring the game to the new rules, the fixed cameras and the audit included, and list what still follows the old ones until it is done.

Small corrections add up. When the user has corrected the same thing twice, write the rule behind it into `DESIGN.md`.
