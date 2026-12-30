# The interview

The aim is a brief that two people would build the same game from. Ask, recommend, listen, and stop when nothing important is a guess.

## How to ask

- Start from the user's own words. List what they settled, and what the survey, the repository and earlier answers show. Ask only the rest,
  here and in every later step.
- Three to five rounds suit most games; a jam prototype needs one or two.
- Recommend from what they said, not from what is common. "You described short matches with friends, so I recommend…"
- When an answer is vague ("like Zelda, but dark"), ask which part they mean: the camera, the exploring, the combat, the mood.
- Two answers that cannot both hold (photorealistic, open world, one month, a phone) go back to the user as a choice, with what each
  way costs.
- Say what you are assuming. An assumption the user has seen is a decision; one they have not is a risk.

## What has to be settled

Take the open ones, in this order.

| Round | Settle |
|---|---|
| **The game** | What the player does most of the time, in one sentence with verbs. The feeling it should give. Camera and dimension (first or third person, top-down, side-on, isometric; 2D, 2.5D, 3D). Alone, together or against others, and whether over a network |
| **Scope** | Prototype, small finished game or commercial release. Platforms, and the weakest device it must run on. Length of a session and of the whole game. What the first playable version must contain |
| **Look and sound** | Style family. Two or three games, films or pictures it should feel like, and what exactly about each. **What it must not look like.** Mood, time of day, violence and age rating. Music, voices, silence |
| **Play** | The core loop, what a player gets better at, what failing costs, how progress is kept. Controls and input devices. What a hit, a jump or a win should feel like. Difficulty and accessibility needs |
| **Making it** | Engine wishes. Frame rate and resolution target. Which assets may be bought by the user, downloaded, generated or made by hand. How they feel about generated content, and about the store labels it needs. **How paid generation is approved** (a budget per service, per batch, or every time) and **which service makes the pictures**: the concepts for the look are the first ones that cost money. Languages, money model, deadline |

A network game, a phone and a user-made-content feature each change the architecture. Never leave those three to be found out later.

## The brief

Write `docs/game-brief.md`, about two pages:

- **In one sentence**, and **an hour of play** told as it happens.
- **What must stay true**: three to five points that decide every later argument.
- **What it is not**: the refused looks, features and comparisons, in the user's sense.
- Platforms, weakest device, frame target, players, session length.
- Core loop, controls, modes, progress, win and loss, with starting numbers marked as starting numbers.
- Look and sound in words; the pictures come with gate 2.
- The first playable version: exactly what is in it.
- **Open questions**, each with your recommendation and the moment it must be settled.

Write the spending rule and the picture service into `docs/assets.md` in the same step.

Show the user the brief itself, not a summary of it, and ask for a yes or changes. Apply changes and show it again. Only a clear yes
passes the gate; write the date beside it.

Keep one name for each thing in the game from here on, in code, documents and what players read. Add `docs/vocabulary.md` as soon as
two words compete for one thing.
