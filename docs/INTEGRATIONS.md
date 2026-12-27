# Integrations

Replace `<KILDEN>` with the full path of the repository. The MCP server starts the studio when it is not running.

## Claude Code

```bash
claude mcp add --scope user kilden -- node <KILDEN>/server/mcp.ts
```

To use the skill in every project, copy `.claude/skills/make-asset` to `~/.claude/skills/`.

### A note for your game project

With this in the `CLAUDE.md` of a game, Claude uses Kilden on its own:

```
When a model, character, icon or texture is needed, use the kilden MCP tools. Search with search_assets first. If nothing fits, make it with generate_asset, wait with wait_job and look at the picture with get_asset. If it is bad, use repair_asset or redraw_concepts. Always pass the real height (height_m) and this style: <storybook | lowpoly | realistic | clay | scifi>.
To add it to the project, run `await Kilden.KildenImporter.ImportAsync("<asset-id>")` in the Unity Editor, which builds a prefab, or copy the files with export_asset.
Continue with other work while an asset is being generated.
```

## Claude Desktop, Cursor and other MCP clients

Add this to `mcpServers` in their settings file:

```json
"kilden": { "command": "node", "args": ["<KILDEN>/server/mcp.ts"] }
```

## Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.kilden]
command = "node"
args = ["<KILDEN>/server/mcp.ts"]
```

## Unity

Needs Unity 2022.3 or later; tested with 6000.3.

1. Package Manager > + > Install package from disk > `<KILDEN>/unity/package.json`
2. Open **Window > Kilden**, search and click. The prefab is saved in `Assets/Kilden/<id>`; drag it into the scene.

The prefab has a material, a collider and, for characters, an Animator with all clips. Importing an asset again replaces its files and keeps the references in your scenes.

From code, use `await Kilden.KildenImporter.ImportAsync("asset-id")`, or `Kilden.KildenImporter.Import("asset-id")` in batch mode.

## Unreal, Godot, Blender and the web

Use the GLB file, which includes the textures.

## HTTP

The API is at `http://127.0.0.1:4870/api/`. `server/http/api.ts` lists the routes. Every request except GET needs the header `x-kilden: 1`.
