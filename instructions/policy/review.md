# Review

For any agent reviewing a change, and the main agent when one is finished.

- Match review, local checks and CI monitoring to the change's risk. Prose-only docs, typos and formatting need only focused
  checks. Instructions, executable examples and other behavior-changing edits are assessed by their effect, not their file
  extension.
- Every behavioral, schema, dependency, concurrency or other substantive change gets an independent review before it is
  reported done, through `necturalabs:independent-review`: a separate context that sees the requirements and the exact diff,
  never the reasoning that produced it. One review at a checkpoint covers the batch merged since the last one. Review the diff
  yourself and fix what that finds first.
- When no separate context is allowed, review the diff yourself against the written requirements and label it a self-review.
  Never present a self-review as independent.
- When reviews keep flagging the same thing, fix the cause where it recurs: the skill, a lint rule, a test or an instruction
  file, not only the instance.
- A blocking finding gives the `file:line`, why it is wrong and how to show it fails; a disputed one is settled by evidence,
  preferably a test. Every confirmed blocking finding the change caused or exposed is resolved before done.
