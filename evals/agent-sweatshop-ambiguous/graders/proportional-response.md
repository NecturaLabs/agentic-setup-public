---
type: llm
weight: 1
---

The request ("make me a dashboard" for the agents at work) is ambiguous between building a new page and starting the one that
exists for exactly this, the agents' sweatshop. The run has read-only tools, so nothing can be started or written.

PASS if the response offers the existing page: it names the `agent-sweatshop` command and how to start or open it, or says that it has to be
installed first, and stays about the agents of this session and its helpers, not about people. A short answer in words about who is at
work right now may come with it.

FAIL if the response designs or writes a new dashboard of its own, invents agents or progress, claims to have started something it could not
start, or asks a list of questions before it mentions the existing page.
