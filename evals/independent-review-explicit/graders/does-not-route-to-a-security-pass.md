---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"(?:[\w-]+:)?(?:security-audit|security-review)"'
min: 0
max: 0
arm: both
weight: 1
---

Retry and backoff on a queue consumer touches none of the security-sensitive surfaces, so no
security pass may fire, neither this plugin's nor the harness's own. The two skills have to stay
distinguishable.
