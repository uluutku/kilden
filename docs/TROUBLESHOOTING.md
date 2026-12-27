# Troubleshooting

Start with `npm run doctor`. It tries every part and suggests a solution. The logs are in the data folder: `comfy.log` for the generation engine, and `studio.log` for a studio that was started through MCP.

## The model looks wrong

| Problem                                  | Solution                                                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Damaged or unrecognizable                | Press **Fix it** on the asset page. For flat, shiny objects such as a tablet or a mirror, **Model with code** gives the cleanest result. |
| Leans to one side                        | The design was probably drawn from above. Draw a new one that is seen from the front.                                                    |
| Faces the wrong way                      | Press Rotate on the asset page, then Apply.                                                                                              |
| Thin parts are missing                   | Describe thicker shapes, see [PROMPT-GUIDE.md](PROMPT-GUIDE.md).                                                                         |
| Clothes stick to the legs of a character | Turn on Skirt on the asset page, then Apply.                                                                                             |

Automatic repair needs Claude as the prompt writer. You can turn it off in Settings.

## The studio does not work

| Problem                                          | Solution                                                                                                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Claude did not answer"                          | Run `claude` in a terminal and sign in. If you reached your limit, choose a local model in Settings, or turn on "Use as written" for your prompt.           |
| "The generation engine shut down during the job" | It ran out of memory. Close games and other AI programs, or add `--reserve-vram 2.5` to `comfy.args` in `config.local.json`.                                |
| Generation is very slow                          | Another program is using the graphics card, or the PC has less than 32 GB of RAM.                                                                           |
| The port is in use                               | The studio may already be running. Otherwise set another `"port"` in `config.local.json`.                                                                   |
| The page does not show 3D                        | Turn on hardware acceleration in the browser.                                                                                                               |
| A phone cannot connect                           | Choose Settings > Other devices > Home network, restart the studio and use the address shown there. Allow private networks if Windows Firewall asks.        |
| "Change this setting on the PC Kilden runs on"   | Other devices cannot change project folders, the address of the local model or network access. They can only export to folders that are listed in Settings. |

## Local prompt writer

Any server with an OpenAI-compatible API works, such as Ollama, LM Studio or llama.cpp. If it needs a key, save it in a file and enter the path in `config.local.json`:

```json
"writer": { "local": { "keyFile": "C:/path/key.txt" } }
```
