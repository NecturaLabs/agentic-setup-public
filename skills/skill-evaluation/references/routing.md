# Does it fire, and does it help?

A perfect text that never loads is worth nothing. Routing is decided by the description alone, among all the others that are installed.

## Five cases

| Case | The request | Must |
|---|---|---|
| explicit | Names the skill or its job | fire |
| implicit | A natural request without its name | fire |
| contextual | The trigger is one step of a larger task | fire |
| negative | The closest neighbor's work | not fire |
| ambiguous | Borderline, such as a one-line question in the skill's field | meet the answer you wrote down for it: how much work is right here, whether it fires or not |

Write them as a user would type them, never with words copied from the description. The negative one is worth most: take the neighbor most
likely to be confused with it. Put any file or log the request mentions into the prompt, since each run starts in an empty folder.

## With Claude Code

Cases live in the plugin's `evals/` folder, each with `prompt.md` and a grader. A skill outside a plugin: copy it to
`<scratch>/plugin/skills/<name>`, add `<scratch>/plugin/.claude-plugin/plugin.json` with `{"name": "rating"}`, and put `evals/` beside
`skills/`.

```markdown
<!-- evals/invoice-export-implicit/prompt.md -->
---
name: invoice-export-implicit
description: "Asks for last month's bills as a spreadsheet; no skill is named."
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

My accountant wants every bill from November in one spreadsheet. Can you do that?

<!-- evals/invoice-export-implicit/graders/fires.md; for the negative case min: 0 and max: 0 -->
---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"(?:[\w-]+:)?invoice-export"'
min: 1
weight: 1
---

A spreadsheet of bills is this skill's job, so it must fire.
```

The two comments name the files and are not part of them: frontmatter starts on a file's first line.

```sh
claude plugin eval . --trust-plugin --no-publish --ablation none -j 3 --judge-model sonnet --case 'invoice-export-*' --output-dir <scratch>/evals
```

- Only for a plugin you trust: it runs as the user. It costs one agent run for each case and repeat, 15 here, plus the graders' model calls.
- `--no-publish` keeps the report on this machine. Keep the default threshold of 1.0: every case still runs, and the command exits 1 when
  one falls short. A lower one counts weak cases as passed.
- It loads this plugin alone, so a clash with other installed skills stays unmeasured: check that as under "In any other harness".
- Version 2.1.358 refused a folder with hard-linked files, such as Rust build output. Run it from a copy of what Git knows:
  `mkdir -p <scratch>/copy && git ls-files -co --exclude-standard -z | tar --null -cf - -T - | tar -xf - -C <scratch>/copy`.

**Loaded is not followed.** A `tool_used: Skill` grader passes an agent that loaded the skill and then ignored it. For each case that must fire,
add what following looks like: the page it has to read (`tool: Read` with the page in `input_match`), and one `type: llm` grader for each thing
the answer must do or name. Run the same graders on the version before, where there is one: one that passes there too
says nothing about your change.

- **One fact for each grader.** The judge answers in one word. Given four conditions at once, it passed answers that lacked one and failed answers
  that had all. Say what counts, and never list in FAIL what a good answer may also contain.
- **A pattern only for a fixed string.** `type: regex` finds words, not claims: "the feet do not slide" matches a search for sliding feet.
- **Doubt a split vote first.** Read the answer. The default judge misread two to three of 100 answers, `sonnet` none of 138 (2026-12-30).
- **Three runs miss a fault of one in five about half the time.** After an edit, repeat the case it serves ten times, a sentence cut as a repetition included.

**Does it help?** Leave out `--ablation none`: each case then also runs without the plugin, and the difference is what the skill adds. That
needs graders that judge the answer (`type: llm`, with PASS and FAIL in words), not only whether it fired. No difference means that the
model already knew it, and the skill can go.

## In any other harness

Give a fresh agent the names and descriptions of all installed skills and one request at a time, and ask which it would load, if any. Three
runs for each case. Report it as a simulation: the real harness may cut long lists or weigh them differently.

## When a case fails

- **Did not fire:** put the user's words for that request into the description, near the start of "Use when".
- **Fired wrongly:** name that work and its owner under "Not for". If that does not help, two skills claim the same job: say so.
- **Fired in two of three runs:** a failure. The wording is on the edge.
- **The case was at fault:** the prompt names a missing file or leaves the answer open, or the grader asks for what its judge cannot see (it
  reads the last message, not the steps). Repair that, never lower the standard, and say so in the report.

After a change to the description, run all five again: one gained trigger often costs a boundary.
