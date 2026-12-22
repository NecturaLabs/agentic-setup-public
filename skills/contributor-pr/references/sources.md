# Sources

Read on 2026-11-20. Re-read a source when it decides a recommendation; GitHub's Actions behaviour
in particular changed several times in 2025 and 2026.

| Source | Decides |
|---|---|
| GitHub, approving workflow runs from forks: https://docs.github.com/en/actions/how-tos/manage-workflow-runs/approve-runs-from-forks | What an approval runs; review "Files changed", above all `.github/workflows/`, first; awaiting runs expire after 30 days |
| GitHub, repository Actions settings: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository | The fork-run approval levels, up to "all external contributors"; fork runs get a read-only token and no secrets |
| GitHub, secure use reference: https://docs.github.com/en/actions/reference/security/secure-use | Least-privilege tokens, SHA pinning, script injection, no self-hosted runners on public repositories |
| GitHub Security Lab, preventing pwn requests (2021-08-03): https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/ | `pull_request_target` and `workflow_run` with untrusted code; artifacts as untrusted input |
| GitHub changelog, `pull_request_target` uses the default branch's workflow (2025-11-07, effective 2025-12-08): https://github.blog/changelog/2025-11-07-actions-pull_request_target-and-environment-branch-protections-changes/ | Which workflow a privileged trigger runs |
| GitHub changelog, safer `pull_request_target` defaults for `actions/checkout` (2026-06-18, updated 2026-07-15): https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout/ | `allow-unsafe-pr-checkout` as a red flag; SHA-pinned versions do not get the backport |
| GitHub changelog, workflow execution protections GA (2026-09-17): https://github.blog/changelog/2026-09-17-workflow-execution-protections-in-github-actions-generally-available/ | Actor and event allowlists |
| GitHub changelog, `pull_request_target` blocked by default in public repositories from 2026-12-02 (2026-11-02): https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/ | Whether a repository still relies on the old trigger |
| GitHub, allowing changes to a fork's PR branch: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/allowing-changes-to-a-pull-request-branch-created-from-a-fork | What "allow edits by maintainers" grants |
| GitHub, dependency review: https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/about-dependency-review | Added and changed dependencies, lockfiles, licences and advisories in a PR |
| OpenSSF Scorecard checks: https://github.com/ossf/scorecard/blob/main/docs/checks.md | Dangerous-Workflow (critical), Binary-Artifacts, Token-Permissions, Pinned-Dependencies |
| Trojan Source, CVE-2021-42574 and CVE-2021-42694: https://trojansource.codes/ ; GitHub's bidi warning (2021-10-31): https://github.blog/changelog/2021-10-31-warning-about-bidirectional-unicode-text/ | The hidden-Unicode scan |
| Russ Cox, timeline of the xz open-source attack (2024): https://research.swtch.com/xz-timeline | Trust signals: payloads in test fixtures, pressure from new accounts, escalating scope |
| Cargo, build scripts: https://doc.rust-lang.org/cargo/reference/build-scripts.html | `build.rs` runs at build time |
| Aikido, PromptPwnd (2025-12-04): https://www.aikido.dev/blog/promptpwnd-github-actions-ai-agents | Untrusted issue and PR text injected into AI agents' prompts |
| GitHub, security architecture of agentic workflows: https://github.blog/ai-and-ml/generative-ai/under-the-hood-security-architecture-of-github-agentic-workflows/ | Least privilege, no secrets, staged writes for agents reading untrusted input |
| Linux kernel, coding assistants and generated content (last changed 2026-07): https://raw.githubusercontent.com/torvalds/linux/master/Documentation/process/coding-assistants.rst ; https://raw.githubusercontent.com/torvalds/linux/master/Documentation/process/generated-content.rst | The human certifies the DCO; transparency; undefendable submissions may be rejected |
| Kubernetes, pull request guide: https://www.kubernetes.dev/docs/guide/pull-requests/ | AI disclosure, authors who can explain their change, CLA before merge, `/ok-to-test` for outside PRs |
| Open-source AI contribution policies (community list, last item 2026-08-27): https://github.com/melissawm/open-source-ai-contribution-policies | The range of project policies; follow the project's own |
| Developer Certificate of Origin: https://developercertificate.org/ | What a sign-off certifies |
| opensource.guide, best practices for maintainers: https://opensource.guide/best-practices/ | Written acceptance criteria, issue before PR, declining kindly, not leaving PRs open out of guilt |
| Google engineering practices, the standard of code review and speed: https://google.github.io/eng-practices/review/reviewer/standard.html ; https://google.github.io/eng-practices/review/reviewer/speed.html | Approve once code health improves; label optional points; a fast first response |
| GitHub, rulesets: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets | Required checks on an up-to-date branch, stale approvals, last-push approval |
| GitHub, merge methods: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/about-pull-request-merges | What squash and rebase do to authorship and history |
| GitHub, commits with multiple authors: https://docs.github.com/en/pull-requests/committing-changes-to-your-project/creating-and-editing-commits/creating-a-commit-with-multiple-authors | The `Co-authored-by:` trailer |
| GitHub, linking a PR to an issue: https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue | Closing keywords work only on the default branch |

Not confirmed at a primary source: the date of GitHub's "all external contributors" approval
option; whether the kernel still asks for an `Assisted-by:` trailer; the local-isolation recipe in the
safety gate, which is this skill's own synthesis rather than any guide's.
