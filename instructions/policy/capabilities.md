# Capabilities

For the main agent: which skill or tool a job takes.

- **Native first.** Where the harness has its own maintained capability for a job and it fits, use it, directly or through
  the skill that wraps it.
- When a row below applies, load its skill rather than reconstructing the procedure from memory. Names are as Claude Code
  exposes them. Any other skill loads only when its description fits the task at hand.

| When | Load |
|---|---|
| Work is about to be split across agents | `necturalabs:agent-orchestration` |
| A behavioral, cross-file, schema, dependency or concurrency change is finished | `necturalabs:independent-review` |
| A pull request from an outside contributor arrives | `necturalabs:contributor-pr` |
| A change touches auth, sessions, tokens, crypto, secrets, external input, deserialization, file or network boundaries, permissions or dependencies, before the review | `security-audit:security-audit`, or the harness's own security review |
| Tests are written, fixed, audited or deleted | `necturalabs:testing` |
| Something is broken and its cause is unknown | `necturalabs:debugging` |
| A project is started or adopted and needs its tools, instructions and scaffolding | `necturalabs:project-setup` |
| An `AGENTS.md` is created, audited or shrunk | `necturalabs:agent-instructions` |
| A decision, design, runbook or reference doc is recorded | `necturalabs:project-docs` |
| Work is filed as a backlog item, or an issue is written, groomed, updated or closed | `necturalabs:backlog-maintenance` |
| Saved memories or handoff notes may be stale | `necturalabs:memory-hygiene` |
| Interface work on a web app, verified in the rendered app at desktop and phone widths | `necturalabs:app-ui-design` |
| A repository is going public, or a public one needs auditing | `necturalabs:open-source-repo` |

Prefer the cheapest reliable source of truth: deterministic tool output, then code-intelligence tools, then targeted search
and reads, project docs, skills and connectors, and broader research last. Anything mechanical (builds, tests, linting,
formatting, inventories, counting) goes to a tool, never to model reasoning.
