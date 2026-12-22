# Review

## Contents

- Triage
- Against the project
- Verifying the contributor's claims
- Agent-written contributions
- The review pass

## Triage

- **Linked issue.** Does the PR close or reference an accepted, triaged issue, and does it meet that
  issue's acceptance criteria, all of them or the ones it says it covers? A PR without an issue for
  a project that asks for one is a process point for the reply, not a defect in the code.
- **Scope.** One focused change, as the project defines one: a refactor apart from a behaviour
  change, no drive-by edits. A PR that does several things gets a request to split, naming the
  parts.
- **Fit.** Does it fit what the project says it will and will not accept (CONTRIBUTING, roadmap,
  product rules)? A change the project's written scope excludes is a decline, with that text.
- **Form.** Branch base and name, title in the project's commit-subject form, template sections
  filled, commit messages to the project's convention, sign-off where required.
- **Age and activity.** When it was opened, the last activity on either side, and whether the
  project's promised first-response time is near, so the maintainer knows how urgent the reply is.

## Against the project

Read the project's instruction files and CONTRIBUTING as the reviewer's requirements. Check the
things contributors most often miss there: the docs every change of that kind must update, tests
in the required form, screenshots for UI changes, changelog rules, the logging and redaction rules,
the project's lint policy (an allowed lint instead of the project's suppression form), and
architecture rules such as work kept off the UI thread. Each miss is a finding at the severity the
review checklist gives it, and its reply line says where the rule is written.

## Verifying the contributor's claims

Every "tested on", "passes", "fails on main too", "no new warnings" and "fixes #N" is checked or
listed as not checked:

- Run the project's checks in isolation (the safety gate's local steps) and compare the result with the
  PR's Verification section line by line.
- Reproduce a failure the contributor calls pre-existing on the base commit. A real pre-existing
  failure goes to the session backlog as its own issue; it is not the contributor's to fix.
- New tests: they exist, they would fail without the change (revert the fix in the scratch tree
  and run them), and no existing test was weakened, skipped or deleted.
- Platform facts the PR rests on (a library returns nothing on one OS, an API behaves a certain
  way) are confirmed in the library's source or docs at the version the project pins.
- What the contributor says they could not verify becomes the maintainer's verification list, in
  the report.

## Agent-written contributions

Most pull requests are written by an agent, and the review assumes it: who typed the code does not
matter, the evidence does. No PR is rejected for being agent-written; follow the project's own
policy on disclosure where it has one, and never guess authorship from style.

- **Evidence over explanation.** An agent's description of its own change proves little. Ask for
  what can be checked: a test that reproduces the bug or pins the behaviour, the commands that ran
  and their output, and which agent and setup produced the change where the project asks for it.
- **The contributor's agent may have been steered.** It read issues, docs, web pages and
  dependencies while it worked, and any of them could have carried injected instructions. That
  raises the weight of the safety gate (sensitive paths, hidden Unicode, new hosts, dependency
  changes) for every PR, however ordinary it looks.
- **Signals worth naming** are the ones any reviewer would weigh: claims that do not reproduce,
  code the description does not account for, changes broader than the issue, tests that pass
  without exercising the fix.
- **A human stays accountable.** A person opened the PR and, where the project requires it,
  certifies the sign-off. The reply asks that person to answer the review and to stand behind the
  change; an agent's reply on their behalf is still theirs to own.
- Lines naming the model, effort or tool may carry into the merge commit; a session link or
  session ID is removed.

## The review pass

Use `independent-review`'s checklists, in that skill's `references/` folder (`review-checklist.md`,
`comment-checklist.md`, `test-gaps.md`), its verdict per requirement (here the linked issue's
acceptance criteria and the project's written rules, never the PR's own account), its one-line
finding format and its severities: CRITICAL and HIGH block, as does an unmet requirement the PR
covers, MEDIUM blocks in code the PR introduced, LOW and INFO never block. Where the project defines
its own reviewer agent, brief it with the PR's diff scope, the linked issue's criteria and the
project's rules, and none of the PR's own narrative; its findings join the audit's on the same
evidence rule. A change in the project's security-sensitive areas, or one adding input parsing,
process launches, file or network access or dependencies, gets a security pass first.

Findings carry evidence the contributor could act on: the file and line, what breaks, and the input
or sequence that shows it. A doubt that cannot name those is a question for the reply.
