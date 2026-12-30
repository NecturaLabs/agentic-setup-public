---
name: plain-writing
description: Writes the words people and agents read — pull request bodies, reviews and comments, issue text, commit subjects, UI copy, docs and changelogs — plainly and warmly, outcome first, with no filler, praise as padding or restatement; review comments with the verdict first and the detail below it, one comment per round. Use whenever writing or editing any of these, and when checking someone's draft for machine-sounding or empty wording. Not for code comments, not for project documentation structure (project-docs), and not for agent instruction files (agent-instructions).
---

# Plain writing

Every line has to earn its place. Write the outcome first, then only what the reader needs to act.

Plain is not curt. Write whole, friendly sentences in the voice of a colleague, not a terse list
of verdicts: give the reason with a request ("Right now Linux only picks it up when the window
gets the focus back"), say "please" when asking someone else for work, and close a reply to a
contributor with one short, specific thanks. Cut padding, not courtesy.

Always write in this register, whatever the text. The top of a review, for example:

> Nearly there: one change is needed before this can merge. I've approved the workflow run.
> - **Blocking:** Match system should switch live when the system's mode changes, on Linux, macOS
>   and Windows, even with the app in the background. Linux currently catches the change only when
>   the window regains focus.
>
> Thanks for the notes on where the toolkit reports the mode; they saved us time.

Too clipped: "Changes needed: one blocking point." Too padded: a sentence of praise before the
outcome, or a reason restated twice.

## Pull request bodies, reviews and comments

Two readers, in this order: a human reviewer who reads the top and stops, then an engineering
agent that reads to the end and acts on it.

Follow the project's own template where it has one. Where both people and agents read the project's
reviews, headings such as `### For human reviewers` and `### For agent reviewers` show each reader where
to stop or start; a short comment needs none.

1. **Top, for the human:** the verdict or outcome in one sentence (approve, changes needed, what
   this does), then one line per blocking item. A human who stops here knows what happens next.
2. **Below, for the agent:** per item, the requirement, where it applies (file, symbol, platform),
   the evidence (command, commit, observed output) and a checkable done condition. Plain
   imperative sentences; detail only where an implementer needs it.
3. Optional and decided items last, one line each, in the human part.

One comment per round. A correction or addition edits the review or comment already posted;
never post a second one.

Avoid: an opening that thanks, praises or summarises before the verdict; a blocking item that
needs a paragraph to be understood; detail the top already said; a requirement scoped narrower
or wider than the issue or the maintainer's word (for example a platform named where the requirement
holds on all of them); a claim not backed by what was run.

## The test for every line

1. **Is it already said or shown?** A restatement goes.
2. **Would the reader miss it?** If nothing goes wrong without it, delete it. Deleting beats rewording.
3. **Is it the plain way to say it?** What happened, what to do, in the project's own words.
4. **Is it still true?** After a rewrite compare every number, name and claim with the version before: the smoother
   sentence may say something else.

## Signs to look for

From [Wikipedia's Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing) and
[Graphite's counts for each model](https://graphite.io/research/ai-tells), read in December 2026. The signs change with every
model: the famous words of 2023 are rare now, and the habits below replaced them.

- **Saying that it matters:** "this matters because", "why X matters", "worth noting", "the key point". Write the
  consequence instead: "if the save fails, you lose two hours".
- **Calm praise:** practical, steady, dependable, thoughtful, genuine, meaningful, clear. It rates and does not describe.
- **Loud praise:** crucial, pivotal, robust, seamless, comprehensive, leverage, delve, showcase, underscores.
- **Avoiding "is" and "has":** serves as, stands as, features, boasts, offers.
- **Correcting what nobody thought:** "not just X, but Y", "not X, it's Y", "rather than simply", "less like X, more like Y".
- **Announcing and summing up:** "this guide explains", "the result is a …", "in plain terms", "taken together", "the takeaway".
- **Assuring instead of reporting:** "ensured compliance", "improved clarity and robustness", "all claims verified". Say what
  changed, and name a check only if it was run.
- **Even rhythm:** every sentence and paragraph equally long. Vary it by what the thought needs, not with random fragments.
- **Trailing clauses that add a claim:** ", ensuring…", ", making it…", ", which means…".
- **Reflex threes** and lists padded to look complete.
- **Hedges and fillers:** please note, great question, happy to, "may help in some cases". A casual "just" or "pretty" is how
  people write, and an honest limit ("not tested on Linux") stays.
- **Praise and thanks as padding:** "Thanks for this", "solid work", "saved us a lot of digging",
  "great catch". One short, specific thanks at the end of a reply to a contributor is expected.
- **Chat leftovers:** "Certainly", "I hope this helps", "let me know if", emoji, stray `**`,
  "🤖 Generated with…" footers.
- **Two sentences where one says it**, and explaining the mechanism when the reader needs only
  the outcome.

UI copy: one plain fact per line, no welcome text, no tooltip that repeats its label.

## What is fine

- **Signs alone.** One word in a plain, useful sentence is fine, and so is a dash. Judge the line, never its origin;
  never call text AI-written and never suggest evading a detector.
- **Facts that change a decision:** what is lost, that it cannot be undone, what was not verified,
  how to recover. Keep the fact and trim the sentence.
- **The project's own terms**, command names, file paths, quoted error text.
