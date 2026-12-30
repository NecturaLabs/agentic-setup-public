# Eval results

The routing evals under `evals/` run with `claude plugin eval .` when a maintainer asks for a run. Each run is recorded here,
newest first, so a routing regression shows up as a change between runs.

Each case runs three times in two arms: with this plugin, and without it as a baseline. Every run starts in an empty workspace
with read-only tools and none of the user's own settings or instruction files, so a judge-graded prompt carries any code or
diff it refers to.

```sh
bash scripts/fetch-eval-plugins.sh
claude plugin eval . --judge-model sonnet --keep-temp
```

The default judge answers in one word and misread two to three of 100 answers when it was measured against 138 labelled ones; `sonnet` misread
none. `--keep-temp` keeps the traces; without it only the scores remain. A run that stops early can leave sandbox folders with an
unreadable `sealed` folder: `chmod -R u+rwx` them before removing them.

## Results

Every skill of this repository has been run since 6.0.0, each in the section below that names it. The cases of third-party plugins are not run.

### 2026-12-30: the 17 skills not measured before, 6.11.2

Claude Code 2.1.358, Opus 5.6, `--ablation none`, three runs per case, more for a case that was changed.

| Skill | Cases passing every run |
|---|---|
| `agent-sweatshop`, `agent-sync`, `contributor-pr`, `estimate-time` (six cases), `hyprland-windows`, `open-source-repo`, `plain-writing`, `project-docs`, `self-control` | all, as they were |
| `antigravity-lanes`, `remote-worker` | 5 of 5, with the stronger judge |
| `agent-orchestration`, `app-ui-design` | 5 of 5, after one case each was repaired |
| `claude-lanes`, `codex-lanes`, `project-setup` | 5 of 5, after a fix in the skill |
| `open-project-terminal` | 5 of 5, after a fix in the skill and in one grader |

- The first run used the default judge. `sonnet` then read all 87 judged answers again: nine failures and two passes were the
  default judge's error.
- A second reading held 120 answers of the cases that must fire against the whole skill: 114 followed it, and four of the six others were
  `project-setup`. It left out the project's own skills, and some of the repository basics, without a word. Its list of choices now names
  both, and three new graders ask for the skills, the reviewer agent and the basics. Of nine runs before the fix one named them all, of twenty
  after it all did.
- `codex-lanes` and `claude-lanes`, where the agent could not start the lane itself, handed over a launch without the allowance check, the closed
  stdin or the brief. Both now say that the whole launch is handed over.
- `app-ui-design-explicit` used a slash command, which loads a skill without the tool call that the grader counts. `agent-orchestration-negative`
  asked for a short answer without saying how short. The grader of `open-project-terminal-ambiguous` passed a
  launch, which no run can make, or a question in one line, but not the command for the launch.

### 2026-12-30: `game-development`, 6.11.1

Claude Code 2.1.358, Opus 5.6, judge Sonnet, `--ablation none`, run from a copy of the tree.

| Case | 6.11.0, its own graders | 6.11.0, the new graders | 6.11.1 |
|---|---|---|---|
| `-explicit` | 3 of 3 | not run | 3 of 3 |
| `-implicit` | 3 of 3 | 1 of 4 | 13 of 13 |
| `-contextual` | 3 of 3 | not run | 3 of 3 |
| `-negative` | 3 of 3 | unchanged | 3 of 3 |
| `-ambiguous` | 3 of 3 | unchanged | 3 of 3 |
| `-visual-acceptance` | 1 of 3 | 0 of 3 | 13 of 13 |

- All 119 judge votes of the 6.11.1 runs were unanimous. The skill loaded in 50 of 50 further short runs of the sign-off request.
- The skill was at fault. No answer on 6.11.0 asked for a known bad pose among the judge's pictures: one line of the page says so, and its example
  of a report left it out. Asked which engine to use, most answers skipped the survey without a word.
- The graders were at fault too. The routing cases saw only that the skill loaded, not that it was followed. The sign-off case had one grader for
  four conditions; it passed an answer without the bad pose and failed answers that had everything. Each condition has its own grader now.
- A sentence cut as a repetition brought the silent skipping back in 2 of 6 runs. Three runs had not shown it. After an edit, repeat the case that
  the edited text serves about ten times.

### 2026-12-30: `game-development`, `skill-evaluation` and `agent-instructions`, 6.10.0

Claude Code 2.1.358, three runs per case, `--ablation none`, run from a copy of the tree because the tool refuses hard-linked build files.

| Skill | Cases passing all three runs |
|---|---|
| `game-development` | 5 of 5 |
| `skill-evaluation` | 5 of 5, after two cases were repaired |
| `agent-instructions` | 3 of 5; routing right in all 15 runs |

- `skill-evaluation-ambiguous` asked for the wording of a file that the empty workspace does not have. The prompt now asks the question itself.
- The grader of `skill-evaluation-explicit` failed answers for judges "that never ran", which it cannot see. The traces show that two ran in each
  run read. It now asks for what the answer shows: the faults, the edits, and what costs the points.
- `agent-instructions` ran as the closest neighbor of the new skill, which took none of its requests. One run each of `-ambiguous` (too long an
  answer) and `-negative` (a remark on the file) failed the grader of the answer. Neither the skill nor its cases were changed.

### 2026-12-22: six skills

Claude Code 2.1.354, Opus, three runs per case, `--ablation none` (with the plugin only, so there is no baseline to compare).

| Skill | Cases passing all three runs |
|---|---|
| `agent-instructions` | 5 of 5 |
| `backlog-maintenance` | 5 of 5, after a fix |
| `debugging` | 5 of 5, after a fix |
| `independent-review` | 5 of 5 |
| `memory-hygiene` | 5 of 5 |
| `testing` | 5 of 5, after a fix |

- `backlog-maintenance-contextual` failed because its prompt named a file that the empty workspace does not have. The prompt now
  carries the file. Only that case was run again.
- `debugging-contextual` had the same fault. With the evidence in the prompt it still failed: the model diagnosed a bug that was
  one item in a list without the skill. The skill's description now covers that, and all five cases were run again.
- `testing-negative` failed although the skill correctly stayed out. Its prompt asked what the test covers before a change, so the answers
  also named what it does not cover, which the judge counts as test work. The prompt now asks only what the test does. The judge's
  criterion is unchanged. Only that case was run again, on 6.2.0.
