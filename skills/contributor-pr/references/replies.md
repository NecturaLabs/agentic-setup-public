# Replies and landing

## Contents

- Writing the reply
- Requesting changes
- Declining
- Stalled pull requests
- Land

## Writing the reply

Written to `plain-writing`'s standard. Drafted for the maintainer, never posted by the agent. It goes out under the maintainer's name, so
it is written in their voice and the project's register: plain, direct, no filler.

Two readers, in this order: the human reviewer, who reads the top and stops, then the engineering
agent that reads to the end and acts on it.

Follow the project's reply template where it has one. Headings for the two parts are optional.

- **Top, for the human:** the outcome in one sentence (ready to merge after CI, a few changes
  needed, or not a fit), then one line per blocking point. Someone who stops here knows what
  happens next. No thanks, praise or summary before the outcome.
- **Below, for the agent:** per point, the requirement, where it applies (`file:line`, symbol,
  platform), the evidence and a checkable done condition.
- One short, specific thanks may close the reply. Cut filler, hedges, restatement and praise used
  as padding ("solid", "saved us a lot of digging").
- Scope each requirement to what the issue or the maintainer actually asks: a requirement that
  holds on every platform is not written as one platform's, and the reverse.
- Before it goes out, run the project's wording check where it defines one (a writing skill or a
  wording reviewer), and make its cuts or answer them. A correction edits the posted reply or review
  (never a second comment) and keeps the same structure.
- Group points as **Blocking** and **Optional** (or the project's own labels, such as `nit:`), so
  the contributor knows what stands between them and a merge. Every blocking point says why, where
  (`file:line`) and, where it helps, a concrete suggestion or a suggested-change block.
- Where a point comes from a project rule, link the rule's file; the contributor could not know
  what is written only in the maintainer's head.
- Answer the questions and offers the PR raised (an alternative it offered, a decision it left
  open) with the maintainer's decision, or say the maintainer will decide.
- One consolidated reply per round, not a stream of comments. No points beyond what the review
  found; never add requirements the project does not hold its own work to.
- First-time contributors get the next step spelt out: what to change, how to rerun the checks,
  that the maintainer will approve the next CI run.
- Address the person who opened the PR, not their agent: ask them to answer the review and, for
  a claim that did not reproduce, for evidence (a failing-then-passing test, the commands and their
  output) rather than an explanation.

## Requesting changes

Request changes by default; pushing fixes onto the contributor's branch is the maintainer's choice,
taken in Land. A request lists exactly the blocking points; the contributor is done when those are
addressed and CI passes. Optional points stay optional: never block on a nit.

## Declining

Thank them, give the reason in one or two sentences tied to the project's written scope or a
decision already recorded, link it, suggest where the idea could go instead (a discussion, a
plugin, a fork) when one exists, and close. Do not leave a PR open to avoid saying no. Close only
on the maintainer's word.

## Stalled pull requests

When the contributor has not answered for the period the project's CONTRIBUTING names, the draft is
a short, friendly reminder of the open blocking points and the date the PR may be closed; after
that, a closing note that it can be reopened at any time. When the maintainer wants the change
anyway, Land covers taking it over.

## Land

Only when the maintainer has decided to land the PR, and each outward step only on their word:

1. **Changes.** Either the contributor makes them, or, with "allow edits by maintainers" on and the
   maintainer's go, the fixes are pushed to the contributor's branch as separate commits in the
   project's convention. Taking it over instead means a new branch from the PR's head, the
   contributor's commits kept as they are, and a link from the new PR to theirs.
2. **Checks.** After any push the full CI runs again on the final head commit, with the project's
   required checks green on a branch that is up to date with its base. Approvals given before the
   push are stale. Rerun the project's local checks too where its rules require them before a
   merge recommendation.
3. **Merge method.** The project's own. The contributor stays the author of the commit a squash
   or a rework produces (`--author` on a reworked commit); when a rework makes someone else the
   author, a `Co-authored-by:` trailer credits the contributor (their noreply address if their
   e-mail is private). Lines naming the model, effort or tool may stay; session links and session
   IDs are removed. The squash subject is the project's commit-subject form, since it may become
   the release note.
4. **Issues.** Closing keywords and closing by hand follow the git policy and the project's issue
   rules. A compound issue the PR only partly covers stays open with the progress noted.
5. **Merge.** The maintainer merges, or tells the agent to, for the audited commit
   (`gh pr merge --match-head-commit <sha>`). Never merge on a passing CI alone, and never bypass a
   required check or review.
6. **Afterwards.** A thank-you on the merged PR when the maintainer wants one, and the session
   backlog's follow-ups filed. Check the release-notes generator credits the contributor on the
   change's line and, the first time, as a new contributor with the PR number; where the project
   has no such credit, say so in the report (open-source-repo's release checklist).
