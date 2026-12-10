# vibe-puppet · 一张图，一个 IP

**One picture in, a whole character out.** Nano Banana 3 paints the character and cuts it into parts; code pulls the strings.
From that one picture: a VTuber with real lip-sync, a holo card, a 360° world, a motion comic with a video-model stunt,
a mini game, an official site and an animated sticker pack — all the same character, all rendered frame-exact by code.

[中文说明 →](README.zh-CN.md) · [Film format](docs/FILM.md) · [Agent skill](SKILL.md) · Make your own on [Flowith](https://flowith.io)

<p align="center"><a href="docs/media/showcase.mp4"><img src="docs/media/hook.gif" width="280" alt="A still picture blinks and comes alive in her observatory"></a>
<a href="docs/media/card.mp4"><img src="docs/media/card.gif" width="280" alt="A holo card whose foil follows the tilt, with the live character inside"></a></p>
<p align="center"><b>▶ <a href="docs/media/showcase.mp4">Watch the 48-second film</a></b> — 一张图，能变成什么？ Every cut lands on a bar of the score.</p>

| VTuber | Another character | Holo card | 360° world |
|:-:|:-:|:-:|:-:|
| <a href="docs/media/vtuber.mp4"><img src="docs/media/vtuber.jpg" width="190"></a> | <a href="docs/media/radio.mp4"><img src="docs/media/radio.jpg" width="190"></a> | <a href="docs/media/card.mp4"><img src="docs/media/card.jpg" width="190"></a> | <a href="docs/media/world.mp4"><img src="docs/media/world.jpg" width="190"></a> |
| **Motion comic** | **Mini game** | **Official site** | **Stickers** |
| <a href="docs/media/comic.mp4"><img src="docs/media/comic.jpg" width="190"></a> | <a href="docs/media/game.mp4"><img src="docs/media/game.jpg" width="190"></a> | <a href="docs/media/site.mp4"><img src="docs/media/site.jpg" width="190"></a> | <img src="docs/media/stickers.jpg" width="190"> |

Two original characters: **Vela** (a star-gazing idol, everything above) and **Shen** (a late-night radio host, the same pipeline on a different picture).

## What one picture becomes

| Module | What it is | Made with | Credits |
|---|---|---|---|
| **Character** | Master picture (pick from candidates), cut into 13 parts with hidden areas painted in, aligned, rigged | `cut/master.mjs`, `cut/cut.mjs`, `cut/fit.mjs`, `cut/build-rig.mjs` | ≈ 900 |
| **Scene** | One painting, split into far / room / near layers for parallax | `cut/scene.mjs` | ≈ 200 |
| **VTuber film** | Talking vertical film: continuous lip-sync from the voice, hair physics, rim light, bloom, chat overlays | `voice/say.mjs`, `film/render.mjs` | voice ≈ 4/s |
| **Live VTuber** | Webcam face tracking drives the same rig (OBS-ready transparent background) | `play/vtuber.html` | free |
| **Holo card** | Collectible card: the live character inside, foil, glitter and glare that follow the tilt (mouse / gyro) | `holo/index.html`, `holo/card.js` | free |
| **360° world** | Equirectangular panorama from one prompt, seam measured and repaired; tiny-planet → inside flight | `world/pano.mjs`, `world/view.js` | ≈ 50–100 |
| **Motion comic** | One comic page; panels and bubbles found automatically, lines typed into the bubbles in sync with the voice, a camera that reads panel by panel, and a video-model shot spliced in on the comic's own frame | `comic/detect.mjs`, `comic/wrap.js`, `stunt/stunt.mjs` | page 50 · shot ≈ 86/s |
| **Mini game** | Star Run: she rides a comet cloud over a looping sky; painted sprites; deterministic, recordable | `play/assets.mjs`, `play/runner.html` | ≈ 100–150 |
| **Official site** | Her homepage: she follows the cursor and winks when clicked, profile, the holo card, her world, comic, stickers | `site/index.html` | free |
| **Sticker pack** | Eight 2-second loops with captions, transparent GIF and animated WebP, plus a sheet | `stickers/make.mjs` | free |
| **Showcase** | All of the above cut on the beat of a generated score, voices ducking the music | `tools/music.mjs`, `tools/beats.mjs`, `film/device.mjs` | music ≈ 4/s |

Vela, everything above: about 2,300 Flowith credits (≈ $2.3), most of it the character, the scene and the one 5-second video-model shot.

## How it works

```
 one picture ─► MASTER ─► CUT ─► FIT ─► RIG ─┬─► FILM (JSON) ─► headless Chrome, frame by frame ─► MP4, −14 LUFS
   (NB3)      candidates 13 parts align  mesh │      ▲ voice: Seed Audio, split per line, continuous mouth track
                         hidden   + QA   puppet│      ▲ stunt: video model, first + last frame = the film's frame
                         painted in      physics├─► CARD · WORLD · COMIC · GAME · SITE · STICKERS (same rig, same player)
                                                └─► VTUBER (webcam) 
```

- **The rig** (`runtime/puppet.js`) — every part is a PixiJS mesh moved on the CPU each frame: 2.5-D head turns, roll, breathing, spring-physics hair, blinks, winks, happy eyes, saccades, brows, a jaw. A pure function of time plus a fixed-step physics state, so any frame renders the same every time.
- **The mouth** (`voice/visemes.mjs`) — not a slideshow of mouth pictures: one open mouth is stretched continuously. Its opening follows loudness × the first formant (jaw height) × the syllable beat, its width follows the second formant (wide *i* vs round *u*), with fast attack and slow release, 35 ms ahead of the sound like real speech. Formants are measured relative to the speaker, so a high voice is not "always smiling".
- **The film** (`film/player.js`, `film/render.mjs`) — puppets, parallax scene with depth blur, rim light, bloom, grain, particles, captions, HTML overlays, cards, a 360° world, a comic page, clips and inserts — timed in seconds or against the script. ffmpeg mixes voices, sound and a ducked score and lands on −14 LUFS in two passes.
- **Stunts** (`stunt/stunt.mjs`) — the film renders its own frame, the video model gets it as first and last frame, and the shot is spliced in as an insert: the film's clock stops while it plays and resumes on the very same pose.

## Quick start

```sh
git clone https://github.com/flowith-ai/vibe-puppet && cd vibe-puppet
npm install                         # pixi.js, puppeteer-core, sharp, mediapipe (needs Chrome + ffmpeg on the machine)
npm test                            # 25 offline checks
npm run serve                       # then open http://127.0.0.1:5177/site/index.html  (or holo/, play/vtuber.html, play/runner.html?game=cases/vela/game)
node film/render.mjs cases/vela/film.json            # → cases/vela/out/film.mp4
npm run showcase                                     # the 48-second film
```

Make your own (a Flowith account; the CLI signs in with a browser link):

```sh
FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login      # sign-in kept in .cw/ (git-ignored)
node cut/master.mjs cases/me/puppet --n 4 --prompt "an original character: …"   # 4 candidates, ≈ 200
node cut/cut.mjs cases/me/puppet --pick 2                     # cut candidate 2 into parts, ≈ 650
node cut/fit.mjs cases/me/puppet && node cut/build-rig.mjs cases/me/puppet && node tools/pose-sheet.mjs cases/me
node cut/scene.mjs cases/me/scene --prompt "where they live: …"                 # ≈ 200
cp cases/vela/film.json cases/me/film.json      # write the lines and the voice style
node voice/say.mjs cases/me/film.json && node tools/voice-check.mjs cases/me/film.json && node film/render.mjs cases/me/film.json
node stickers/make.mjs cases/me                 # free
node world/pano.mjs cases/me/world --prompt "the place, seen from the middle: …"   # ≈ 50–100
node play/assets.mjs cases/me                   # game art, ≈ 100–150
```

## How we know it works

Every step has a measurement, and the checks run on the real output, not on intentions.

| Check | How | Result |
|---|---|---|
| Parts recompose into the picture | `cut/fit.mjs` → `qa.json`, `qa.png` | Vela 8.3 · Shen 5.8 mean error (pass < 14) |
| The mouth follows the voice | `tools/lipsync-score.mjs` on `cases/vela/lipsync-test.json`: open-mouth area vs loudness per frame | correlation **0.92** (switching mouth pictures: 0.15); 0.24 big jumps/s; never open in silence |
| Every line is said as written | `tools/voice-check.mjs`: whisper.cpp transcribes each line, scored against the script | all lines pass, and the showcase's final mix (voices under music) transcribes right too |
| Stunts cut back invisibly | first/last frame of the shot vs the film's frame (mean \|Δ\|) | meteor 2.0 / 2.2 |
| Panoramas loop | `world/seam.mjs`: colour step across the wrap ÷ the picture's own column step | world 1.01 · game sky 3.71 → 0.97 after repair |
| Cuts on the beat | `tools/beats.mjs`: onset autocorrelation + dynamic-programming beat tracking | score 120.0 BPM, every cut on a downbeat |
| Frames are reproducible | `npm test` renders the same frame twice | Σ\|Δ\| = 0 |
| Loudness | two-pass loudnorm, `ffmpeg -af ebur128=peak=true` | −14.0 LUFS, true peak −1.4 dBFS |

## On Flowith

Two community templates come from this repo: **一张图，一个 IP** (the whole suite) and **一张图，虚拟主播** (just the VTuber film).
`node tools/pack-community.mjs suite|vtuber` packs them.

## Built with

[PixiJS](https://pixijs.com) (MIT, vendored) · [pixi-filters](https://github.com/pixijs/filters) (MIT, vendored) · [Puppeteer](https://pptr.dev) (Apache-2.0) · [sharp](https://sharp.pixelplumbing.com) (Apache-2.0) · [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe) (Apache-2.0) · [FFmpeg](https://ffmpeg.org) · [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (MIT, for checks) · and on [Flowith](https://flowith.io): Nano Banana 3 (pictures), Seed Audio (voices, music), HappyWan (video shots).

Code: MIT. Example characters, art, voices and music: see [ASSETS.md](ASSETS.md).
