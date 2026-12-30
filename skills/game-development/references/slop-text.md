# AI slop you can read: story, dialogue, item texts, menus, store page

Everything a player reads or hears in words. Pictures, sound and levels are on the slop page. Read it before text is written or generated,
and use the audit before it ships. Read from the sources at the end on 2026-12-30. Limits without a named source are starting points.

## Contents

- What it is, and what changed
- Preventing it
- Signs in any text
- Story, characters, names
- Item texts, quests, barks, hints, store page
- Other languages
- Reviewing
- The audit
- What proves nothing
- Live pages worth reading

## What it is, and what changed

The worst fault is not a style. It is a false statement, and after it a text that says nothing. Signs only point there: whoever deletes the
signs and leaves the emptiness has hidden the fault.

- **The famous words are old.** "Delve", "tapestry" and "testament" belong to 2023 and 2024. The newest models use them about as often as
  people do.
- **The long dash is no sign any more.** GPT-6 Astra and Claude Opus 5.5 use it far less often than people.
- **Now it is moves:** telling the reader that something matters (over 100 times as often as people in one count), "rather than" and "not
  simply", calm praise (practical, steady, dependable, thoughtful, genuine), "the result is a …".
- **Evenness:** sentences vary less in length than people's in every model measured.
- **In fiction the plot gives it away, not the wording.** In 61,608 stories the events alone told people from models with a score of 93 out
  of 100 (macro-F1). In a smaller test they still did after the style was edited.
- Each model has its own habits, and over half of them change with its next version. A list of words is out of date within a year.

## Preventing it

1. **Give facts, not topics.** Who speaks, to whom, what they want, what they hide, what just happened. Without facts a model fills in
   likely ones.
2. **Write the voice down with samples:** for each speaker three words they use, one they never use, how long their sentences are, five
   lines written by a person.
3. **Show an example** of the text you want. It works better than a list of bans.
4. **Ask for many short tries at once** and pick, instead of one after another: single tries repeat each other.
5. **Names come from rules of the world**: sounds each people uses, real sources, a list of what is taken. Banning a name brings forth the
   next repeated one. In a study of 44,782 stories, drawing from many candidates cut the repetition by 89 percent.
6. **Edit by cutting.** Then compare every number, name and claim with the version before: a smoother sentence may say something else.
7. Keep what people do: small jokes, "pretty", asides, plain "is" and "has", an uneven rhythm. Polishing them away makes a text sound
   generated.

## Signs in any text

| Sign | Instead of | Write |
|---|---|---|
| **It matters** | "This matters because saves are the heart of survival." | "If the save fails, you lose two hours." |
| **Correcting what nobody thought** | "The map is not just a tool, it is a companion." | "The map shows where you died." |
| **A claim on the tail** | "Saves every five minutes, ensuring a seamless experience." | "Saves every five minutes." |
| **Calm or loud praise** | "A thoughtful, dependable companion." | "She never sleeps on watch." |
| **Hiding "is" and "has"** | "The tower serves as a reminder of the war." | "The tower has no roof since the war." |
| **A vague link** | "He was associated with the guild's leadership." | "He ran the guild for three years." |
| **Announcing and summing up** | "This guide explains …", "The takeaway is …" | The thing itself |
| **False depth** | "In the silence between battles we discover who we are." | "He counts the arrows. Eleven. He started with twelve." |
| **Hedges without news** | "This may improve performance in some cases." | "19 to 14 ms on the test map. Others not measured." |

Also: threes by reflex, every paragraph alike, bold on every line, chat leftovers ("Certainly", stray `**`, an instruction to a model), and
**invented** facts, quotes, sources and numbers, which is a defect and not a sign.

Two tests: put the opposite of the adjective in; if nobody would write that, the adjective says nothing. Underline every fact in the
paragraph; if there is none, delete it.

## Story, characters, names

How model stories differ from people's, in the StoryScope study of 61,608: the narrator says the theme (77 against 52 percent), talk becomes
philosophy (59 against 34), no second plot (79 against 57), the hero solves it alone (69 against 46), it ends in acceptance (47 against 27),
and heroes are less often morally mixed (38 against 59).

- **Nobody says the theme.** Not "I guess the real treasure was trust", but "You carry the lamp," and she gave it to him. Delete the last
  line of each scene and read again.
- **People want different things.** Every scene has something two of them cannot both have. "I understand your anger, but revenge will not
  bring her back" becomes "Eat. You can kill him tomorrow."
- **Cover the names:** who speaks? If all are wise, polite and explain their feelings, rewrite from what each wants.
- **No telling what both know.** Put it into the place, or let somebody be wrong about it.
- **One choice has no good side, one question stays open.**
- **Names:** Elara, Elias, Leo, Kael, Mara, Voss, Thorne, Elena Vasquez and Marcus Chen come back in story after story. Count first names,
  surnames and first letters over the whole game.
- **Stock fantasy:** ancient evils, whispers, echoes, embers, veils, forgotten realms, chosen ones. Name one detail only this world has, and
  build the text on that.

## Item texts, quests, barks, hints, store page

| Text | Rule | Weak | Better |
|---|---|---|---|
| **Item, skill** | The effect with its number first, then at most one line. Most need none | "A finely crafted blade, passed down through generations." | "**14 damage, +3 against armor.** The smith signed it, then scratched the name out." |
| **Quest** | Who wants it, why now, what goes wrong, what changes | "Collect 10 wolf pelts. The village will be grateful." | "Hanna wants the grey wolf. Only that one. It has her ring." |
| **Bark** | Two to six words, ten or more versions of the frequent ones, plain ones among them | A witty sentence | Bearable the fiftieth time |
| **Hint** | The real key of the device in hand, when needed, once | "Welcome, brave adventurer! Let's learn how to move." | "**W A S D** to walk" |
| **Error** | What happened, why, what now | "Oops! Something went wrong." | "Could not save: the disk is full. Free 200 MB and try again." |
| **Store page** | Verb, object and limit in the first two lines. Nothing the game does not have | "Embark on an unforgettable journey where every choice matters." | "You repair a night train while it moves. Fuel lasts 40 minutes. One of the 11 stations lies." |
| **Patch note** | The fault and its end | "Various improvements to enhance your experience." | "The crane no longer drops cargo when you save." |

- **Uneven on purpose.** When every item has 40 words, all are skipped. Leave nine of ten bare and let one be long.
- **Many from one mold** are slop even if each is good. Sort the first three words of all entries and look for the same opening.
- **Characters that talk live** forget, repeat themselves and leave their role. Give them facts from the game's state, short turns and a
  written line for each failure. Ask the same thing ten times, insult them, lie to them.

## Other languages

- English lists of words do not carry over; each language has its own marked ones, and names repeat differently.
- Translated text brings English rhythm and idioms with it. A native speaker reads it in the game, in its box, beside the picture.
- German, for example: "steht als Zeugnis", "spielt eine wichtige Rolle", "unterstreicht", "nicht nur …, sondern auch".

## Reviewing

- **Never ask "is this slop?" or "is this AI?".** Experts hardly agree on that. They do agree on false facts, missing content and broken
  coherence, so ask for those, with the place.
- A model with a list of signs finds different places than people do. Its list is candidates; a person decides, above all on story.
- Do not tell the reviewer who wrote it. Do not use a detector of AI writing: they accuse people.
- **By script,** and look closer when: the same first three words, or the same four in a row, stand in more than 3 of 100 texts; one name
  belongs to two people; over half the lists have three items; over half the texts are equally long; "rather than", "not just", "matters" or
  "key" come more than once in 500 words; sentences in running text spread by less than about 7 words. Also leftovers, placeholders and
  texts longer than their box.
- **By ear:** read dialogue aloud, five lines of each speaker with names covered.

## The audit

| Check | Evidence | Passes when |
|---|---|---|
| True | Each number, name, control and promise against code or data | No claim without its source |
| Something in it | Facts underlined | No paragraph without one |
| No leftovers | A script's list | Empty |
| Names | Counts over the whole game | None twice by accident, all by the rules of the world |
| Voices | Lines with names covered | A stranger sorts most of them rightly |
| Scenes | "Who wants what, but …" for each | Every one has a "but"; the theme is said nowhere |
| Collections | First three words sorted; ten taken at random | No common mold; each has something only it has |
| Barks | An hour of play | Nothing grates |
| Hints and errors | Every device, every failure forced | The right key; cause and next step |
| Store page | Title removed | It can only be this game; nothing it lacks |
| Fits | Longest language, smallest screen | No cut, no overflow |

Write the results into `docs/tech.md` under *Slop*, with the date.

## What proves nothing

One marked word in a useful sentence. A dash. Good grammar. Threes, which people love too. A pompous character who is meant to be one. Judge
whether the line is good, never who wrote it.

## Live pages worth reading

| For | Page |
|---|---|
| Signs with their period, kept up by editors | [Wikipedia, Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing) |
| Habits counted for each model | Graphite, [AI Tells](https://graphite.io/research/ai-tells) and its [update for Opus 5.5](https://graphite.io/five-percent/research/ai-tells-opus-5-5-update) |
| How generated stories differ | [StoryScope](https://arxiv.org/abs/2604.03136) |
| Names that repeat, and what helps | [Character-Name Concentration in LLM Fiction](https://arxiv.org/abs/2611.01284) |
| What readers agree on | [Measuring AI "Slop" in Text](https://arxiv.org/abs/2509.19163) |
| Signs in German | [German Wikipedia](https://de.wikipedia.org/wiki/Wikipedia:Anzeichen_f%C3%BCr_KI-generierte_Inhalte) |
| Steering style by example | [Anthropic, Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) |
