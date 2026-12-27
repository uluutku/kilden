# AMD cards

**Nobody has run Kilden on an AMD card yet.** It was developed on an NVIDIA RTX 4070 Ti with 12 GB. This page collects what is known. If you get it to work, please add what you learned here and send it with `npm run contribute`.

**Why it should work:** TRELLIS.2 and Pixal3D run on nodes that are built into ComfyUI. Most reports of problems on AMD are about older custom nodes with compiled parts (NATTEN, nvdiffrast, spconv), which Kilden does not use. Do not add custom nodes.

**Windows:** `npm run setup` downloads the official AMD package of ComfyUI, `ComfyUI_windows_portable_amd.7z` v0.39.0. It needs Windows 11 and a current Adrenalin driver, and supports RDNA 2 and later (RX 6000 and up; look up your model in AMD's compatibility list).

If that package does not find the card, create your own environment with Python 3.13 and ComfyUI v0.39.0, then set `comfy.python` and `comfy.dir` in `config.local.json`:

```bash
pip install --index-url https://stable.repo.amd.com/rocm/whl-next/ "torch[device-all]==2.13.0+rocm10.0.0" "torchvision[device-all]==0.28.0+rocm10.0.0" "torchaudio==2.11.0.2+rocm10.0.0"
```

The current instructions are at https://docs.comfy.org/installation/manual_install.

**Linux:** `scripts/setup.ts` can also install ROCm on Linux, which is untested too.

## If it does not work

Try these in order. All settings are in `config.local.json`.

1. **Errors from `int8_convrot` or `w4a8` files:** download the `bf16` versions from the same repositories and enter their names under `models`: `qwen_image_2.1_bf16` (14 GB), `qwen3vl_8b_int8_convrot` (9 GB) or `qwen3vl_8b_bf16` (18 GB), and `pixal3d_bf16` (11 GB). With 16 GB of video memory, ComfyUI keeps part of them in RAM.
2. **Out of memory:** add `--reserve-vram 2` to `comfy.args`, then `--lowvram`. Set the detail to 512 in Settings.
3. **Black or broken images:** try `--force-fp32` or `--fp32-vae`.
4. **Pixal3D fails:** download TRELLIS.2 with `npm run setup -- --trellis` and choose it in Settings > 3D quality.
5. **The first job is very slow:** kernels are compiled the first time. Judge by the second one.

If the code has to change, look at `server/engines/comfy.ts`, `server/engines/graphs.ts` and `workflows/model3d.json`.
