# godot-mcp-toolkit

A connector plugin: it holds only its manifests and `.mcp.json`, which starts `godot-mcp-server`
from `PATH`. No NPGameDev code is redistributed here.

| Piece | Upstream | Revision | License |
|---|---|---|---|
| Bridge `@npgamedev/godot-mcp-server` | https://github.com/NPGameDev/godot-mcp-server | newest commit (`latest` in `setup/tools.tsv`) | MIT |
| Editor add-on `godot_mcp_toolkit` | https://github.com/NPGameDev/godot-mcp-toolkit | its newest release | MIT |

The manifests and this file are NecturaLabs' own, under this repository's licence.

## Install the bridge

`scripts/tools.sh install godot-mcp-server` (Node.js 22 or newer) clones the bridge, checks out
upstream's newest commit, builds it and links `godot-mcp-server` into `~/.local/bin`.

Each Godot project carries the matching `godot_mcp_toolkit` add-on (the newest release's zip) in
`addons/`, enabled in Project Settings → Plugins. The bridge declares a toolkit floor of 1.0, so an
older add-on still connects but lacks the newer tools (`input_map_list`, `script_edit` `edits`).

## Refresh

`scripts/tools.sh update godot-mcp-server` builds upstream's newest commit, and `status --remote`
shows whether the build matches it. When the add-on has a new release, update every project's.
