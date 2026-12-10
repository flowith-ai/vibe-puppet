# Example assets

The two example characters — **Vela** (星空偶像) and **沈既白 Shen** (深夜电台主播) — and everything made from them
(scenes, the 360° world, the comic page, game art, voices, music, the video-model shot) are original: no existing
character, artwork, person or brand was referenced. They were made on [Flowith](https://flowith.io) for this project:

| What | Model | Where |
|---|---|---|
| Character pictures (and the candidates they were picked from), their 13 parts, scenes and the site's depth maps and wide scenes, the panorama, the comic page, game sky and sprites | Nano Banana 3 (`gemini-nano-banana-3`) | `cases/*/puppet/`, `cases/*/scene/`, `cases/vela/world/`, `cases/vela/comic/`, `cases/vela/game/` |
| Voices (Mandarin) and music | Seed Audio | `cases/*/voice/`, `cases/vela/comic/voice/`, `cases/vela/showcase-voice/`, `cases/*/music/`, `cases/vela/trailer/music/`, `cases/vela/trailer/voice/` |
| The meteor shot in the comic | HappyWan | `cases/vela/stunt/meteor/` |

Use them to learn, test and remix with credit ("vibe-puppet example characters, made on Flowith").
The prompts that made them are in each case's `cut-log.json`, `scene.json`, `world/world.json`, `comic/gen.json`, `game/game.json`,
the films' `voice` blocks and `stunt/*/stunt.json`.

Third-party code shipped in this repo: `vendor/pixi.min.mjs` — PixiJS, MIT (`vendor/pixi.LICENSE`);
`vendor/pixi-filters.mjs` — pixi-filters 6, MIT (`vendor/pixi-filters.LICENSE`);
`play/models/face_landmarker.task` — MediaPipe Face Landmarker model, Apache-2.0 (Google).
Installed by `npm install` (not shipped here): three.js (MIT), GSAP (GreenSock standard no-charge licence), Lenis (MIT), gl-transitions (MIT),
and the fonts Unbounded, JetBrains Mono, Noto Sans SC and Noto Serif SC (SIL OFL 1.1, via Fontsource).
The lips rig's mouth insides (`cases/*/puppet/rig/mouth_inner.png`, upper and lower lips) are cut and painted by `cut/lips.mjs` from the characters' own mouths.
