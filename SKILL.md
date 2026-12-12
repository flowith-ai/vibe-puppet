---
name: vibe-puppet
description: Turn one picture of an original character into a whole IP with Nano Banana 3 on Flowith — a rigged 2D puppet (Live2D-style) with real lip-sync, talking VTuber films, a holo card, a 360° world, a motion comic with a video-model shot, a mini game, an official site and an animated sticker pack. Use when someone wants a character from an image to talk, stream, or become cards, comics, games, sites or stickers.
---

# vibe-puppet

One picture → 13 parts (Nano Banana 3) → a PixiJS mesh puppet → everything else renders from that rig with one deterministic player
(JSON films rendered by headless Chrome + ffmpeg). Read `README.md` for what each module looks like and `docs/FILM.md` for the film format.
`cases/vela/` has every module filled in; copy from it.

## Before you spend anything

- Paid steps run on the user's Flowith account through `@flowith/canvas-cowork` (sign-in kept in `.cw/`). Say the price first and wait for an ok:
  master candidates ≈ 50 each, parts ≈ 650, a redo ≈ 50, scene ≈ 200, voice ≈ 4/s, music ≈ 4/s, panorama 50 (+50 if the seam needs repair),
  comic page 50, game art 100–150, site depth maps ≈ 150, HappyWan ≈ 86/s.
- Free and local: fit, rig, pose sheet, every render, the holo card, the site (once its depth maps exist), stickers, the sticker wall, `npm test`.
- Original characters only — no existing IP, no real people. No text painted by a model: all words are captions, overlays or typed bubbles.

## The character (everything depends on it)

1. `node cut/master.mjs cases/<n>/puppet --n 4 --prompt "<an original character, front-facing upper body>"` → `candidates.jpg`. Show it; the user picks.
   Ask for a strong, readable look: silhouette, one signature accessory, a clear colour palette, a costume with detail; the default look block
   (`cut/prompts.mjs` LOOK) asks for key-visual lighting with a coloured rim light. A dark plain background (`--bg "Plain flat very dark navy background"`)
   gives better lighting than light grey.
2. `node cut/cut.mjs cases/<n>/puppet --pick <k>` (or `--image file.png` for the user's own picture).
3. `node cut/fit.mjs cases/<n>/puppet` → `qa.json` must say `pass` (mean error < 14); look at `qa.png`. Redo a flagged part: `--redo face_base`, then fit again.
4. `node cut/build-rig.mjs cases/<n>/puppet` (it logs which open mouth it chose and how much of the face it took from the picture), then
   `node tools/pose-sheet.mjs cases/<n>` and **look at the sheet**: the mouth opens on the lips at 30/60/100 %, blink and wink close, happy eyes, head turns show no skin above the hair.
   For a detailed picture (make-up around the eyes, wings, a halo, long hair) add `--lock`: the eyes, brows and lips are cut from the picture
   itself (the upper lid comes down to blink, the make-up stays on the face) and every pixel that shows at rest is made the picture's, so the
   rig at rest matches the picture to within compression (check: render a still with `life: 0, wind: 0` and diff it against `master.png`).
   The model's parts then only supply what is hidden until the rig moves. `layers.json` `{ "z": { "wings": 1.5, "halo": -1 } }` restacks
   parts the character wears differently (wings draped over the back hair, a halo that passes behind the head).
   **The gate**: `npm run audit -- cases/<n> [--rig puppet]` must print `PASS rest: 0 of … cells` (no 64 px cell of the frozen rig more than 10
   off `master.png`), and its seam map (`seams-face.jpg`: the rig half a pixel off, as films draw it), 20-pose sheet, eye sequence and owner map (`cases/<n>/out/audit-<rig>/`) are looked at at 1:1 before a film is made.
   A rig that fails is not handed over: fix the part (recut, `--redo`), never the threshold.
   Face parts sharper and cheaper: after the whole-picture cut, `node cut/cut.mjs cases/<n>/puppet --face-crop` cuts the face parts again from a
   box around the face at 1K (`--redo face_base` for the face itself).
   More in `layers.json`, for a rich picture (`cases/candela/puppet-climax/layers.json`): `wingPairs: true` (several wings from one root, cut into
   pairs by angle; `wingRoot: [x, y]` pins the root), `wingPhase` (0: the pairs beat as one), `wingPin: 260` (wings held still under the figure,
   beating only beyond it), `stillHair: true`, `limits: { yaw, pitch, roll, flap, gazeX, blink, … }` (clamps any pose key: a hero pose the picture
   can only hold so far — set a key to 0 when the audit's sheets show that motion tearing; without a closed-eye picture, `blink: 0`),
   `snapBlink: true` (eyes open or shut, never half-way),
   `crown: true` (a halo that does not float), `glow: { back_hair: 0.35 }` (a part's fire flickers), `solid: true` (no see-through cracks inside
   the figure; for still hair on a dark ground). Eyes drawn on wings: edit the master to close them (one paid edit), then
   `node cut/wing-eyes.mjs cases/<n>/puppet <shut.png>` before building; they open with `wingEyes`. A third eye gets its shut forehead built in.
   A transformation is a second rig cut from its own picture (`cases/<n>/puppet-<form>`), never an outfit cross-fade; films switch with `forms`.
   If the open mouth reads as a grin or a gape (common on calm, cool or low-voiced characters), rig the lips instead: `node cut/lips.mjs cases/<n>/puppet [--open 0.2]`
   splits the closed mouth at its line (upper lip stays, lower lip drops, the inside shows; `--off` undoes it). On dark lips add `--teeth-shade 0.85`
   (a bright teeth band under the line reads as a white seam when small). Look at the sheet again, then score it with a locked-off copy of the film
   (`cases/shen/lipsync-test.json`; `lipsync-score.mjs --diff` for red lips): correlation above 0.8, never open in silence.
   Earrings and charms painted over the hair: `node cut/pendant.mjs cases/<n>/puppet --id earring_l --box x,y,w,h --pivot x,y` cuts each out (the
   picture's own pixels, so the rest stays the picture) and fills the hair under it; it swings on its hook. Run the audit again after.
   The same tool for any small thing in the picture (`cases/candela/puppet/puppet.json` has one of each): a charm on a chain at the hip
   (`--under body --fill dark --include "x1,y1,x2,y2,…"` — the fill under it is the dark of the dress, the include polygon is the thing's exact
   outline), a candle flame (`--under halo --pick all --motion flame --base x,y --fill clear`: it flickers from its wick), a moth's wings
   (`--pick all --motion flutter --root x,y`: they beat from their root, in bursts). Then `node cut/unbg.mjs cases/<n>/puppet --parts halo` (and `--mode alpha --box …` around a flame's glow):
   a locked part that owns the picture's grey background shows it as boxes and specks on any other film background; this takes it back out.
   Look at the 1:1 sheet zoomed on each one, on the film's own background.
   Turn the head only as far as the 1:1 sheets stay whole (a dense picture tears past ±0.35: set `limits.yaw`).
   Then look at the jaw and the sides of the neck in the turned poses at 2×: a second jaw line, a pale sliver of hair down the neck, a piece
   of collar moving with the hair, a light wedge under the chin. `"neckFollow": { "y": [jaw, collar], "half": 170, "fall": 90 }` in
   `puppet.json` turns the neck with the head from the jaw (canvas y) down to nothing at the collar; `node cut/underlay.mjs
   cases/<n>/puppet --box x,y,w,h --trim 16 --shade` (a box around the face and neck) takes the jaw line and collar out of the front
   hair, gives the hair behind it the picture's strands and the hidden neck the shadow under the chin. The audit must still pass.
5. Scene: `node cut/scene.mjs cases/<n>/scene --prompt "<place>"` → far / room / near layers.

## Talking film (the VTuber template)

1. Copy `cases/vela/film.json` (stream: chat overlays, LIVE badge) or `cases/shen/film.json` (radio, music coming in). Write lines that sound like a person
   talking — short, with a turn in them, no slogans. `voice.style` says how (mood, pace, where to smile).
2. `node voice/say.mjs cases/<n>/film.json` — must print `segments` = `lines`. Then `node tools/voice-check.mjs cases/<n>/film.json`: every line must pass
   (whisper hears what the caption says; `--lang en` for English lines). A line that fails: rephrase it or redo the take. If the words are all
   there but split into the wrong lines (lines with pauses of their own), set `voice.breaks: [s, …]` (where the lines part, seconds into
   `script.wav`; whisper-cli `-ml 1` gives the word times) and run `say.mjs` again: no new take is paid for.
3. Stills first (`node film/render.mjs … --still 3.2`), then the film. Music: `node tools/music.mjs cases/<n>/film.json --seconds 30 --prompt "…" --out music/bed.wav`,
   `"music": { "src", "volume", "duck": 4 }` so the voice sits on top.
   Two languages: a line's `sub` is its caption in the other one (smaller, under it; `\n` breaks a line where it should); lines from several
   takes go in as `sfx` slices of each `script.wav` (`offset`, `len`) with that take's `visemes` (`cases/candela/vertical.json`: a vertical
   demo, a Chinese and English stream, then the transformation). For phones (9:16): `captions.inset` keeps them clear of the app's buttons (0.12 each side), nothing in the bottom
   20 % or the top 180 px. Particles of any kind take `t: [t0, t1]` (embers only after a transformation).
4. Lip-sync check if anything looks off: render a locked-off copy (`cases/vela/lipsync-test.json`) and `node tools/lipsync-score.mjs out.mp4 --box x,y,w,h` —
   correlation above 0.8, no open mouth in silence.

## The other modules (copy the Vela files)

- **Holo card**: `cases/vela/card.json` → `holo/index.html?card=cases/<n>/card.json` (live), or in a film via `"cards"` (`cases/vela/card-film.json`). Free.
- **360° world**: `node world/pano.mjs cases/<n>/world --prompt "<the place seen from the middle>"` — prints the seam ratio (≈ 1 is invisible; it repairs above 1.6).
  Film: `cases/vela/world-film.json` (tiny planet → inside, then she appears).
- **Motion comic**: `node comic/page.mjs cases/<n>/comic --panels "… | … | … | …"` → `node comic/detect.mjs cases/<n>/comic` → check `detect.jpg`
  (4 panels, one bubble each) → film `cases/vela/comic-film.json` (bubbles typed with the voice, camera keys by `panel`). The video-model shot:
  `node stunt/stunt.mjs cases/<n>/comic-film.json --name x --at T --end T --prompt "… returns to exactly the same frame"`; check the lock
  (mean |Δ| of `first.png` / `last.png` against the film's frame under 8) before adding it to `inserts`.
- **Mini game**: `node play/assets.mjs cases/<n>` (sky that loops + sprites) → `play/runner.html?puppet=cases/<n>/puppet&game=cases/<n>/game`;
  record: `node play/record.mjs "play/runner.html?demo=1&puppet=…&game=…" out.mp4 --seconds 12 --w 1920 --h 1080`.
- **Official site (2.5D)**: `node site/scene25d.mjs cases/<n>/scene` (NB3 depth map of the plate + a 16:9 wide plate and its depth, ≈ 150, aligned automatically; then, free, the layers behind each picture that the site's tears show, `site/ldi.mjs`) →
  copy `cases/vela/site.json` (hero title, puppet placement, `behindTitle` depth, what stands in `front` of the puppet, `survey` spots and the light per `portrait` / `wide`; sections without data are dropped) →
  `site/index.html?site=cases/<n>/site.json`. Record: `node site/record.mjs cases/<n>/site.json out.mp4 --w 540 --h 960 --dpr 2` (phone) or `--w 1600 --h 900 --dpr 1.2` (desktop);
  a `.jpg` output with `--at 2.6,9` takes stills. Look at the stills: the title should read between the depth planes, nothing important under the copy.
- **Stickers**: `node stickers/make.mjs cases/<n>` → 8 GIF + WebP + `sheet.png`. Her own set (text, type, expressions, which rig, framing):
  `cases/<n>/stickers.mjs` (copy `cases/candela/stickers.mjs`); without it, the Vela set.
- **Sound effects**: `node tools/music.mjs cases/<n>/film.json --kind sfx --seconds 2 --prompt "<one sound, dry, no music>" --out sfx/hit.wav`
  (Seed Audio, ≈ 4 credits/s: keep them short and reuse them). A film's `sfx` entries place them; listen to every one in the mix.
- **Trailer** (`showcase/`, `docs/TRAILER.md`): render the formats first, then copy `cases/vela/trailer/trailer.json` (score + `bpm`/`firstBeat` from
  `node tools/beats.mjs`, voice slices with their offsets in each format's own voice track, clips), `node showcase/prep.mjs cases/<n>`,
  stills with `node showcase/render.mjs cases/<n> out.mp4 --still 2.4,12.5,36` (**look at them**), then the full render. The edit is `EDL` in
  `showcase/main.js`, the type in `showcase/hud.js`. The older JSON showcase (`cases/vela/showcase.json`, `npm run showcase-v1`) still renders.
- **Long version** (a chaptered demo, `--page full`): copy `cases/candela/trailer/full.json` (chapters of the character's own clips; `bgm`: one
  continuous score under everything, cut on downbeats with `node tools/bed.mjs music.wav --plan "a-b,c-d" --out bed.wav` so its hit lands on a
  picture event; `duck` sidechains it under the voices; `sfx`: a sound into each wipe and events per chapter). `node showcase/full-prep.mjs cases/<n>`,
  stills with `--page full --still …`, then the render.

## Before you hand over

`ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` ≈ −14 LUFS, true peak ≤ −1; `ffmpeg -v error -i out.mp4 -f null -` prints nothing; the
length (`ffprobe -show_entries format=duration`) is the film's, and `-af silencedetect=n=-45dB:d=0.6` finds no gap where a sound should play
(both mixers pad every input to the film's length: ffmpeg 9's `amix` can otherwise end the mix early and cut the film); a contact sheet
(`ffmpeg -i out.mp4 -vf "fps=1/2,scale=150:-1,tile=12x2" -frames:v 1 sheet.png`) looked at; `npm test` passes after code changes;
every rig in it passes `npm run audit`.
