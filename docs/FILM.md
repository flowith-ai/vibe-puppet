# Film format

A film is one JSON file next to its assets (`cases/<name>/film.json`). Every path in it is relative to that folder.
`film/player.html?film=cases/<name>/film.json` plays it in a browser; `node film/render.mjs cases/<name>/film.json [out.mp4]` renders it.
Everything is a pure function of the frame number, so any frame can be rendered alone (`--still 12.5`) and renders the same every time.

## Times: seconds or the script

Any key, overlay, clip or insert can be timed in seconds (`"t": 4.2`, `"t0"`/`"t1"`) or against the script:

| Field | Means |
|---|---|
| `"cue": 3` | when line 3 starts (lines count from 1) |
| `"cueEnd": 3` | when line 3 ends |
| `"dt": 0.2` | plus 0.2 s (negative is fine) |
| `"until": 4` / `"untilStart": 5` / `"len": 2.5` | a span's end: end of line 4 / start of line 5 / 2.5 s after it starts; `"dt1"` adds to it |

Lines without audio timing get an estimate from their length, so a draft plays before any voice exists. `voice/say.mjs` replaces the estimates with the real timing.

## Top level

| Field | |
|---|---|
| `fps`, `width`, `height`, `duration` | `autoDuration: true` sets the duration from the last line plus `tail` seconds |
| `canvas` | the Flowith canvas voices and stunts are made on |
| `voice` | `{ style, start, gap, voices: [card] }` — `style` is how it is said; `voices` reuses a voice from an earlier take |
| `voiceDir` | folder for this film's voice (default `voice`) |
| `lines` | `[{ text, say?, actor?, lipsync?, hideCaption?, mouthScale? }]` — `say` is spoken when it differs from the caption; `lipsync: false` for a voice-over with the mouth shut; `mouthScale` (default 1) scales how wide the mouth opens, for a calm line on a rig whose drawn open mouth is wide. `voice/say.mjs` gives each line a `visemes` file `{ keys, rate, open, form }`: the continuous mouth track (opening and lip form, 100 per second) |
| `background` | `{ color, layers: [{ src, depth, scale, blur }] }` — depth 0 (far, still) … 1 (near, moves with the camera); `blur` is depth of field in px |
| `foreground` | `{ layers }` drawn in front of the puppets |
| `bgAlpha`, `fgAlpha`, `fxAlpha`, `dim` | keys `{ t, a }`: fade the scene in, fade the particles, darken the scene behind the puppet |
| `puppet` or `actors` | one puppet, or several `[{ id, src, x, y, scale, seed, wind, path, xray, rim, mouth, alpha, t0, t1, fade, edges, oval, clip, forms, candles, ignite }]`; x / y place the canvas centre; the first-listed is drawn first. `rim`: up to two rim lights `[{ from: [x, y], color, width, strength }]`. `mouth: "shapes"` switches between mouth pictures instead of the continuous mouth. Masks and transformations: below |
| `head` / `tracks` | keys for the main puppet / per actor id (below) |
| `camera` | keys `{ t, zoom, x, y, rot, ease }` |
| `captions` | `{ bottom, size }` as fractions of the height |
| `overlays` | `[{ t0, t1, html, css, in, out, slide }]` — HTML over the picture; `--p` (0…1) runs through it for CSS animation |
| `clips` | `[{ t0, t1, frames, count, fps, offset, audio, zoom }]` — footage that plays **over** the film (the film keeps going); an `fps` above the source's plays it faster |
| `inserts` | `[{ t0, frames, count, fps, len, offset, audio, fadeIn, fadeOut }]` — footage that **pauses** the film; it resumes on the same pose |
| `music` | `{ src, volume, start, at, fadeIn, duck, duckThreshold }` — `start`: seconds into the track; `at`: the output second it comes in; `duck`: ratio of a compressor keyed by every other sound, so voices sit on top |
| `sfx` | `[{ src, t, volume, outputTime, offset, len }]` — `offset` / `len` cut a slice out of a longer file (with `outputTime: true`), e.g. one line of another film's voice track |
| `fx` | finishing, below |
| `cards`, `world`, `comic` | a holo card, a 360° panorama, a comic page — below |
| `transparent` | render with a transparent background (`render.mjs --frames dir` writes PNGs with alpha: stickers) |

`node film/frames.mjs video.mp4 cases/<name>/clips/x --from 2 --len 3` turns any video into a clip or insert.
`node film/device.mjs in.mp4 out.mp4 --scale 0.7` puts it in a phone frame over its own blur first (a website; `--crop` for a landscape game).

## Finishing: `fx`

```json
"fx": { "grade": { "contrast": 1.06, "saturation": 1.1, "gamma": 1, "brightness": 1 },
        "bloom": { "threshold": 0.93, "strength": 0.55, "blur": 10 },
        "vignette": 0.3, "grain": 0.035,
        "particles": [{ "kind": "bokeh", "count": 22, "colors": ["#ffd58a"], "size": [24, 80], "speed": [3, -8], "alpha": [0.12, 0.32], "layer": "back", "seed": 3 }] }
```

Grade → bloom → vignette and grain run on the film's world (not on inserted footage, which was made from finished frames already).
Keep the bloom threshold high (≥ 0.9) on light skin and white clothes, or faces blow out. Particle `kind`: `bokeh`, `sparkle`, `dust`, `rain`, `petal`;
`layer`: `back` (behind the puppet) or `front`; also `twinkle`, `sway`, `spread`, `blend: "normal"` (default is additive).

## Holo card: `cards`

`[{ puppet, art: [{ src, depth, scale }], name, title, no, rarity, badge, theme: { gold, accent, plate }, place: { x, y, scale }, w, h, foil, glitter, glare, pattern, t0, t1, id, keys }]`
— a card with the live puppet inside; `keys` `{ t, tx, ty, x, y, s, rot, a, smile, wink }`: `tx`/`ty` tilt it (−1…1) and the foil follows. `holo/index.html?card=…` is the same card, interactive.

## 360° world: `world`

`{ src, pole, t0, t1, keys: [{ t, yaw, pitch, roll, fov, d }] }` — a panorama drawn behind everything; degrees; `d` 1 with pitch −90 is a tiny planet, 0 is standing inside.
`world/view.js` exports `planetToInside(k)` for the classic fly-in.

## Comic page: `comic`

`{ src, data, scale, bubbles: [{ panel, bubble, text, cue | t, cps, size, color }] }` — `data` is `comic.json` from `comic/detect.mjs`; each bubble's text is typed in as its line is
spoken (`cue`) and wrapped at phrase breaks (`comic/wrap.js`). Camera keys can name a panel: `{ t, panel: 2, fit: 1.05, cover, dx, dy }`.

## Masks, forms and candles (an actor's fields)

- `fade: [from, to]` (fractions of the canvas height): the lower body fades out. `edges: 0.05`: all four sides fade over that fraction of the
  canvas (wings the picture cuts at its border). `oval: [cy, r, soft]`: a mandorla, everything outside an ellipse of the canvas's shape (`r` of
  its size, centred `cy` down it) fades over `soft` of its radius: a 2:3 rig in a 16:9 frame without a straight cut anywhere.
- `forms: [{ src, t, fx, unfold, eyes, third, ring, rise, fall, scale, fade, edges, oval }]`: the same character as another rig from `t` on
  (a transformation). Its head is put where this one's is (`scale` on top), so the face does not jump. With `fx` (`"ignite"` or `"flash"`) a
  gold flash rises over `rise` (0.5 s) to cover the frame on the very frame the rigs swap, then falls over `fall` (1.1 s), and a ring of light
  is thrown out from her head (`ring`: its seconds, `false` for none). There is never a cross-fade: one rig or the other, never both half there.
  After the swap the wings grow out from their root over `unfold` s (0: there at once — use 0 for a dense rig whose wings tear when scaled),
  the eyes on the wings open one after another over `eyes: [start, seconds]`, the third eye over `third: [start, seconds]`.
- `clip: [x, y, w, h]` (in the film's frame, at camera zoom 1): the actor is only seen inside that box — a cell of a grid.
- `candles: [[x, y], …]` (wick tips on the rig's canvas) and `ignite: [t0, t1]`: flames lit one after another, riding on the halo as it floats.

## Head keys

`{ t | cue, yaw, pitch, roll, body, brow, bounce, gx, gy, blink, smile, wink, life, wind, flap, halo, unfold, wingEyes, thirdEye, ease }`

- `yaw`, `pitch` −1…1 (about ±30°), `roll`/`body` radians, `brow` −1…1, `bounce` pixels up, `gx`/`gy` gaze −1…1.
- `life` 0…1: how alive the idle motion is (breathing, sway, blinks, saccades). 0 holds the picture perfectly still.
- `flap` 0…1 beats the wings, `halo` lifts a halo; `unfold`, `wingEyes`, `thirdEye` 0…1 override a form's own timing (rigs that have them).
- `blink` forces the eyes shut (1) on top of the automatic blinks; `wink` closes one eye; `smile` above 0.5 switches to happy (closed, curved) eyes — so a wink reads only while `smile` is low; `wind` scales the hair's breeze.
- While a line is spoken the mouth follows its track; talking also adds a little pitch and brow with the opening.
- `ease`: `linear`, `in`, `out`, `inOut` (default), `back` — the curve *into* this key.

## X-ray

`puppet.xray`: keys `{ t, explode, wire }` — `explode` 0…1 fans the layers into a tilted stack, `wire` shows the meshes.
`puppet.xrayStyle`: `{ fontSize, spread, names: { back_hair: "后发", … } }` for the labels.
