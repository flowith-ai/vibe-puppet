# Example assets

The four example characters (Kiko, Dango, 青鸾 Qingluan, Rin), their scenes, voices, music and stunt shots are
original: no existing character, artwork, person or brand was referenced. They were made on [Flowith](https://flowith.io)
for this project:

| What | Model | Where |
|---|---|---|
| Character pictures and their 16 parts, scene pictures and layers | Nano Banana 3 (`gemini-nano-banana-3`) | `cases/*/puppet/master.png`, `rig/`, `cases/*/scene/` |
| Voices (Mandarin, Japanese) and the showcase score | Seed Audio 1.5 | `cases/*/voice*/`, `cases/kiko/music/` |
| Stunt shots (sparkle, idol transformation) | HappyWan | `cases/kiko/stunt/` |

Use them to learn, test and remix with credit ("vibe-puppet example characters, made on Flowith").
The prompts that made them are in each case's `cut-log.json`, `scene.json`, `film.json` and `stunt/*/stunt.json`.

Third-party code shipped in this repo: `vendor/pixi.min.mjs` — PixiJS, MIT (`vendor/pixi.LICENSE`).
`play/models/face_landmarker.task` — MediaPipe Face Landmarker model, Apache-2.0 (Google).
