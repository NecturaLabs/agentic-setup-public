# Eval results

The routing evals under `evals/` run with `claude plugin eval .` when a maintainer asks for a run. Each run is recorded here,
newest first, so a routing regression shows up as a change between runs.

Each case runs three times in two arms: with this plugin, and without it as a baseline. Every run starts in an empty workspace
with read-only tools and none of the user's own settings or instruction files, so a judge-graded prompt carries any code or
diff it refers to.

```sh
bash scripts/fetch-eval-plugins.sh
claude plugin eval . --keep-temp
```

`--keep-temp` keeps the traces; without it only the scores remain. A run that stops early can leave sandbox folders with an
unreadable `sealed` folder: `chmod -R u+rwx` them before removing them.

## Results

No full run has been recorded for 6.0.0 or later. The skills not listed here are unmeasured on this version.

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
