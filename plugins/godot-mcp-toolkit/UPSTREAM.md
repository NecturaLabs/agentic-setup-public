# godot-mcp-toolkit

A connector plugin: it holds only its manifests and `.mcp.json`, which starts `godot-mcp-server`
from `PATH`. No NPGameDev code is redistributed here.

| Piece | Upstream | Revision | License |
|---|---|---|---|
| Bridge `@npgamedev/godot-mcp-server` | https://github.com/NPGameDev/godot-mcp-server | the commit pinned in `setup/tools.tsv` (package `1.1.2`) | MIT |
| Editor add-on `godot_mcp_toolkit` | https://github.com/NPGameDev/godot-mcp-toolkit | release `v1.1.2`, commit `7291edf0e844b2d71b5b6483f8d14ae504cb18a9` | MIT |

The manifests and this file are NecturaLabs' own, under this repository's licence.

## Install the bridge

`scripts/tools.sh install godot-mcp-server` (Node.js 22 or newer) clones the bridge, checks out the
pinned commit, builds it and links `godot-mcp-server` into `~/.local/bin`.

Each Godot project carries the matching `godot_mcp_toolkit` add-on (release `v1.1.2` zip) in
`addons/`, enabled in Project Settings → Plugins. The bridge declares a toolkit floor of 1.0, so an
older add-on still connects but lacks the newer tools (`input_map_list`, `script_edit` `edits`).

## Refresh

`scripts/tools.sh status --remote godot-mcp-server` lists upstream's newest tags. To move, change
the `rev` in `setup/tools.tsv`, the revisions here, both manifests and the marketplace entry; each
machine then runs `scripts/tools.sh update godot-mcp-server` and updates every project's add-on.
