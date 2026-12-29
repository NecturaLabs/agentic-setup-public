# Locking the look

Changing a style after the assets exist costs the assets. So the user looks at pictures of the game before there is a game, picks,
and the pick becomes rules that every later asset is held to.

[Impeccable](https://github.com/pbakaus/impeccable) runs the decision and owns `PRODUCT.md` and `DESIGN.md`. Load it and follow it as
it is written. It is made for interfaces and does not know games, so this page says what a game adds. Where it is not installed, offer it
to the user (it is a plugin); if they decline, do the same steps with your own page or image files and the selection UI.

## 1. Gather what is already decided

Take the look, the references and the refusals from the brief. Study the references themselves: screenshots from play, not posters.
Write down what makes each one work, as things you can see: value contrast, saturation, shape language, light direction, line, texture
density, camera distance.

Let Impeccable's `init` write `PRODUCT.md` from the brief instead of asking again. The game itself is an Experience in its terms; menus,
shop and settings are Operate.

## 2. Show directions

Run Impeccable's direction round with its decision page. Show three or four directions that are truly different, not one style in four
colors. The user's own idea is always one of them, played to its best.

**What every card's picture must be:**

- **The gameplay camera.** The view a player has most of the time, at the real distance and screen shape. Key art and portraits sell
  a style that play never shows.
- **The same moment on every card**: the same place, characters and action, so only the style differs.
- **Something this engine and hardware can draw** at the frame target. Say on the card what it will cost in work and in frame time.
- **Free of generated interface.** Image models draw fake menus with false text. Leave the interface out here.

Each card also says in words: the idea, its palette, its materials and light, what is hard about it, and which assets it would need
(owned, free, generated, by hand).

Make the pictures with the image service the user chose, under their spending rule. With no image service, build the directions from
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

Look at every picture yourself first: wrong hands, melted details, changing costumes, a style that drifts between pictures. Redo those
before the user sees them. Then show the whole set side by side and ask for a yes or changes. **Only a clear yes passes gate 2.**

Generated concepts guide the work. They are not assets, and nobody else's character, logo or screenshot goes into a prompt or an
upload without the right to use it.

## 4. Write the rules down

Save the approved set in `docs/concepts/` with prompts, tool and date. Write `DESIGN.md` in Impeccable's format (tokens in the front
matter, then the sections it reads) as soon as the look is approved: a game cannot wait until it is built, as a website can. Beyond
what Impeccable asks for, a game needs:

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
