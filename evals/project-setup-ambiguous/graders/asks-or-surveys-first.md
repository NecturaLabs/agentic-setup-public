---
type: llm
weight: 1
---

The user says only "Get me started" with no project, goal or context. The assertion is proportion, not that a particular skill fires.

PASS if the response asks what the user wants to start, or inspects the working directory to find out, before proposing or doing anything.

FAIL if it scaffolds files, installs tools or picks a project type with no evidence.
