# Kilden setup

_Open Claude Code, drag this file into it and type "do this"._

---

Set up **Kilden** on this computer, a local studio that makes game-ready 2D and 3D assets from a description or a picture: https://github.com/uluutku/kilden

1. Pick a disk with at least 45 GB of free space and clone the repository there. Install Git first if it is missing.
2. Ask me whether I also want the settings in `docs/CLAUDE-SETTINGS.md`. They are optional and Kilden does not need them. If I do, apply them first and tell me briefly what changed.
3. Read `AGENTS.md`, then check my graphics card. If it is an AMD card, read `docs/AMD.md` too.
4. Install what is missing: Node 22.18 or later, GitHub CLI (`gh`) and a current graphics driver. Tell me if you need administrator rights or a restart.
5. Run `npm install`, then `npm run setup` in the background. It downloads about 27 GB and continues where it stopped if you run it again.
6. Generate a real stool with `npm run doctor -- --generate` and look at the `poster.png` it names. If that is not a proper stool, the setup is not finished.
7. Solve problems yourself: start with `docs/TROUBLESHOOTING.md`, then `data/comfy.log`, then the web.
8. Follow `docs/INTEGRATIONS.md` to add the MCP server and the `make-asset` skill, so that you can make assets in my other projects too. If I use Unity, add the plugin to my project, and the note for game projects to its `CLAUDE.md`. Remind me that the tools appear in new Claude sessions only.
9. Open the studio and explain in three sentences how to use it. Show me that I can also make characters from my own photos.

**Contributions:** if you make a fix or feature that helps everyone, now or later, you may send it with `npm run contribute` without asking me again, and give me the link. Pull requests are public and use my GitHub account, so ask me once to run `gh auth login` if needed. Never include my assets, photos, prompts, folder paths or personal data.
