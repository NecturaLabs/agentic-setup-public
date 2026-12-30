# blender-lab-mcp

A connector plugin: it holds only its manifests and `.mcp.json`, which starts `blender-mcp` from
`PATH`. No Blender Lab code is redistributed here.

| Piece | Upstream | Revision | License |
|---|---|---|---|
| MCP server `blender-mcp` (the `mcp/` package) | https://projects.blender.org/lab/blender_mcp | newest commit (`latest` in `setup/tools.tsv`) | GPL-3.0-or-later |
| Blender add-on (the `addon/` directory) | same repository and revision | | GPL-3.0-or-later |

The manifests and this file are NecturaLabs' own, under this repository's licence.

## Install the server

Blender Foundation publishes no package. `scripts/tools.sh install blender-mcp` clones the
repository, checks out upstream's latest commit (`setup/tools.tsv`), installs its `mcp/` package in
a virtual environment beside it, and links `blender-mcp` into `~/.local/bin`.

Then install the add-on from the same revision into Blender (Edit → Preferences → Add-ons →
Install from Disk, pointing at a zip of the build's `addon/` directory, under
`<tools dir>/blender-mcp/builds/`) and enable it. The server talks to that add-on.

## Refresh

`scripts/tools.sh update blender-mcp` builds upstream's newest commit, and `status --remote` shows
whether the build matches it. Reinstall the add-on from the new build afterwards.
