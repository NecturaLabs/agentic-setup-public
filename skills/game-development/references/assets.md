# Assets, services and spending

## Contents

- Services: what is here and what is left
- Who makes what
- What each plan allows
- Spending
- Where an asset comes from
- Making and judging assets
- The ledger

## Services: what is here and what is left

`scripts/survey.py --balances` finds the tools and keys on this machine and asks each service for its balance. It cannot see servers
and plugins that only the harness holds: look through your own tool list for Meshy, Tripo, Higgsfield, ElevenLabs, Azure and Blender, and
call their balance or usage tool.

| Service | Makes | Reached by | What is left |
|---|---|---|---|
| **Meshy** | Models, retexturing, rigs, animation | its MCP server, `meshy` CLI, `MESHY_API_KEY` | `meshy balance get`, the MCP's balance tool |
| **Tripo** | Models, parts, retexturing, rigs, animation | `tripo` CLI (also `tripo mcp`), `TRIPO_API_KEY` | `tripo balance --json` |
| **Higgsfield** | Images, video, audio, models by others | `higgsfield` CLI, its MCP server or plugin | `higgsfield account status --json`. API money is a separate wallet |
| **ElevenLabs** | Sound effects, music, voices | its plugin or MCP server, `ELEVENLABS_API_KEY` | the plugin's usage tool, or `GET /v1/user/subscription` |
| **Codex** | **Images only, here** | `codex exec` with its image skill (see `codex-lanes`) | percent of the plan's allowance used; an image costs several normal turns |
| **Azure Foundry** | Images | the resource's endpoint and key, or `az login` | no single balance: billed per image, spend is in the subscription's cost analysis. `az cognitiveservices account deployment list` names the deployed image models |
| **Fab** | Marketplace: models, materials, sound, effects | Epic's Fab Agent API for any engine; Epic's Fab toolset inside Unreal 5.8 and later | what the user already owns there |

A service that is installed but signed out: tell the user the one command that signs them in. A service they do not have: mention it only
when the game needs what it makes, with what it costs.

**Fab is worth offering to every game, through the two ways Epic made for agents** (read on 2026-12-29):

- **The Fab Agent API**, for every engine and before one is chosen. Plain web requests without a sign-in: search, details, and download of
  free assets in formats other than Unreal's own. Read `https://www.fab.com/llms.txt` first and keep to its rules and rate limits. Show
  the user a listing's licence and wait for their yes before a download.
- **The Fab toolset in Unreal 5.8 and later**, behind the engine's MCP plugin (experimental): also the user's own library, and installing
  owned or free assets into the open project. Help the user switch both on. Signing in is their step, in the browser window it opens.

Buying, and adding something to the library, happens on fab.com and is the user's step. Use no other automated way into Fab: its terms ask
for interfaces that Epic provides or approves.

## Who makes what

The user decides which service leads for each kind: models, pictures, sound effects, music, voices. Show for each candidate what it is
good at for *this* style, what is left and what its plan allows. Recommend with a reason from this game, never by habit. When they are
unsure, make **the same test asset** in both, within the spending rule, and let them pick from the results.

Write the choice into `docs/assets.md`. Change it as soon as the user says so, and propose a change yourself when a service runs out, or
fails the same kind of asset twice. Never switch silently.

## What each plan allows

A free plan often gives output that a sold game cannot use. Check the user's plan before the first asset is made, not before release.

| Service | Free plan | Paid plan |
|---|---|---|
| Meshy | CC BY 4.0: credit required | Owned, commercial |
| Tripo | Tripo keeps the rights, or the output is public. Treat as not for release | Commercial |
| Higgsfield | Commercial use not restricted; visible watermark | No watermark |
| ElevenLabs | **Not commercial** | Commercial, for what was made while subscribed. Its music terms exclude larger games: read them |
| Codex (OpenAI) | No image generation | The user owns the output |
| Azure Foundry | – | The customer owns the output |

Read on 2026-12-29 and shortened. Open the vendor's current terms for every service that will be used, and record link and date.

Stores have rules too. **Steam** asks for a description of generated content that players see or hear, made beforehand or live. itch.io asks
on the project's page, and enforces it for assets, soundtracks and other things that are not games. Google Play and the Microsoft Store want
a way to report content that an app generates live. In the EU, players are told of generated pictures, sound or video that pass for real
people, places or events. Contests and game jams often forbid generated art and sound. Check the store's current page while planning.

## Spending

Ask during the interview, before the first picture, how paid generation is approved, and say that it can change at any time:

- **A budget per service.** Generate freely inside it, stop at the limit.
- **Ask per batch.** Show the list and the estimated cost, wait for a yes.
- **Ask every time.**

Then, whichever was picked:

- Write it in `docs/assets.md` with the date. The user's latest word counts, also in the middle of a batch.
- Read the balance before the first paid call of a session and before each batch. Use the service's own estimate where it has one.
- One request per asset. Never repeat a call because its answer was slow: look for the finished job first.
- Note what each asset cost, the refused ones included. After two failures of one asset, change the request or the method.
- When something would have to be bought, topped up or upgraded, tell the user what is missing and where to get it.
- Keys are never printed, logged or committed.

## Where an asset comes from

Recommend this order. The user may turn it round, and a strong style often should: a game whose look nobody sells is made, not collected.

1. **Owned already**: the project, the user's shared library, their Fab library.
2. **Free, with a clear licence**: Fab's free listings; Poly Haven and ambientCG (CC0 materials, light and models); Kenney and Quaternius
   (stylized kits); Freesound and the Sonniss GDC bundles for sound, read per file. Poly Haven's API wants a `User-Agent` that names the
   app: use a generic one, never the user's or the project's name.
3. **Made**: in Blender, or by the services chosen above. Take Blender for hard surfaces, buildings, props with exact sizes, modular
   kits and everything that must fit together. Take generation for organic shapes, people, creatures and one-off props.
4. **Bought**: never by you. Give the user the listing, the price and why it is worth it.

A pack is chosen for its fit with `DESIGN.md`, not for its beauty. Three packs in three styles make one bad game.

Public repositories must not hold files whose licence forbids passing them on. Keep those out of Git and restore them with a script.

**Some licences forbid use with AI.** Fab listings marked NoAI and the Sonniss sounds must never be given to a generator, as a reference,
an input or training material. Check before an asset is uploaded anywhere.

## Making and judging assets

- **References first.** Before a model is generated or built, there is a picture of it from the front, both sides and the back, in the
  approved style, without contradictions between the views. Give a generator all of them, not only the front.
- **State the target**: size in engine units, triangle count, texture size, material slots, pivot, rig, and how near the camera comes.
- **Build real shapes.** Purpose-made meshes with bevels, clean topology and proper UVs. A pile of overlapping boxes and balls is a
  placeholder and must be named one.
- **Generated things are raw material.** The slop page says what to look for in pictures, textures, models, motion and sound, how to find it
  and in which order to repair it. Models at least: the back, the underside, thin parts, floating pieces, holes, and light baked into the
  color.
- **Name every placeholder as one**, in the file and in the ledger. The release build fails while one is left.
- **Fetch at once.** Services delete results, some after three days.
- **Animation**: the page for animation has the timing, the cleanup in order, and the measurements for sliding feet and jumps between poses.
- **Sound**: equal loudness within a group, several versions of anything heard often, nothing that tires the ear.
- **Look at it yourself**: front, side, back and from the gameplay camera, in the game's light, beside its neighbors and its concept.
  Say what could not be checked.

## The ledger

`docs/assets.md` has a row for everything that enters the game: asset, where it is used, source and link, author, licence and its date,
service with plan, prompt or picture it was made from, cost, what was changed, whether it ships. It answers the store's questions and finds
what must be replaced when a licence changes. What the store page says about generated content comes from it, and is the same everywhere:
players forgive a disclosed use far more easily than one they find. The import tool adds the row, so nobody has to remember.
