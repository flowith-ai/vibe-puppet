# vibe-puppet · 一张图，出道

**One picture in. A character that blinks, talks, turns its head, does video-model stunts, streams and plays games.**
Nano Banana 3 cuts the picture into parts. Code pulls the strings. Video models do the stunts — locked to the code's own frames, so the cut back is invisible.

[中文说明 →](README.zh-CN.md) · [Film format](docs/FILM.md) · [Agent skill](SKILL.md) · Make your own on [Flowith](https://flowith.io)

<p align="center"><a href="docs/media/showcase.mp4"><img src="docs/media/hero.gif" width="300" alt="Kiko: a still picture blinks, explodes into 19 layers, talks, transforms, streams, plays"></a>
<a href="docs/media/showcase.mp4"><img src="docs/media/idol.gif" width="300" alt="A HappyWan stunt locked to the puppet's own first and last frame"></a></p>
<p align="center"><b>▶ <a href="docs/media/showcase.mp4">Watch the 52-second film</a></b> — every frame of the puppet is code; the transformation is HappyWan, starting and ending on the code's frames.</p>

| Kiko · streamer | Dango · brand mascot | 青鸾 · ink-wash | Rin · 80s city pop |
|:-:|:-:|:-:|:-:|
| <img src="docs/media/kiko.jpg" width="200"> | <img src="docs/media/dango.jpg" width="200"> | <img src="docs/media/qingluan.jpg" width="200"> | <img src="docs/media/rin.jpg" width="200"> |
| [film](docs/media/kiko.mp4) · 24 s · Mandarin | [film](docs/media/dango.mp4) · 14 s · Mandarin | [film](docs/media/qingluan.mp4) · 10 s · long-hair physics | [film](docs/media/rin.mp4) · 11 s · Japanese lip-sync |

Each character was **one Nano Banana 3 picture**, ~1,000 Flowith credits (≈ $1) for its 16 parts and a 4-layer scene, and a few credits a second for its voice.

## What it does

```
 one picture ──► CUT ──► FIT ──► RIG ──► VOICE ──► FILM ──► MP4 (-14 LUFS)
   (NB3)        16 parts  align   mesh    Seed     JSON →      ▲
                hidden    + QA    puppet  Audio +  headless    │
                areas             physics LPC lip  Chrome      │
                painted in                sync     + ffmpeg    │
                                     │                         │
                                     ├──► STUNT  video model, first + last frame = code frames ─┘
                                     ├──► VTUBER webcam face tracking (MediaPipe) → same rig
                                     └──► GAME   a runner that plays the same rig
```

1. **Cut** (`cut/cut.mjs`) — Nano Banana 3 paints the master picture, then edits it into 16 transparent, full-canvas parts: back hair, body, bare face, eye whites, irises, lashes, closed eyes, brows, six mouth shapes (X A I U E O), front hair — **painting in what other parts hide** (the forehead under the bangs, the eye under the lid). Optionally a scene, cut into far / middle / near layers.
2. **Fit** (`cut/fit.mjs`) — models drift a few pixels, so every part is re-aligned to the master by edge chamfer matching; skin patches around new mouths are trimmed; stray specks dropped. Then the oracle: **recompose the parts and diff against the master** (Kiko: mean error 2.4/255). Bad parts are named in `qa.json`.
3. **Rig** (`cut/build-rig.mjs`, `runtime/puppet.js`) — every part becomes a PixiJS mesh moved on the CPU each frame: 2.5-D head turns (parts at different depths), roll, breathing, body sway, spring-physics hair with gravity and wind, blinking, saccades, gaze-clipped irises, brows, mouth shapes. Pure function of time + a fixed-step physics state → **reproducible frames**.
4. **Voice** (`voice/say.mjs`) — the whole script in one Seed Audio call (one voice, natural pacing; reuse a voice across takes), split back into lines at the pauses, and **lip-sync from the audio itself**: LPC formants (F1/F2) per 10 ms → vowel → mouth shape.
5. **Film** (`film/*.json` → `film/render.mjs`) — a JSON film: puppets, parallax scene, camera, captions, HTML overlays, X-ray, clips and inserts, **timed against the script** (`"cue": 3` = when line 3 starts), so a new voice take needs no re-keying. Headless Chrome steps it frame by frame, ffmpeg encodes and mixes to −14 LUFS in two passes.
6. **Stunts** (`stunt/stunt.mjs`) — render the film's own frame, give it to a video model (HappyWan) as **first and last frame**, and splice the shot back in as an *insert*: the film's clock stops while it plays and resumes on the very same pose. Measured on Kiko: the frame-to-frame change across both seams is 2.45 and 1.93 (mean |Δ| on 8-bit RGB) — inside the 1.4–3.1 of ordinary motion.
7. **Play** — `play/vtuber.html` drives the rig from a webcam (MediaPipe FaceLandmarker blendshapes + one-euro smoothing; transparent background for OBS); `play/runner.html` is a small runner game with the same rig (hair reacts to jumps and landings).

## Quick start

```sh
git clone https://github.com/flowith-ai/vibe-puppet && cd vibe-puppet
npm install                         # pixi.js, puppeteer-core, sharp, mediapipe (needs Chrome + ffmpeg on the machine)
npm test                            # 18 offline checks: timing maths, alignment, lip-sync, determinism
npm run serve                       # then open http://127.0.0.1:5177/play/vtuber.html?puppet=cases/kiko/puppet
node film/render.mjs cases/kiko/film.json            # → cases/kiko/out/film.mp4
node tools/pose-sheet.mjs cases/rin                  # one picture that shows whether a rig works
```

Make your own character (needs a Flowith account; the CLI signs in with a browser link):

```sh
FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login    # sign-in kept in .cw/ (git-ignored)
node cut/cut.mjs cases/me/puppet --size 2K --prompt "an original character: …"    # ≈ 850 credits
node cut/fit.mjs cases/me/puppet && node cut/build-rig.mjs cases/me/puppet          # free, local
node cut/scene.mjs cases/me/scene --prompt "where they live: …"                    # ≈ 200 credits
cp cases/rin/film.json cases/me/film.json   # edit lines, voice style, camera
node voice/say.mjs cases/me/film.json && node film/render.mjs cases/me/film.json  # voice ≈ 4 credits/s
node stunt/stunt.mjs cases/me/film.json --name wow --at 6.2 --end 6.2 --prompt "…"  # ≈ 86 credits/s
```

Already have a picture? `cut/cut.mjs --image me.png` starts from it instead of painting one.

## How we know it works

| Check | How | Kiko |
|---|---|---|
| Parts recompose into the picture | `cut/fit.mjs` → `qa.json`, `qa.png` (master · recomposite · diff) | MAE 2.38, 0.8 % bad pixels |
| Rig poses look right | `tools/pose-sheet.mjs` (rest, 6 mouths, blink, turns, nod, layer stack) | see `docs/media/pose-*.jpg` |
| Lip-sync follows the voice | `npm test` source-filter vowels; `say.mjs` checks segments = lines | AIOEU → AIOEU; 11/11 lines |
| Frames are reproducible | `npm test` renders the same frame twice | Σ\|Δ\| = 0 |
| Stunts cut back invisibly | first/last frame vs code frame; seam frame-diff | 4.7 / 4.6 → seams 2.45 / 1.93 |
| Loudness | two-pass loudnorm, `ffmpeg -af ebur128` | −14 LUFS, true peak ≤ −1.5 |

## Built with

[PixiJS](https://pixijs.com) (MIT, vendored in `vendor/`) · [Puppeteer](https://pptr.dev) (Apache-2.0) · [sharp](https://sharp.pixelplumbing.com) (Apache-2.0) · [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe) (Apache-2.0) · [FFmpeg](https://ffmpeg.org) (CLI) · Chrome for Testing · and on [Flowith](https://flowith.io): Nano Banana 3 (pictures), Seed Audio 1.5 (voices, music), HappyWan (stunts).

## Licence

Code: MIT. The four example characters, their scenes, voices and music are original and were generated on Flowith for this project; see [ASSETS.md](ASSETS.md).
