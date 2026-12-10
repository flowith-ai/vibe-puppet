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
| `lines` | `[{ text, say?, actor?, lipsync?, hideCaption? }]` — `say` is spoken when it differs from the caption; `lipsync: false` for a voice-over with the mouth shut |
| `background` | `{ color, layers: [{ src, depth, scale }] }` — depth 0 (far, still) … 1 (near, moves with the camera) |
| `foreground` | `{ layers }` drawn in front of the puppets |
| `bgAlpha`, `fgAlpha`, `dim` | keys `{ t, a }`: fade the scene in, darken it behind the puppet |
| `puppet` or `actors` | one puppet, or several `[{ id, src, x, y, scale, seed, wind, path, xray, t0, t1 }]`; the first-listed is drawn first |
| `head` / `tracks` | keys for the main puppet / per actor id (below) |
| `camera` | keys `{ t, zoom, x, y, rot, ease }` |
| `captions` | `{ bottom, size }` as fractions of the height |
| `overlays` | `[{ t0, t1, html, css, in, out, slide }]` — HTML over the picture; `--p` (0…1) runs through it for CSS animation |
| `clips` | `[{ t0, t1, frames, count, fps, offset, audio }]` — footage that plays **over** the film (the film keeps going) |
| `inserts` | `[{ t0, frames, count, fps, len, offset, audio, fadeIn, fadeOut }]` — footage that **pauses** the film; it resumes on the same pose |
| `music`, `sfx` | `{ src, volume, start }`; `[{ src, t, volume }]` |

`node film/frames.mjs video.mp4 cases/<name>/clips/x --from 2 --len 3` turns any video into a clip or insert.

## Head keys

`{ t | cue, yaw, pitch, roll, body, brow, bounce, gx, gy, blink, life, wind, ease }`

- `yaw`, `pitch` −1…1 (about ±30°), `roll`/`body` radians, `brow` −1…1, `bounce` pixels up, `gx`/`gy` gaze −1…1.
- `life` 0…1: how alive the idle motion is (breathing, sway, blinks, saccades). 0 holds the picture perfectly still.
- `blink` forces the eyes shut (1) on top of the automatic blinks; `wind` scales the hair's breeze.
- `ease`: `linear`, `in`, `out`, `inOut` (default), `back` — the curve *into* this key.

## X-ray

`puppet.xray`: keys `{ t, explode, wire }` — `explode` 0…1 fans the layers into a tilted stack, `wire` shows the meshes.
`puppet.xrayStyle`: `{ fontSize, spread, names: { back_hair: "后发", … } }` for the labels.
