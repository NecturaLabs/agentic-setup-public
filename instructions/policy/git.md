# Git and issues

For any agent committing, branching, opening a pull request or handling issues. The commit guards are in
`~/.agents/AGENTS.md`.

- Every problem found is fixed or reported; "out of scope" and "predates my change" are reasons to report, never to stay
  silent. Fix what the task's change can carry; report what would swamp it with `file:line` and a size.
- Use the repository's actual default branch and its branch naming; where it has none, multi-commit work goes on a `feature/`,
  `bugfix/`, `refactor/`, `docs/`, `test/` or `chore/` branch, in a worktree when it runs alongside other work.
- Worktrees live inside the project, at `<project>/.claude/worktrees/<name>`, git-ignored there. Clean up only worktrees and
  branches you created, once merged, with `git worktree remove` then `git branch -d`, never `rm -rf`.
- Update a checkout with `git merge --ff-only`. If it has local changes or cannot fast-forward, leave it and report why.
- Conventional Commits: `<type>(<scope>): <imperative summary>`, subject ≤72 characters, body wrapped at 72 saying what and
  why. Atomic, every commit buildable, never `WIP`.
- A pull request is one focused change: a refactor is split from a behavior change. Its body follows the repository's
  template; otherwise **Summary**, **Issue**, **Review focus**, **Verification** (what ran and what it showed) and
  **Not verified**. Review the diff yourself before asking for review, and edit the body whenever the change does.
- `Closes #N` closes an issue only when the PR merges into the default branch.
- One comment per round on a pull request or issue: a correction edits the comment already posted.
- Issues are the backlog: file, groom and close them through `necturalabs:backlog-maintenance`, never as a task list in a
  Markdown file, and close each with its evidence.
- The stash stack is shared by every worktree and session: `git stash push -m <unique tag>`, then `git stash apply <its SHA>`
  and drop that entry; never a bare `git stash pop`.
- Undo your own changes with `git restore <path>`, or delete the files you created.
