# 一张图，虚拟主播 · 模板工程（vibe-puppet）

一张原创角色图 → Nano Banana 3 出定稿、拆成 13 个零件 → 代码绑成会说话、会眨眼、会转头的角色 → 竖屏口播片：直播间或深夜电台。
嘴型不是几张图来回切，而是跟着声音连续变化：张口看响度和第一共振峰（下巴），嘴形看第二共振峰（扁 / 圆），快张慢合、比声音提前 35 毫秒。
同一个角色还能接摄像头实时直播（`play/vtuber.html`，透明背景可进 OBS）。

示例：`film.mp4` 是 Vela 的星空直播间（24 秒），`samples/radio.mp4` 是沈既白的凌晨一点电台（20 秒）。两个角色都是原创的，在 Flowith 上生成。
同一个仓库还能做闪卡、360° 世界、动态漫画、小游戏、官网、表情包：见「一张图，一个 IP」模板和 README。

## 1. 目录

```
project.json · PROJECT.md · film.mp4 · poster.jpg · LICENSES.md · README.md · SKILL.md
cut/       定稿候选（master.mjs）、拆图（cut.mjs、prompts.mjs）、对齐验收（fit.mjs）、绑骨（build-rig.mjs）、嘴唇绑定（lips.mjs）、场景（scene.mjs）
runtime/   puppet.js：网格角色、2.5D 转头、头发物理、眨眼 / wink / 笑眼、连续口型（拉伸张嘴图，或嘴唇绑定）、下巴
voice/     say.mjs（Seed Audio 配音 + 切句 + 口型轨）、visemes.mjs（共振峰 → 张口 / 嘴形）
film/      player（逐帧播放器）、render.mjs（无头 Chrome + ffmpeg，配乐自动避让人声）、fx.js（轮廓光、柔光、颗粒、粒子）
play/      vtuber.html（摄像头面捕）、record.mjs（录屏）
tools/     selftest（npm test）、pose-sheet、music、voice-check（whisper 逐句核对）、lipsync-score
cases/     vela/film.json（直播间）、shen/film.json（电台）
```

## 2. 换成你的角色

准备：Node 18+、Chrome、FFmpeg；`npm install`；`FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login`。
可选：`whisper-cli`（whisper.cpp）和 `ggml-small.bin` 模型，用来逐句核对配音。

1. **定稿图**（4 张候选约 200 积分）：`node cut/master.mjs cases/<名字>/puppet --n 4 --prompt "<原创角色描述，正面半身>"`，看 `candidates.jpg`，用户挑一张。
   描述要让人一眼记住：发型轮廓、一个标志性配饰、明确的配色、有细节的服装。默认是深色纯背景 + 主光 + 彩色轮廓光。
2. **拆件**（约 650 积分）：`node cut/cut.mjs cases/<名字>/puppet --pick <k>`（用户自己的图：`--image 图.png`）。
3. **对齐、绑骨、验收**（免费）：`node cut/fit.mjs …`（qa.json pass）→ `node cut/build-rig.mjs …` → `node tools/pose-sheet.mjs cases/<名字>`，
   看张嘴 30/60/100%、眨眼、wink、笑眼、左右转头。哪个零件不好：`--redo <零件>`（约 50 积分）。
   张嘴看着像咧嘴笑或张得太大（男角色、安静的角色常见）：`node cut/lips.mjs cases/<名字>/puppet`（免费）改用嘴唇绑定：
   闭嘴图在唇线处一分为二，上唇不动、下唇张开，缝里露出牙、口腔和舌头。`--open 0.2` 是最大张口占嘴宽的比例，`--off` 换回来。沈既白用的就是这个。
4. **场景**（约 200 积分）：`node cut/scene.mjs cases/<名字>/scene --prompt "<场景>"`。
5. **片子**：直播间复制 `cases/vela/film.json`（LIVE、人数、弹幕、礼物），电台复制 `cases/shen/film.json`（ON AIR、最后一句后歌进来）。
   改 `lines`、`voice.style`、弹幕。台词要像人在说话：短句、有转折，不喊口号；`voice.style` 写清楚哪句笑、哪句停。
6. **配音**（约 4 积分/秒）：
   ```sh
   node voice/say.mjs cases/<名字>/film.json          # segments 要等于 lines
   node tools/voice-check.mjs cases/<名字>/film.json  # 每句 whisper 都听对；不对就改说法或重来
   ```
7. **配乐**（可选，约 4 积分/秒）：`node tools/music.mjs cases/<名字>/film.json --seconds 26 --out music/bed.wav --prompt "<轻柔纯音乐>"`，
   film.json 里 `"music": { "src": "music/bed.wav", "volume": 0.22, "duck": 4 }`。
8. **出片**：先出几张静帧 `node film/render.mjs cases/<名字>/film.json --still 5`，再 `node film/render.mjs cases/<名字>/film.json`。

## 3. 重新渲染示例

```sh
npm install && npm test                    # 36 项离线检查
node film/render.mjs cases/vela/film.json film.mp4
node film/render.mjs cases/shen/film.json
```

## 4. 生成素材用的提示词

- 定稿图和零件：`cut/prompts.mjs`（LOOK、MASTER、PARTS），角色描述在 `cases/<名字>/puppet/cut-log.json`。
- 场景：`cut/prompts.mjs`（SCENE、SCENE_LAYERS），`cases/<名字>/scene/scene.json`。
- 配音：film.json 的 `voice.style`；配乐：音乐旁边的 `.json`。

## 5. 交片前检查

- `qa.json` pass；姿势表里嘴在嘴唇上、张口自然、眼睛能闭上、转头时头发上方不露皮肤。
- 配音段数 = 台词句数；`voice-check` 每句都过；字幕和台词一字不差。
- 口型：复制 `cases/vela/lipsync-test.json`（定机位、无动作）渲染，`node tools/lipsync-score.mjs out.mp4 --box x,y,w,h`：相关系数 > 0.8，静音时不张嘴（Vela 0.92；沈既白用嘴唇绑定，复制 `cases/shen/lipsync-test.json`，0.83）。
- `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` 约 −14 LUFS、真峰值 ≤ −1 dBTP；`ffmpeg -v error -i out.mp4 -f null -` 什么都不打印。
- 只用原创角色；不用真人照片、名人、别家 IP 和商标；画面上的字全部由代码写。
