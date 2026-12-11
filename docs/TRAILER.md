# The trailer is code

`docs/media/showcase.mp4` — 《一张图，能变成什么？》, 47 s, 1080 × 1920, 30 fps — is a web page stepped frame by frame.
Nothing is edited in a timeline app: the edit, the camera moves, the type, the HUD and the sound design are all in `showcase/`,
timed against the beat grid of the score.

```
cases/vela/trailer/trailer.json   the edit's data: score + beat grid, voice lines, clips, sections, labels
showcase/prep.mjs                 cuts every clip the edit uses out of the rendered formats → numbered JPEGs (+ 360×640 tiles), sticker loops, lip-sync scope data
showcase/index.html + main.js     the picture: three.js shots → gl-transitions cuts → a finishing pass
showcase/hud.js + hud.css         the type and HUD (DOM over the canvas), animated by the same GSAP timeline
showcase/engine.js                renderer, passes, transition/finishing shaders, footage loader, the live PixiJS puppet as a three.js texture
showcase/sfx.mjs + mix.mjs        sound design synthesised on the beat grid, voices, the score ducked under them, −14 LUFS
showcase/render.mjs               headless Chrome → ffmpeg (PNG frames), then the mix laid under
```

```sh
npm run trailer-prep        # free: footage, stickers, scope data (render the formats first: film, card, world, comic, game, site)
npm run showcase            # → docs/media/showcase.mp4
node showcase/render.mjs cases/vela out.mp4 --still 2.4,36.5   # stills to look at
npm run serve               # then http://127.0.0.1:5177/showcase/index.html?case=cases/vela  (plays it live)
```

## The shots

| Time | Shot | What it is |
|---|---|---|
| 0–1.8 s | `hero` | The picture as a cyan ordered-dither read-out (Bayer 4 × 4); a scan line sweeps it back to colour. Big type 「1 张图」, the source's data |
| 1.8–5.2 s | `hero` | It splits into its 13 Nano Banana 3 parts in 3D — closed eyes, happy eyes and open mouths included — with mesh wireframes and a callout column (leader lines to each layer). The camera swings across the stack and dives in |
| 5.2–6.9 s | `hero` | The layers snap back (13 ticks) into one still picture; she says 「可现在，你看。」 in the score's silence |
| 6.9 s | `hero` | The drop: the parts swap for the live rig, her world flies in from depth (far, room and near planes, particles), flash, aberration, a shake; she turns and smiles while the rig's parameters stream on the left |
| 8.6–12.1 s | `mosaic` | Her shot shrinks into the middle of a 5 × 5 wall of every format, tiles flipping in on eighth notes; then a log-space dive into the VTuber tile, which is the next clip's first frame |
| 12.1–30.9 s | clips | The eight formats, one or two bars each, joined by gl-transitions (GlitchDisplace, PixelStretch, LensPush, CrossZoom, ComicPanels, StripDatamoshGlitch, WhipPan, TileShuffle); a section title per format; in the VTuber section a scope draws her voice and her mouth track live |
| 30.9–32.6 s | `strobe` | Sixteenth-note cuts through the formats, desaturated, under 「一张图」 |
| 32.6–34.4 s | `still` | The breakdown: the source picture, alone, 「全部，来自这一张图。」 |
| 34.4–39.5 s | `planet` | The final drop: 168 tiles of the formats on a three-arm log spiral around her, above her world as a planet; they all fall into her on the last two beats |
| 39.5–47.3 s | `hero` | 「晚安，下次见。」, a wink, the end card |

## How the pieces fit

- **One clock.** `seek(frame)` sets t = frame / 30, seeks one paused GSAP timeline to t (`immediateRender: false` everywhere, so seeking is a pure function of t), renders the shot(s) active at t, and updates the DOM. The hair physics steps forward a frame at a time, so stills are rendered after the 20 frames before them.
- **Shots** render into multisampled render targets. Where two overlap, a gl-transitions shader mixes them (its GLSL is used as published, with its own uniforms); otherwise the shot is copied. A finishing pass then adds chromatic aberration, a glow from the mip chain, vignette, grain, scanlines, flashes, glitch slices and a shake — all driven by the timeline.
- **The live character** is the same `runtime/puppet.js` rig as everywhere else, drawn by PixiJS into an offscreen canvas that three.js uses as a texture, posed by the timeline and the voice's mouth track.
- **Footage** is the formats' own renders, cut by `prep.mjs` into JPEG sequences; a mosaic tile and the clip it dives into show the same frame at the cut.
- **Sound** is synthesised (impacts, whooshes, risers, glitches, ticks, shutters, seeded noise) on the score's beat grid by `sfx.mjs`, mixed with the voices sliced out of each format's own voice track (so lips and voice stay in sync) and the score, which ducks under the voices.

## Make one for your character

Copy `cases/vela/trailer/trailer.json`: point `music` at a score (`node tools/music.mjs cases/<n>/trailer/trailer.json --seconds 52 --out music/score.wav --prompt "…"`, then `node tools/beats.mjs` on it for `bpm` and `firstBeat`),
`voice` at your lines (`node voice/say.mjs` on a small film JSON like `cases/vela/trailer/voice.json`), and `clips` at your rendered formats.
The edit itself (which shot on which bar) is in `showcase/main.js` (`EDL`) and the type in `showcase/hud.js`.

## The long version

`docs/media/full.mp4` — 《一张图，一个 IP · 全部案例（完整版）》, 4:13, 1920 × 1080 — plays every case whole (Candela last), one chapter each, on one grid:
the screen on the left (each case at its own aspect, over a blurred copy of itself), a panel on the right with the chapter number and name,
what the case is, three or four bullets that come in as the case shows them, the tools and the credits it takes, and a progress bar of all eleven chapters (00–10).
Chapters change with one wipe; each case keeps its own sound (voices, music), and a music bed plays under the ones that have none.

```
cases/vela/trailer/full.json      the chapters: title, text, bullets (seconds into the case), tools, cost, footage, sound
showcase/full-plan.js             the clock shared by the picture and the sound: a 1 s hold on each chapter's first frame, then its items back to back
showcase/full.html / full.js / full.css   the page (DOM only), stepped by window.seek(frame)
showcase/full-prep.mjs            the footage as JPEG sequences, the 13 parts trimmed for the parts grid → trailer/full/gen.json
showcase/full-mix.mjs             the sound, −14 LUFS (`"sfx": false` in full.json: the cases' own sound and the beds only, no synthesised whooshes or ticks)
```

```sh
npm run full-prep      # the trailer's opening without type (chapter 00), a 10 s holo card, the footage
npm run full           # → cases/vela/trailer/out/full.mp4, and docs/media/full.mp4 for sharing
node showcase/render.mjs cases/vela x.mp4 --page full --still 30,135   # stills
```

## The intro poster

`docs/media/intro.png` (2160 × 3840) is `showcase/poster.html` shot at 2×: the picture and its 13 layers as an exploded view with a leader to each,
the rig's expressions, the pipeline with tools and credits, the nine formats, the numbers, and a QR code to the repository.
`npm run poster` (it makes the layers, the faces from the pose sheet and the master JPEG it needs first).
