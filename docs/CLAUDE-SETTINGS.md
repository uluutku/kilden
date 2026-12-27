# Recommended Claude Code settings

Optional, and for Claude Code only. Kilden does not need these settings. Agent: apply them only if the user chose this during setup.

## 0. Back up first

Copy `settings.json`, `settings.local.json`, `CLAUDE.md`, `skills`, `agents` and `commands` from `~/.claude`, plus `~/.claude.json` and every project `CLAUDE.md` you are going to change, into a dated folder: `~/claude-backup-<date>`. Do not put this folder in any repo, it may contain personal information.

## 1. Show all sessions on the phone

Add these to `~/.claude/settings.json`, keeping the other settings in it:

```json
"remoteControlAtStartup": true,
"inputNeededNotifEnabled": true,
"agentPushNotifEnabled": true
```
The first shows every newly opened session in the Claude phone app ("Enable Remote Control for all sessions" in `/config`). The other two send a notification to the phone when Claude is waiting for you or wants to tell you something.

- It needs a claude.ai account sign-in (`/login`), it does not work with an API key. On Team and Enterprise plans an admin has to enable it first.
- Write it in the user settings; `true` in project settings is ignored.
- Open sessions do not connect by themselves: type `/remote-control` in that session or reopen it.
- The computer must be on with `claude` running. Open sessions in a project folder, not the home folder.
- On the phone, sign in to the Claude app with the same account and allow notifications.

Details: https://code.claude.com/docs/en/remote-control

## 2. Run the instruction audit yourself

Do not ask the user to type the command. Run it in the background in the project folder; it reads every instruction one by one, so it takes a few minutes, keep the timeout at 10 minutes or more:

```
claude -p "/doctor prompt-audit" --permission-mode plan
```
It only reads and changes nothing; it reports outdated and conflicting instructions. Use the report in step 3. It needs Claude Code 2.1.283 or later, run `claude update` first if older. In Git Bash, put `MSYS_NO_PATHCONV=1` in front of the command, or `/doctor` is turned into a file path. If it still does not work, say so and go on to step 3.

## 3. Clean up old instructions

After the backup, and using the audit report too, treat this prompt as given to you and apply it:

> Read this guide thoroughly, review my existing CLAUDE.md and skills, all agentic stuff related stuff and everything on this pc, identify outdated or redundant instructions, and optimize them for Opus 5.6 while preserving my personal preferences and project-specific requirements. You can delete/add skills and plugins you want for claude. Dont ask me anything go straight to perfect optimization you recommend and apply everything you want.
>
> https://claude.dev/blog/getting-the-most-out-of-opus-5-6/

Limits: "everything on this pc" means Claude's settings, instructions, skills, plugins and agent files; do not touch personal documents, project code or other programs. Do not print passwords or keys. Do not loosen security settings or permissions. Add a skill or plugin only from a known source and after reading its contents. Do not change instructions in a team or work repo, suggest changes.

When done, briefly write what you changed and why, what you deleted and where the backup is.

## 4. Useful skills

Suggest those that fit the user's work instead of adding all of them.

| Work                                | Skill                                                                                     | Source                                                                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| App and tool interfaces             | `frontend-design`                                                                         | [anthropics/skills](https://github.com/anthropics/skills)                                                               |
| Landing pages, redesign, clean look | `taste-skill`, `redesign-skill`, `minimalist-skill`, `output-skill`                       | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill)                                                         |
| Unity                               | `unity-cli`, `unity-pipeline`, `craft-game-floors`, `create-ui`, `light-scene` and others | [Unity-Technologies/skills](https://github.com/Unity-Technologies/skills); `unity setup claude` if Unity CLI is present |
| Web research                        | `firecrawl`                                                                               | `/plugin` in Claude Code, official marketplace                                                                          |
| Game assets                         | `make-asset`                                                                              | this repo, `.claude/skills`                                                                                             |
