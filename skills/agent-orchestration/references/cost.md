# Model and effort cost

Weigh cost per finished task, not per call. Sources: Anthropic's pricing and cost-optimization pages and its model-choice post; prices checked 2026-12-30. Figures are directional, several from single runs. The effort multipliers and solve rates of Opus and Sonnet were measured on 5.5; 5.6 costs the same per token but recalibrates its effort levels, so take them as unmeasured there.

Token use by effort, × the model's default effort in Claude Code (bold):

| Model | Price in/out per M tokens | low | medium | high | xhigh | max |
|---|---|---|---|---|---|---|
| Opus 5.6 (multipliers of 5.5) | $4 / $20 | 0.7× | **1.0×** | 1.5× | 2.5× | 5.2× |
| Sonnet 5.6 (multipliers of 5.5) | $2 / $10 | 0.9× | **1.0×** | 1.9× | 3.5× | 10.2× |
| Haiku 5.5 | $0.10 / $0.50 (over 100K prompt: $0.50 / $2.50) | 0.7× | **1.0×** | 1.9× | 3.9× | 8.3× |
| Fable 5.2 (multipliers not yet measured, default medium in Claude Code) | $8 / $40 | — | **—** | — | — | — |

Measured on coding (Anthropic, Opus and Sonnet 5.5):

| Run | Cost per task | Solved |
|---|---|---|
| Opus low / medium / high / xhigh | $0.11 / $0.21 / $0.29 / $0.74 | 87 / 93 / 95 / 97% |
| Sonnet medium / high | ~$0.06 / ~$0.10 | ~81 / 88% |

Haiku costs about 0.1× Sonnet per correct reasoning answer, at a few points less accuracy. Cache reads cost $0.20 per M on Opus and Fable, $0.10 on Sonnet, and $0.01 on Haiku ($0.05 over 100K). Opus at low matches Sonnet at high on solve rate and cost per solved task.

Use the lowest effort that meets the bar, and xhigh or max only where they earn their multiple (Opus xhigh solved 2 points more than high on coding). Where a checker exists (tests, lint, a validator), run at low or medium and re-run only the failures one level up: Opus low with failures re-run at high passed about 97% at $0.17 a task, against 95.3% at $0.29 for all-high. An Opus lead with up to 25 Sonnet workers cost about a third less than Opus alone at default effort for about the same score; orchestration pays only for work larger than one context window.
