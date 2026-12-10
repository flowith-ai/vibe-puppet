---
name: vibe-puppet
description: Turn one picture of a character into a rigged 2D puppet (Live2D-style) with Nano Banana 3 on Flowith, then make lip-synced talking films, video-model stunts locked to the puppet's own frames, a webcam VTuber and a small game with it. Use when someone wants a character from an image to talk, move, stream or star in a short video.
---

# vibe-puppet

One picture → 16 parts (Nano Banana 3) → a PixiJS mesh puppet → films (JSON, rendered by headless Chrome + ffmpeg), stunts (HappyWan first/last frame), VTuber and a game. Read `README.md` for the pipeline and `docs/FILM.md` for the film format.

## Before you spend anything

- Paid steps run on the user's Flowith account through `@flowith/canvas-cowork` (sign-in kept in `.cw/`). Say the price first:
  character parts ≈ 850 credits (2K), scene ≈ 200, voice ≈ 4/s, HappyWan ≈ 86/s, music ≈ 4/s.
- Free and local: `cut/fit.mjs`, `cut/build-rig.mjs`, `film/render.mjs`, `tools/pose-sheet.mjs`, `npm test`.

## Make a character

1. `node cut/cut.mjs cases/<n>/puppet --size 2K --prompt "<an original character, front-facing upper body>"` (or `--image file.png`).
   Ask for features that read at a distance (hair shape, one accessory, clear eyes). Original characters only — no existing IP, no real people without consent.
2. `node cut/fit.mjs cases/<n>/puppet` → read `qa.json`: `pass`, mean error (good < 6), and any part with `warn`/`problem`. Look at `qa.png`.
   A bad part: `node cut/cut.mjs cases/<n>/puppet --redo mouth_E` (≈ 50 credits), then fit again. A flagged mouth is left out and falls back to the nearest shape.
3. `node cut/build-rig.mjs cases/<n>/puppet`, then `node tools/pose-sheet.mjs cases/<n>` and **look at the sheet**: mouths on the face, eyes blink shut, no skin above the hair when the head turns.
4. Optional scene: `node cut/scene.mjs cases/<n>/scene --canvas <canvas> --prompt "<place>"` → `far.png`, `room.png` (gaps filled), `near.png`.

## Make a film

1. Copy `cases/rin/film.json` (short) or `cases/kiko/film.json` (x-ray, overlays, stunt). Write `lines`, `voice.style`, keys timed with `cue`/`cueEnd`.
2. `node voice/say.mjs cases/<n>/film.json` — must print `segments` = `lines`. Otherwise shorten lines or add commas and redo.
3. Draft stills: `node film/render.mjs cases/<n>/film.json --still 3.2`; then the film.
4. Stunt: pick a moment between lines where the puppet holds still and no caption shows; `node stunt/stunt.mjs cases/<n>/film.json --name x --at T --end T --model happywan --duration 5 --prompt "… returns to exactly the same pose as the first frame"`.
   Check `first.png` vs `frames/00001.jpg` (mean |Δ| ≈ 5 is a clean lock), then add `{ "t0": T, "frames": "stunt/x/frames", "count", "fps", "len", "audio": "stunt/x/clip.wav" }` to `inserts`.
5. Check the result: `ffmpeg -i out.mp4 -af ebur128 -f null -` ≈ −14 LUFS; watch it once with sound.

## VTuber and game

`npm run serve`, then `play/vtuber.html?puppet=cases/<n>/puppet` (webcam; `&bg=transparent` for OBS, `&wire=1` x-ray) and `play/runner.html?puppet=cases/<n>/puppet&bg=cases/<n>/scene`.
Record either: `node play/record.mjs "play/runner.html?demo=1&puppet=…" out.mp4 --seconds 10 --w 1080 --h 1920`.
