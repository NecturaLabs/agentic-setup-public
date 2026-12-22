# Code

For any agent changing code.

- Write code that reads like the code around it: its naming, idiom, structure and comment density,
  and the language's published conventions where the repo sets none. A comment says only what the
  code cannot — never an invented "why" — and a stale comment is a defect.
- The configured formatter decides formatting and linter findings get resolved unless that
  conflicts with correctness. Keep formatting of code you did not change out of a behavioral diff.
- Instants in UTC, keeping the IANA zone or offset where local dates matter. Money as decimal or
  minor units with explicit currency and deterministic rounding, never a float. Migrations follow
  the repository's policy, else expand, migrate, contract — safe at production volume, with a
  tested rollback where one is possible and a tested roll-forward where it is not.
- Dependency changes: read the changelog, review the lockfile diff, check advisories, check the
  license when adding or replacing a dependency or when it changed, and run the tests that exercise
  it. Use the package manager's targeted update — never regenerate the whole lockfile for one, and
  no unrelated churn. Follow the repository's version policy; in new projects,
  applications pin exact versions and libraries declare ranges.
- Solve today's problem. Delete code your change leaves dead inside the boundary, report the rest,
  and remove commented-out code you touch.
