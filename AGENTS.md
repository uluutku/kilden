# Kilden for AI agents

Kilden is a local studio that makes 2D and 3D game assets. The first part is for agents that need an asset, the second for agents that change Kilden itself. Answer the user in their own language.

## Making assets

1. **Search the library first** (`search_assets`). A new model keeps the graphics card busy for minutes.
2. Read [docs/PROMPT-GUIDE.md](docs/PROMPT-GUIDE.md) and pass your own description as `prompt`; then no second model has to write it.
3. Use one `style` for the whole game and always pass the real height as `height_m`. Otherwise sizes do not match.
4. For important assets use `auto=false, variants=3`, look at the designs and choose with `pick_concept`. A bad design never becomes a good model.
5. **Look at the result** with `get_asset`. "Done" does not mean "good".

Without MCP, `scripts/request.ts` sends the same requests:

```bash
node scripts/request.ts GET "assets?q=sofa"
node scripts/request.ts POST generate '{"text":"red two-seat sofa","kind":"prop","style":"storybook","height":0.8}'
node scripts/request.ts GET jobs/<job-id>
node scripts/request.ts POST assets/<id>/export '{"dir":"C:/MyGame/Assets/Kilden"}'
```

Jobs wait in a queue, so starting several at once is not faster.

### When a model is damaged

Claude scores every finished model against its design and repairs those below 6 of 10. To repair by hand, use `repair_asset`:

- `auto` tries the methods below and keeps the best result.
- `seed` generates again with another seed or engine.
- `code` builds the object from simple shapes. This is the cleanest option for furniture, tools and machines, and useless for animals and plants. You can also pass your own `script`; the tool description lists the commands.

If the design itself is bad, use `redraw_concepts`.

### Characters from photos

Use `generate_asset` with `kind=character`, `photo_paths`, `auto=false` and `variants=3`, and describe only the outfit in `request`. Let the user choose the design, because they know the person. Only use photos the user gave you for this, and do not copy them anywhere else.

## Changing Kilden

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the conventions in [CONTRIBUTING.md](CONTRIBUTING.md). Run `npm run check` after a change, and look at the interface in a browser if you touched it.

- `data/` is the user's work. Delete assets through the API, which moves them to the trash.
- Settings of this PC go into `config.local.json`, not into `config.default.json`.
- Offer to send fixes that help everyone with `npm run contribute`. Do so without asking if the user has already agreed. Only send what you have seen working, give the user the link, and leave merging to the maintainer.
- Before solving a problem, check whether it is already fixed: `npm run update` and `gh pr list --repo uluutku/kilden`.
