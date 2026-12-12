# vibe-puppet · 一张图，一个 IP

**One picture in, a whole character out.** Nano Banana 3 paints the character and cuts it into parts; code pulls the strings.
From that one picture: a VTuber with real lip-sync, a holo card, a 360° world, a motion comic with a video-model stunt,
a mini game, a 2.5D official site, an animated sticker pack — and a trailer that is itself code. All the same character, all rendered frame-exact.

[中文说明 →](README.zh-CN.md) · [Film format](docs/FILM.md) · [Trailer engine](docs/TRAILER.md) · [Agent skill](SKILL.md) · Make your own on Flowith: [One Picture, One IP](https://flowith.io/community/one-picture-one-ip-the-nano-banana-3-character-s) · [One Picture, VTuber](https://flowith.io/community/one-picture-vtuber-a-talking-character-film)

<p align="center"><a href="docs/media/showcase.mp4"><img src="docs/media/hook.gif" width="280" alt="The picture is read out, splits into its 13 layers in 3D and comes alive"></a>
<a href="docs/media/card.mp4"><img src="docs/media/card.gif" width="280" alt="A holo card whose foil follows the tilt, with the live character inside"></a></p>
<p align="center"><b>▶ <a href="docs/media/showcase.mp4">Watch the 47-second trailer</a></b> — 一张图，能变成什么？ The picture splits into its 13 layers, comes alive, becomes a wall of everything she is, a galaxy of it — every cut on the beat of a 140 BPM score. The trailer is code too: <a href="docs/TRAILER.md">showcase/</a>.</p>
<p align="center"><b>◎ Live demo · the official sites: <a href="https://flowith-ai.github.io/vibe-puppet/site/index.html?site=cases/vela/site.json">Vela</a> · <a href="https://flowith-ai.github.io/vibe-puppet/site/index.html?site=cases/shen/site.json">Shen</a></b> (phone or desktop; scroll down)</p>
<p align="center"><b>▶ <a href="docs/media/full.mp4">Watch the full version (4:13)</a></b> — every case played whole, Candela included, with what it is, what it does, the tools and the credits it takes beside it.</p>

| VTuber | Another character | Holo card | 360° world |
|:-:|:-:|:-:|:-:|
| <a href="docs/media/vtuber.mp4"><img src="docs/media/vtuber.jpg" width="190"></a> | <a href="docs/media/radio.mp4"><img src="docs/media/radio.jpg" width="190"></a> | <a href="docs/media/card.mp4"><img src="docs/media/card.jpg" width="190"></a> | <a href="docs/media/world.mp4"><img src="docs/media/world.jpg" width="190"></a> |
| **Motion comic** | **Mini game** | **Official site** | **Stickers** |
| <a href="docs/media/comic.mp4"><img src="docs/media/comic.jpg" width="190"></a> | <a href="docs/media/game.mp4"><img src="docs/media/game.jpg" width="190"></a> | <a href="docs/media/site.mp4"><img src="docs/media/site.jpg" width="190"></a> | <img src="docs/media/stickers.jpg" width="190"> |

Three original characters: **Vela** (a star-gazing idol, everything above), **Shen** (a late-night radio host, the same pipeline on a different picture) and **Candela** (a candle-crowned moth seraph with a second form, below).

## New in v4 · Candela: the rig *is* the picture

<p align="center"><a href="docs/media/candela.mp4"><img src="docs/media/candela.gif" width="560" alt="Candles light on her halo one by one, a gold flash, and her second form, Seraph Blaze, opens eight eyes on her wings"></a></p>
<p align="center"><b>▶ <a href="docs/media/candela.mp4">Watch the 41-second film</a></b> (1920 × 1080; every frame rendered from code): her layers pulled apart, four things a lock makes possible, an error map going from 191 to 0, the transformation, both forms side by side.</p>
<p align="center"><b>▶ <a href="docs/media/candela-full.mp4">Her full demo (2:22)</a></b>: the lock, the small things that move, a late-night stream, the transformation, holo cards, her own stickers, the trailer · <b>▶ <a href="docs/media/candela-vertical.mp4">Vertical demo (0:57, 9:16)</a></b>: she streams in Chinese and English, then turns into Seraph Blaze.</p>

A detailed picture (make-up around the eyes, layered wings, a halo, long hair) used to come apart the moment it moved: the model redraws every part a little differently from the picture. v4 locks the rig to the picture and measures it:

- **Pixel lock** (`build-rig.mjs --lock`, `cut/lock.mjs`): the eyes, brows and lips are cut from the picture itself; every pixel that shows at rest is made the picture's; what each part hides (the face under the hair, the wing under the dress) is filled so it can move. Frozen, the rig *is* the picture.
- **Audit as the gate** (`npm run audit -- cases/<n>`): 64 px cells more than 10/255 off the picture at rest — Candela's parts as the model drew them: **191 of 2,752**; locked: **0**, in both forms. Plus a seam check (the rig drawn half a pixel off, as a film draws it, against the picture sampled the same way: no line of background between parts), 20 poses at full size, a blink / gaze / turn sequence and an owner map, to look at before anything is filmed.
- **Forms** (`forms` in a film): a second form is its own rig cut from its own picture, never a cross-fade. Candles light one by one on the floating halo, a gold flash peaks, the rigs swap on that one frame (heads aligned, never both half there), the camera pulls back, eight eyes open on the wings in turn, the third eye last. A mandorla mask (`oval`) sits the 2:3 rig in a 16:9 frame.
- **Rich rigs** (`layers.json`): several wings from one root cut into pairs by angle (`wingPairs`), wings held still under the figure (`wingPin`), a part's fire flickering (`glow`), a crown that does not float, a hero pose's limits (`limits`), eyes drawn on wings that open (`cut/wing-eyes.mjs`), a third eye with its shut forehead built in, `cut.mjs --face-crop` for sharper, cheaper face parts. Her red lips part with the lips rig (`cut/lips.mjs --teeth-shade`: no painted grin swapped in), and her earrings swing on their hooks (`cut/pendant.mjs`: cut out of the hair they hang over, the hair under them filled in, a damped pendulum in the runtime). The same cut makes the picture's small things move on their own: the candle on her crown flickers from its wick (`--motion flame`), the moth on it beats its wings in bursts (`--motion flutter`), the snuffer at her hip swings on its chain with her body; `cut/unbg.mjs` takes the picture's grey background back out of a locked halo, so it sits on any film's background with no grey boxes or specks. Her neck turns with her head between the jaw and the collar (`neckFollow` in `puppet.json`), and `cut/underlay.mjs` sorts out what a turn shows beside the face: the front hair lets go of the pieces of jaw line and collar it had been painted with (they stayed behind as a second line), and the hair behind it is given the picture's own strands (no pale sliver down the neck).

| The picture · model-drawn parts · locked | Everyday form, 20 poses | Seraph Blaze, 20 poses |
|:-:|:-:|:-:|
| <a href="docs/media/candela-lock.jpg"><img src="docs/media/candela-lock.jpg" width="300"></a> | <a href="docs/media/candela-poses.jpg"><img src="docs/media/candela-poses.jpg" width="260"></a> | <a href="docs/media/candela-seraph-poses.jpg"><img src="docs/media/candela-seraph-poses.jpg" width="260"></a> |

The everyday form moves through the whole range (turns up to ±0.35 — further, the layers of a picture this dense slide apart —, nods, blinks, winks, happy eyes, gaze, talk, hair, wings, halo). Seraph Blaze is a **hero pose**: a picture this dense (four wing pairs, fire through the hair, a crown of candles) only holds together near the pose it was painted in, so that rig talks, its wings beat, its fire flickers and its eleven eyes open — but it does not turn its head, sway or blink (`limits` in its `layers.json`; a closed-eye picture of that form would let it blink). Candela, both forms, the transformation and the film: about 4,700 Flowith credits (≈ $4.7) on her canvas — about 1,360 exploring the design, 2,980 for the two rigs with their redos, 350 of sound (175 of it a discarded track). Her long version and the vertical demo added about 200 more: sound effects 63, the stream's Chinese voice 73, four English lines 61.

## What one picture becomes

| Module | What it is | Made with | Credits |
|---|---|---|---|
| **Character** | Master picture (pick from candidates), cut into 13 parts with hidden areas painted in, aligned, rigged; for calm or low voices a lips rig opens the character's own closed mouth instead of a painted grin | `cut/master.mjs`, `cut/cut.mjs`, `cut/fit.mjs`, `cut/build-rig.mjs`, `cut/lips.mjs` | ≈ 900 |
| **Scene** | One painting, split into far / room / near layers for parallax | `cut/scene.mjs` | ≈ 200 |
| **VTuber film** | Talking vertical film: continuous lip-sync from the voice, hair physics, rim light, bloom, chat overlays | `voice/say.mjs`, `film/render.mjs` | voice ≈ 4/s |
| **Live VTuber** | Webcam face tracking drives the same rig (OBS-ready transparent background) | `play/vtuber.html` | free |
| **Holo card** | Collectible card: the live character inside, foil, glitter and glare that follow the tilt (mouse / gyro) | `holo/index.html`, `holo/card.js` | free |
| **360° world** | Equirectangular panorama from one prompt, seam measured and repaired; tiny-planet → inside flight | `world/pano.mjs`, `world/view.js` | ≈ 50–100 |
| **Motion comic** | One comic page; panels and bubbles found automatically, lines typed into the bubbles in sync with the voice, a camera that reads panel by panel, and a video-model shot spliced in on the comic's own frame | `comic/detect.mjs`, `comic/wrap.js`, `stunt/stunt.mjs` | page 50 · shot ≈ 86/s |
| **Mini game** | Star Run: she rides a comet cloud over a looping sky; painted sprites; deterministic, recordable | `play/assets.mjs`, `play/runner.html` | ≈ 100–150 |
| **Official site** | A 2.5D site: NB3 depth maps turn the scene into a space that tears at its depth edges instead of stretching, over layers repainted behind it; the pointer is a light that relights the room with cast shadows (hers too); it opens as a point cloud with live distances and turns into the picture nearest first; scrolling pushes in toward her; parts exploding in 3D, a point-cloud portrait, the holo card, the 360° world, the comic in depth, a sticker wall, gl-transitions between sections (Three.js · GSAP · Lenis) | `site/scene25d.mjs`, `site/ldi.mjs`, `site/index.html`, `site/record.mjs`, `tools/build-pages.mjs` (the live demo) | depth + wide ≈ 150 |
| **Sticker pack** | Eight 2-second loops with captions, transparent GIF and animated WebP, plus a sheet | `stickers/make.mjs` | free |
| **Pixel lock + audit** | The rig at rest made the picture pixel for pixel, and measured: an error map, 20 poses at full size, the eyes' sequence, which part owns each pixel | `cut/lock.mjs`, `tools/audit.mjs` | free |
| **Forms** | A second form as its own rig; candles lit one by one, a gold flash, the swap on one frame, wings and eyes opening | `forms` / `candles` in a film, `cut/wings.mjs`, `cut/wing-eyes.mjs` | the second picture's parts |
| **Trailer** | 47 s of code: a cyan dither read-out of the picture, its 13 layers exploding in 3D with callouts, a fly-in to her alive in her world, a wall of every format, a galaxy of 168 tiles around her planet. Three.js scenes, gl-transitions cuts, GSAP-timed type and HUD, a sound-design track synthesised on the score's beat grid | `showcase/` · `tools/music.mjs`, `tools/beats.mjs` | music ≈ 4/s |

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
- **The mouth** (`voice/visemes.mjs`, `cut/lips.mjs`) — not a slideshow of mouth pictures: one open mouth is stretched continuously. Its opening follows loudness × the first formant (jaw height) × the syllable beat, its width follows the second formant (wide *i* vs round *u*), with fast attack and slow release, 35 ms ahead of the sound like real speech. Formants are measured relative to the speaker, so a high voice is not "always smiling". A stretched "ah" reads as a grin on a calm face, so `cut/lips.mjs` can rig the mouth the way it is drawn instead: the closed mouth is split at its line, the upper lip stays, the lower lip drops, and the inside (upper teeth, dark, tongue, in colours taken from the painted open mouth) shows in the gap.
- **The film** (`film/player.js`, `film/render.mjs`) — puppets, parallax scene with depth blur, rim light, bloom, grain, particles, captions, HTML overlays, cards, a 360° world, a comic page, clips and inserts — timed in seconds or against the script. ffmpeg mixes voices, sound and a ducked score and lands on −14 LUFS in two passes.
- **Stunts** (`stunt/stunt.mjs`) — the film renders its own frame, the video model gets it as first and last frame, and the shot is spliced in as an insert: the film's clock stops while it plays and resumes on the very same pose.

## Quick start

```sh
git clone https://github.com/flowith-ai/vibe-puppet && cd vibe-puppet
npm install                         # pixi.js, puppeteer-core, sharp, mediapipe (needs Chrome + ffmpeg on the machine)
npm test                            # 46 offline checks
npm run serve                       # then open http://127.0.0.1:5177/site/index.html  (or holo/, play/vtuber.html, play/runner.html?game=cases/vela/game)
node film/render.mjs cases/vela/film.json            # → cases/vela/out/film.mp4
npm run trailer-prep && npm run showcase             # the 47-second trailer (showcase/, see docs/TRAILER.md)
```

Make your own (a Flowith account; the CLI signs in with a browser link):

```sh
FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login      # sign-in kept in .cw/ (git-ignored)
node cut/master.mjs cases/me/puppet --n 4 --prompt "an original character: …"   # 4 candidates, ≈ 200
node cut/cut.mjs cases/me/puppet --pick 2                     # cut candidate 2 into parts, ≈ 650
node cut/fit.mjs cases/me/puppet && node cut/build-rig.mjs cases/me/puppet --lock
npm run audit -- cases/me                       # the gate: PASS rest 0, then look at out/audit-puppet/ (poses, eyes, owners) at 1:1
node cut/scene.mjs cases/me/scene --prompt "where they live: …"                 # ≈ 200
cp cases/vela/film.json cases/me/film.json      # write the lines and the voice style
node voice/say.mjs cases/me/film.json && node tools/voice-check.mjs cases/me/film.json && node film/render.mjs cases/me/film.json
node stickers/make.mjs cases/me                 # free
node site/scene25d.mjs cases/me/scene           # for the site: depth map + a 16:9 wide plate and its depth, ≈ 150; then cases/me/site.json (copy cases/vela/site.json)
node world/pano.mjs cases/me/world --prompt "the place, seen from the middle: …"   # ≈ 50–100
node play/assets.mjs cases/me                   # game art, ≈ 100–150
```

## How we know it works

Every step has a measurement, and the checks run on the real output, not on intentions.

| Check | How | Result |
|---|---|---|
| Parts recompose into the picture | `cut/fit.mjs` → `qa.json`, `qa.png` | Vela 8.3 · Shen 5.8 mean error (pass < 14) |
| The mouth follows the voice | `tools/lipsync-score.mjs` on `cases/vela/lipsync-test.json`: open-mouth area vs loudness per frame | correlation **0.92** (switching mouth pictures: 0.15); 0.24 big jumps/s; never open in silence |
| …with the lips rig too | the same on `cases/shen/lipsync-test.json` (Shen, `cut/lips.mjs`) | **0.83** (his stretched mouth: 0.81, and it looked like a grin); 0.1 big jumps/s; never open in silence |
| …and on Candela, both forms | the same with `--diff` (red lips: the open mouth is what differs from the closed one) on `cases/candela/lipsync-test.json` and `lipsync-test-seraph.json`, lips rig on both, each scored in one box around both her old and her new mouth (`--box 504,586,88,54` / `492,630,106,62`) | everyday **0.88**, Seraph Blaze **0.88** (her swapped-in open mouth, same boxes: 0.82 / 0.82); 0.8 / 0.9 big jumps/s (swapped: 2.3 / 3.1); open in silence 2% of frames |
| Every line is said as written | `tools/voice-check.mjs`: whisper.cpp transcribes each line, scored against the script | all lines pass, and the showcase's final mix (voices under music) transcribes right too |
| Stunts cut back invisibly | first/last frame of the shot vs the film's frame (mean \|Δ\|) | meteor 2.0 / 2.2 |
| Panoramas loop | `world/seam.mjs`: colour step across the wrap ÷ the picture's own column step | world 1.01 · game sky 3.71 → 0.97 after repair |
| Cuts on the beat | `tools/beats.mjs`: onset autocorrelation + dynamic-programming beat tracking | trailer score 139.95 BPM; every cut and every sound-design hit is placed on that grid |
| The rig at rest is the picture | `npm run audit`: 64 px cells more than 10/255 off `master.png`, frozen | Candela: model-drawn parts 191 / 2,752 → locked **0 / 2,752**, both forms |
| A transformation never double-exposes | every frame around the swap of `cases/candela/transform.json` | one rig or the other on each frame; the swap sits on the flash's peak |
| Frames are reproducible | `npm test` renders the same frame twice | Σ\|Δ\| = 0 |
| Loudness | two-pass loudnorm, `ffmpeg -af ebur128=peak=true` | −14.0 LUFS, true peak −1.4 dBFS |

## On Flowith

Two community templates come from this repo: **一张图，一个 IP** (the whole suite) and **一张图，虚拟主播** (just the VTuber film).
`node tools/pack-community.mjs suite|vtuber` packs them.

## Built with

[PixiJS](https://pixijs.com) (MIT, vendored) · [pixi-filters](https://github.com/pixijs/filters) (MIT, vendored) · [three.js](https://threejs.org) (MIT) · [GSAP](https://gsap.com) with SplitText & CustomEase (free standard licence) · [Lenis](https://lenis.darkroom.engineering) (MIT) · [gl-transitions](https://gl-transitions.com) (MIT) · [Fontsource](https://fontsource.org): Unbounded, JetBrains Mono, Noto Sans SC, Noto Serif SC (OFL) · [Puppeteer](https://pptr.dev) (Apache-2.0) · [sharp](https://sharp.pixelplumbing.com) (Apache-2.0) · [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe) (Apache-2.0) · [FFmpeg](https://ffmpeg.org) · [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (MIT, for checks) · and on [Flowith](https://flowith.io): Nano Banana 3 (pictures), Seed Audio (voices, music), HappyWan (video shots).

Code: MIT. Example characters, art, voices and music: see [ASSETS.md](ASSETS.md).
