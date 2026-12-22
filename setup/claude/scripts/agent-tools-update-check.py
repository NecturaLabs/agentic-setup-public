#!/usr/bin/env python3
"""SessionStart hook: keep the agent tools on upstream's latest without a scheduler. At most once a
day it starts the necturalabs marketplace's scripts/update-agent-tools.sh (Claude Code and Codex
marketplaces and plugins, the tools.sh MCP servers) detached, so the session never waits for it;
its output goes to AGENT_TOOLS_UPDATE_LOG. Silent; never fails a session.
"""
import os
import subprocess
import sys
import time
from pathlib import Path

INTERVAL_S = 24 * 3600
HOME = Path.home()
SCRIPT = HOME / ".claude/plugins/marketplaces/necturalabs/scripts/update-agent-tools.sh"
STAMP = HOME / ".local/state/agentic-setup-public/agent-tools-update.stamp"
LOG = Path(os.environ.get("AGENT_TOOLS_UPDATE_LOG") or STAMP.with_name("agent-tools-update.log"))


def main():
    if not SCRIPT.is_file():
        return
    try:
        if time.time() - STAMP.stat().st_mtime < INTERVAL_S:
            return
    except OSError:
        pass
    STAMP.parent.mkdir(parents=True, exist_ok=True)
    STAMP.touch()
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a") as log:
        log.write(time.strftime("== %Y-%m-%dT%H:%M:%SZ\n", time.gmtime()))
        log.flush()
        subprocess.Popen(["bash", str(SCRIPT)], stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                         start_new_session=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:  # a broken setup must never block a session
        pass
    sys.exit(0)
