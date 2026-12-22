// Runs Claude Code's skill, Codex agent and SOUL syncs (~/.claude/hooks/agents-sync-run.sh) when OpenCode opens
// a directory, so its shared and per-project skills never wait for a Claude Code session. It runs
// before setup returns, so the links exist when OpenCode reads its skills.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export default {
  id: 'agents-sync',

  async setup(ctx) {
    const directory = ctx?.location?.directory ?? ctx?.directory ?? process.cwd();
    try {
      execFileSync(path.join(os.homedir(), '.claude/hooks/agents-sync-run.sh'), [directory], {
        stdio: 'ignore',
        timeout: 15000,
      });
    } catch {
      // A failed sync leaves the previous links in place; it never blocks OpenCode.
    }
  },
};
