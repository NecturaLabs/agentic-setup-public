# Security policy

## Reporting a vulnerability

Report security problems privately, never in a public issue or pull request:

- on GitHub, through private vulnerability reporting (**Security → Report a vulnerability**), or
- by e-mail to support@necturalabs.com, with "Security" in the subject.

Say what is affected, how to reproduce it and what an attacker gains. Leave out real credentials and private content.

## What counts as a vulnerability

These files steer agents that can run commands, so the boundaries that matter are:

- a skill, hook or script that makes an agent act on instructions from untrusted text (a web page, an issue, a diff);
- a script that writes, deletes or links outside the paths it documents, or follows a planted link;
- a way out of the `Explore` agent's sandbox (`setup/claude/scripts/explore-readonly-guard.py`);
- a marketplace entry or `setup/tools.tsv` row that fetches from another place than the repository it names;
- a default in `setup/` that grants more than its documentation says.

A skill that gives poor advice without crossing a boundary is a normal bug: open an issue.

The working agreement and the skills are instructions to a model, not a sandbox. A model can fail to follow them. Keep your
harness's permission prompts or sandbox on.

## What happens next

1. We acknowledge the report within 7 days and say within 14 days, where we can, whether we confirm it.
2. We fix it privately in a GitHub security advisory, then publish the fix and the advisory, crediting you unless you ask us
   not to.

Please keep the details private until the advisory is published, or for 90 days from your report if that comes first.

## Supported versions

Only the latest release receives fixes.
