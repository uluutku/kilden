<p align="center"><img src="docs/images/building.webp" alt="Kilden's Building page: a cottage with choices for style, type, roof and height" width="100%"></p>

# Kilden

**English** · [Türkçe](README.tr.md)

**A game asset studio that runs on your own graphics card.** Describe what you need or drop in a picture, and get a game-ready 3D model, a rigged character, an icon or a texture. Everything ends up in a searchable library. No cloud service, no credits, no API keys.

_The name reads as Turkish "kil'den", made of clay. In the Scandinavian languages it means "the source"._

## Get started

Give [SETUP-PROMPT.md](SETUP-PROMPT.md) to Claude Code and type "do this". To set it up by hand:

```bash
git clone https://github.com/uluutku/kilden.git
cd kilden
npm install
npm run setup    # ComfyUI, Blender and the models: about 27 GB, resumes if interrupted
npm start        # http://localhost:4870
```

|                 |                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Graphics card   | NVIDIA with 12 GB or more. AMD is prepared but **untested**, see [docs/AMD.md](docs/AMD.md)                |
| Memory and disk | 32 GB of RAM recommended, 45 GB of free space                                                              |
| System          | Tested on Windows 11. Linux is supported by the setup script but untested                                  |
| Software        | Node 22.18 or later, Git, and either Claude Code (with a subscription) or an OpenAI-compatible local model |

## What it makes

- **Six kinds of assets:** props, buildings, rigged characters, icons with a transparent background, tiling textures and pictures.
- **Five styles:** storybook, low poly, realistic, clay and sci-fi, or none at all. You can add your own.
- **From words or from a picture:** turn a drawing or photo into a model, redraw it in another style, or use it as a style reference.
- **Characters from photos:** add one to eight photos of a person, describe the outfit and pick a design. Dress the same person differently later.
- **Characters that move:** idle, walk, run, wave, jump, interact and pick up.

<img src="docs/images/person.webp" alt="The Character page, which also takes photos of a person" width="100%">

## How it helps

- **Design first:** compare a few drawings and turn only the good one into 3D.
- **Real sizes:** set the height next to a person, and see all models side by side in the height lineup. A sofa that is bigger than the door stands out right away.
- **Repairs itself:** Claude compares the finished model with its design. A broken one is generated again or rebuilt from simple shapes, and the best attempt stays.
- **A library you can use:** search, tags, favorites and previews that turn when you point at them. Deleting can be undone.
- **English and Turkish** interface.

<img src="docs/images/lineup.webp" alt="Models side by side at their real size" width="100%">

## Use it from other programs

- **AI agents:** `claude mcp add --scope user kilden -- node <KILDEN>/server/mcp.ts`. The agent searches the library, generates what is missing, looks at the result and copies it into your project.
- **Unity 2022.3 or later:** Window > Kilden. One click gives you a prefab with material, collider and Animator, for URP and the Built-in pipeline.
- **Other engines:** download GLB, FBX and textures.

See [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## How it works

```mermaid
flowchart LR
  A[Description] -->|Claude or local model| B[Detailed prompt]
  B -->|Qwen-Image 2.1| C[Design]
  F[Picture] --> C
  C -->|BiRefNet, Pixal3D| D[Raw model]
  D -->|Blender| E[Game-ready FBX and GLB]
  E -->|If damaged| H[Repair] --> E
  E -->|If a character| G[Skeleton and 7 animations]
```

Blender removes hidden surfaces and loose pieces, puts the base at zero, scales the model to meters and bakes the textures. A prop takes five to six minutes on an RTX 4070 Ti with 12 GB. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the code.

## Privacy

Images and models are generated on your PC. With Claude as the prompt writer, your description is sent to Claude, and automatic repair also sends the design and a rendering of the finished model. Photos of people are not sent. With a local model as the prompt writer nothing leaves your PC.

## Documentation

|                                               |                                            |
| --------------------------------------------- | ------------------------------------------ |
| [Writing a good prompt](docs/PROMPT-GUIDE.md) | How to get clean models                    |
| [Integrations](docs/INTEGRATIONS.md)          | Claude, Cursor, Codex, Unity, HTTP         |
| [Troubleshooting](docs/TROUBLESHOOTING.md)    | When something does not work               |
| [AMD cards](docs/AMD.md)                      | What is known about running without NVIDIA |
| [Architecture](docs/ARCHITECTURE.md)          | How the code is organized                  |
| [Contributing](CONTRIBUTING.md)               | Sending and getting improvements           |
| [Agent guide](AGENTS.md)                      | For AI agents that use or change Kilden    |

## Credits and license

The code and the assets in [examples](examples) are under the [MIT license](LICENSE). The skeleton and animations are by [KayKit](https://kaylousberg.com) (CC0). The interface effects are from [libraries.dev](https://libraries.dev) (MIT). Generation runs on [ComfyUI](https://github.com/Comfy-Org/ComfyUI) and [Blender](https://www.blender.org). The models are downloaded from Hugging Face under their own licenses; check those before you sell what you make.
