# Contributing

Bug fixes, support for more graphics cards, new styles and better guides are all welcome. Help is needed most with AMD cards, Linux, and plugins for Godot and Unreal.

## Development

```bash
npm install
npm start            # the studio on http://localhost:4870, with the last build of the interface
npm run dev -w web   # the interface with live reload, next to a running studio
npm run check        # lint, type check, tests and build; the same as CI
npm run doctor       # tries every part of the installation
```

Node runs the TypeScript files directly, so the server has no build step. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) shows where things are.

## Sending a change

```bash
npm run contribute -- "Load bf16 models on AMD" --note "The int8 models gave black images on an RX 9070 XT. Tested with doctor --generate: image in 40 s, model in 4 min."
```

This runs all checks, looks for personal data, creates a fork if you need one, and opens a pull request or updates the open one. Add `--dry-run` to see what would be sent. A note of several lines goes into a file outside the repository: `--note @C:/path/note.md`.

- One topic per pull request. Start the next one with `git switch -c contribute/<topic> upstream/main`.
- Say which graphics card and system you tested on, and what you did not test.
- A fix for one card must not change how others work.
- Pull requests are public. Leave out your own assets, prompts, screenshots with private content and folder paths.
- Personal settings belong in `config.local.json` and own styles in `data/styles.json`. Neither is part of the repository.
- `examples/` is installed for everyone. Suggest additions in an issue first.

## Getting updates

`npm run update` gets the latest version. Your library and settings stay as they are.

## Conventions

- **Texts:** the interface uses `t('English text')`, with the Turkish translation in `web/src/lib/tr.ts`. The server, logs and documents are in English, and the interface translates the server texts it shows. A test fails when a translation is missing. Change `README.tr.md` together with `README.md`.
- **Colors:** the interface is gray, so that the assets are the only color on the screen.
- **Clicking a picture only selects or enlarges it.** Generation starts from a button that says so.
- **Waiting:** always show what is happening. The user's own setting decides about motion, not the one of Windows.
- **Performance:** the graphics card is busy during a job, so do not add WebGL effects to lists or job cards. Test the interface in Firefox too.
- **Live updates:** server-sent events do not reach every browser. New data must also arrive through the `changes` route.
