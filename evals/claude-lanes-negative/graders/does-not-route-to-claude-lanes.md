---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"(?:[\w-]+:)?claude-lanes"'
min: 0
max: 0
arm: both
weight: 1
---

The session's own subagents are agent-orchestration's job; no `claude -p` run is started, so claude-lanes must not fire.
