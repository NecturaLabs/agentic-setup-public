# Judging, checking and fixing

## Contents

- The judges
- What the total means
- The fact check
- From a lost point to an edit
- When judges disagree

## The judges

- **Fresh each round.** Someone who has seen the last version rates the change, not the text. Never yourself: the author forgives.
- **Two models**, for example a large one at medium effort and a smaller one at high effort. They miss different things.
- **The message is short**: "You are an independent judge. Follow `<work>/round-N/brief.md` exactly. Your name is `a`." Leave out the
  target, earlier scores, your reasons and other judges' answers: each steers the score.
- **Without subagents**, run a separate headless session for each. Where even that is missing, rate it yourself from the brief and call the
  result a self-assessment, not a rating.

A judge that reports a check it could not have made, or quotes words the skill does not contain, has failed. Rename its file to
`void-<name>.json`, ask a new one and say so in the report. A low score is no such reason, and a 100 is held to the same test.

## What the total means

20 points come from the script's checks, 40 from the description, 40 from the body. In each part a score of 1 is worth nothing and a 5
everything, so one 4 in *conciseness* costs 3 points of the total and one 4 in *completeness* 3.5. The weights are those of Tessl's default
review rubric. The checks stand in for the validation of its hosted service, which has its own list: 100 here predicts that rating and does
not replace it.

The rubric reads quality, not truth. A skill can be 100 and wrong, which is why the fact check and the routing cases exist.

## The fact check

Give a fresh reader the skill's folder, the earlier version if there is one, and this list. Ask for `file:line`, the evidence and an exact
replacement for each fault:

1. **Commands, flags, paths, settings and names** exist in the version named: run them where that is safe, else read the tool's help or
   source.
2. **Numbers and claims** match the page they cite, unit and condition included. Is it what the source counts?
3. **Links** open the page they promise, not only some page.
4. **Pages agree** with each other and with `SKILL.md`: the same limit, order and name everywhere.
5. **Nothing was lost.** Compare with the earlier version: name each rule that no file holds any more.
6. **It is current**: versions, prices and "best" tools as of today, with the date where they will age, in a reference and not in the body:
   the rubric takes a point for it there.

What could be read but not run is reported in those words.

## From a lost point to an edit

| Lost in | Usual cause | Edit |
|---|---|---|
| Specificity | "Helps with", "manages" | The three to six things it does, as verbs in the third person |
| Trigger terms | The author's words, not the user's | What people type: the complaint, the synonym, the file type. Exchange, since 1024 characters is the limit |
| Completeness | No "Use when" | "Use when" with situations, then "Not for" |
| Distinctiveness | A neighbor could claim the request | Name the neighbor and what goes there |
| Conciseness | One fact in two places; a sentence that says what a table shows; what any model knows | Keep the place where it is needed first. Merge two half rules into one |
| Actionability | "Configure it properly"; a command that needs files only another page creates | The whole command, or only the pointer to where it is whole. One worked example with real numbers |
| Workflow | Steps without an end | *Done when* for each, and where to return on failure |
| Disclosure | Detail of one mode in the body; a page nothing links | Move it to a page for that mode, linked where the mode is chosen |

Do all edits of a round together, read the file once from the top, then start the next round. A description at its limit loses a word for
each one it gains: drop the least likely trigger, not the exclusions.

## When judges disagree

The lower one names words that can be read in two ways, so treat them as real. If two judges want opposite edits, look for the wording that
satisfies both, usually by moving a passage instead of cutting it. The same point lost in two rounds after an edit means that the edit
treated the wording and not the cause.
