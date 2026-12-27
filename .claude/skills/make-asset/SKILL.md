---

name: make-asset
description: Finds or generates game-ready 2D and 3D assets (prop, building, rigged character, icon, texture) with the Kilden studio. Use when the user wants a model, prop, character, icon or texture, or when a game is missing an asset.
---

# Make an asset

1. Search with `search_assets`. If something fits, use it.
2. Otherwise reduce the request to single objects. A kitchen is not one asset: make the stove, the counter and the cabinet separately.
3. Write the `prompt` in English: one object, 40 to 80 words, with its parts, materials and colors, in thick closed shapes. Leave out style, light and background. `docs/PROMPT-GUIDE.md` in the Kilden folder has the details. Pass the style of the game and the real height (`height_m`).
4. For characters and important pieces use `auto=false, variants=3`, look at the designs with `get_asset concepts=true` and choose with `pick_concept`. For ordinary props use `auto=true`.
5. Call `wait_job` until the job is finished. You can do other work in between.
6. Look at the result with `get_asset`: are all parts there, does anything float, is the face right, does it face the front?
   - Wrong direction or height: `refinish_asset`, which does not need the graphics card.
   - Bad design: `redraw_concepts` with a better prompt.
   - Good design but a damaged model: `repair_asset`.
7. Copy it into the project with `export_asset`. In Unity, `await Kilden.KildenImporter.ImportAsync("<id>")` also builds the prefab.
