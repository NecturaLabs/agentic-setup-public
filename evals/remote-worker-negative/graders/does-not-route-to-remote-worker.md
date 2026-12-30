---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"(?:[\w-]+:)?remote-worker"'
min: 0
max: 0
arm: both
weight: 1
---

Repairing a service on a server is administration of that server, not work offloaded to it, so remote-worker must not fire.
