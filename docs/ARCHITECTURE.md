# Architecture

Kilden is a Node server with a React interface. It starts ComfyUI for images and raw 3D models, Blender to finish the models, and Claude Code or a local language model to write prompts. There is no database: every asset is a folder with an `asset.json`.

```mermaid
flowchart LR
  Web[web: React] -->|HTTP and events| HTTP[server/http]
  Agent[AI agent] --> MCP[server/mcp.ts] --> HTTP
  Unity[unity: editor plugin] --> HTTP
  HTTP --> Jobs[server/jobs]
  HTTP --> Library[server/library]
  Jobs --> Library
  Jobs --> Writer[server/writer]
  Jobs --> Engines[server/engines]
  Engines --> ComfyUI
  Engines --> Blender[blender/*.py]
```

## Folders

| Folder           | Contents                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `server/http`    | Web server, API routes, access control, thumbnails                                                                     |
| `server/jobs`    | Queue and the stages of a job                                                                                          |
| `server/library` | Assets on disk: search, edit, trash, export, and the upgrade from version 1                                            |
| `server/engines` | ComfyUI process and graphs, Blender calls                                                                              |
| `server/writer`  | Prompt writer (Claude or local) and Claude's review of finished models                                                 |
| `server/catalog` | Kinds, styles and the choices each kind offers                                                                         |
| `server/setup`   | What has to be installed, health check, installer                                                                      |
| `shared`         | Types that the server and the interface share                                                                          |
| `web/src`        | Interface: `pages`, `stage` (large preview), `progress` (waiting animation), `components`, `lib`                       |
| `blender`        | `finish.py` cleans a model, `rig.py` adds the skeleton, `build.py` runs shape scripts, `turntable.py` renders previews |
| `workflows`      | ComfyUI workflow for 3D. `server/engines/graphs.ts` refers to its node numbers                                         |
| `scripts`        | Command line tools behind the `npm run` commands                                                                       |
| `unity`          | Editor plugin                                                                                                          |
| `rig`            | KayKit skeleton and animations                                                                                         |
| `examples`       | Assets that a new library starts with                                                                                  |

## A job

A job runs through some of these stages: **write** the prompt, **draw** designs, make the raw **model**, **finish** it in Blender, **check** it against the design, and **repair** it if the score is below 6. Each stage saves its result in the asset, so nothing that is finished gets lost when a later stage fails or the studio closes.

Work that needs the same resource waits in a lane: there is one for the graphics card, one for Blender and one for the prompt writer. This way the next prompt is written while the graphics card is still busy.

**Finishing** a model means: remove hidden surfaces and loose pieces, straighten it, put the base at zero, scale it to meters, reduce the triangles, bake the textures, and render a poster and a turntable with 24 views. The raw model stays, so size and direction can change later without the graphics card.

**Repairing** tries another seed or engine, or lets Claude rebuild simple objects with a shape script. The best result by score stays. `blender/script_guard.py` only accepts a small set of commands in these scripts, without files or network.

## Files of an asset

Everything is in `data/library/<id>/`; deleted assets move to `data/trash`.

| File                                                | Contents                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `asset.json`                                        | Description, settings, statistics and file names                                      |
| `design-N.png`                                      | Designs; `chosen` in `asset.json` names the selected one                              |
| `raw.glb`                                           | Model before Blender                                                                  |
| `<id>.fbx`, `<id>.glb`                              | Finished model in meters, base at zero                                                |
| `<id>_rig.fbx`, `<id>_rig.glb`                      | Character with skeleton and the clips Idle, Walk, Run, Wave, Jump, Interact, PickUp   |
| `<id>_color`, `<id>_normal`, `<id>_metallic` (.png) | Textures. `_metallic` holds metallic in RGB and smoothness in alpha, as Unity expects |
| `poster.png`, `turntable.webp`                      | Previews                                                                              |

The FBX files do not contain textures. The Unity plugin builds the material; use GLB in other engines.

## Configuration

`config.default.json` holds the defaults and `config.local.json` what differs on this PC. The second file is not in git; setup and the Settings page write to it.

Own styles go into `data/styles.json`. `prompt` describes the look, `design` how objects should be shaped, and `matte` turns off metal and gloss:

```json
[
  {
    "id": "pastel",
    "name": "Pastel",
    "note": "Soft colors",
    "prompt": "...",
    "design": "...",
    "negative": "...",
    "matte": true
  }
]
```

## Security

- The studio only listens on this PC. With the home network option, other devices need the private key in the address, and cannot change settings that name programs or folders.
- Requests that change something need the `x-kilden` header, so that other websites cannot send them from your browser.
- Do not make the studio reachable from the internet.
