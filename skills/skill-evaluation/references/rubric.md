# The rubric used without the network


Eight dimensions, each scored from 1 to 5 in whole numbers. 5, 3 and 1 are described; 4 and 2 lie between. Judge what is written, not what
was meant. After each score read the neighbors again and move if one fits better.

## Description (frontmatter)

| Dimension (id) | Weight | 5 | 3 | 1 |
|---|---|---|---|---|
| `specificity` | 0.20 | Several concrete actions that cover what the skill does | The field and one or two actions | Only vague words |
| `trigger_term_quality` | 0.30 | The words users say, with synonyms, complaints and file types | Some of them, common variants missing | Jargon or nothing anyone would type |
| `completeness` | 0.35 | What it does and, in so many words, when to use it | What is clear, when is missing or implied | Neither |
| `distinctiveness_conflict_risk` | 0.15 | A clear niche, with neighbors excluded | Could be taken for a similar skill | Fits almost any request |

- Without "Use when" or words to that effect, `completeness` is 3 at most. A skill that only the user can start needs no "when".
- First or second person ("I can", "you can") costs one point in `specificity`.
- Length earns nothing; claims the body does not keep cost `specificity`.

## Content (body)

| Dimension (id) | Weight | 5 | 3 | 1 |
|---|---|---|---|---|
| `conciseness` | 0.30 | Every sentence changes what a capable agent does | Mostly, with passages to trim | Long explanations of common knowledge |
| `actionability` | 0.30 | Commands and examples that work as written and cover the usual cases | Direction with gaps the agent must guess | Describes instead of instructing |
| `workflow_clarity` | 0.25 | Steps in order, each with a check, and a way back on failure | Steps in order, checks missing | No order |
| `progressive_disclosure` | 0.15 | An overview that says which page to read when, one level deep | Pages exist, badly signaled, or detail sits in the body | One wall of text, or pages behind pages |

- Something said twice, in the body or in a page the body points to, costs `conciseness`.
- A command that is wrong, or that needs a file nobody created, costs `actionability`.
- Work that deletes, overwrites or runs in bulk without a check caps `workflow_clarity` at 3.
- A skill of one task under 50 lines can have 5 in the last two without steps or pages.
- Dates and versions cost nothing where they say when a fact was checked; they cost `conciseness` where the text will be wrong next month.
