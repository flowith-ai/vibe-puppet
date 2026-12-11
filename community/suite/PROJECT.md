# 一张图，一个 IP · 模板工程（vibe-puppet）

> 在线示例：https://flowith-ai.github.io/vibe-puppet/ · 代码：https://github.com/flowith-ai/vibe-puppet（MIT）

一张原创角色图 → Nano Banana 3 出定稿、拆成 13 个零件 → 代码绑成会说话、会眨眼、会转头的角色 → 同一个角色做成：
口播片（虚拟主播）、镭射闪卡、360° 世界、动态漫画（中间一段 AI 视频镜头从漫画自己的那一帧接进来）、小游戏、2.5D 视差角色官网、表情包，
最后用代码剪成一条卡点预告片。

示例：`film.mp4` 是 47 秒预告片《一张图，能变成什么？》，`samples/full.mp4` 是 3 分 36 秒完整版（每个案例完整播放并讲解），`samples/` 里还有每个模块各自的成片。
在线示例（角色官网）：[Vela](https://flowith-ai.github.io/vibe-puppet/site/index.html?site=cases/vela/site.json) · [沈既白](https://flowith-ai.github.io/vibe-puppet/site/index.html?site=cases/shen/site.json)；代码：[GitHub](https://github.com/flowith-ai/vibe-puppet)（MIT）。两个角色（Vela 星空偶像、沈既白 深夜电台主播）都是原创的，在 Flowith 上生成。

| 时间（预告片） | 画面 |
|---|---|
| 0–1.8 秒 | 原图以青色抖动点阵「读出」，扫描线扫过变回彩色；大字「1 张图」和原图的数据 |
| 1.8–5.2 秒 | 图在 3D 里拆成 13 层（含闭眼、笑眼、张嘴），带网格线和引线标注，镜头扫过整叠零件再推进 |
| 5.2–6.9 秒 | 13 层逐层吸回成一张静止的图，她在音乐的空拍里说「可现在，你看。」 |
| 6.9 秒 | 落拍：零件换成活的角色，她的世界从纵深飞进来，闪白、色差、震屏；左边滚动实时绑骨参数 |
| 8.6–12.1 秒 | 画面缩进 5 × 5 的形态墙正中，按八分音符翻牌；再对数推进钻进虚拟主播那一格 |
| 12.1–30.9 秒 | 8 种形态各一两小节，用 gl-transitions 转场接起来，每段一个章节标题；虚拟主播一段实时画出她的声波和口型轨 |
| 30.9–32.6 秒 | 十六分音符频闪切过所有形态，压着「一张图」 |
| 32.6–34.4 秒 | 间奏：只有原图，「全部，来自这一张图。」 |
| 34.4–39.5 秒 | 最后的落拍：168 张形态卡片排成三臂对数螺旋绕着她，下面是她的世界做成的星球；最后两拍全部坠进她身上 |
| 39.5–47.3 秒 | 「晚安，下次见。」wink → 片尾卡 |

每个剪辑点都在配乐的拍子上（`tools/beats.mjs` 测出 139.95 BPM 和第一拍）。预告片本身也是代码：`showcase/`（three.js、GSAP、gl-transitions），说明见 `docs/TRAILER.md`。

## 1. 目录

```
project.json · PROJECT.md · film.mp4 · poster.jpg · LICENSES.md · README.md · SKILL.md
cut/       定稿候选（master.mjs）、拆图（cut.mjs、prompts.mjs）、对齐验收（fit.mjs）、绑骨（build-rig.mjs）、嘴唇绑定（lips.mjs）、场景（scene.mjs）
runtime/   puppet.js：网格角色、2.5D 转头、头发物理、眨眼 / wink / 笑眼、连续口型（拉伸张嘴图，或嘴唇绑定：上唇不动、下唇张开、露出口腔）、下巴
voice/     say.mjs（Seed Audio 配音 + 切句 + 口型轨）、visemes.mjs（共振峰 → 张口 / 嘴形）
film/      player（逐帧播放器）、render.mjs（无头 Chrome + ffmpeg，配乐自动避让人声）、fx.js（轮廓光、柔光、颗粒、粒子）、
           frames.mjs（任何视频 → 片段）、device.mjs（把网站 / 横屏游戏放进手机框）
holo/      闪卡（card.js），index.html 可交互
world/     pano.mjs（360° 全景 + 接缝修复）、view.js（小星球 ↔ 室内）、seam.mjs
comic/     page.mjs（漫画页）、detect.mjs（找分格和气泡）、wrap.js（气泡里按词组换行）、bake.mjs
play/      runner（小游戏）、assets.mjs（游戏美术）、vtuber（摄像头面捕）、record.mjs（录屏）
site/      2.5D 角色官网：scene25d.mjs（NB3 深度图 + 宽屏版）、ldi.mjs（背后的补画层）、index.html / site.js / gl.js / scenes.js（Three.js · GSAP · Lenis）、record.mjs（逐帧录屏）
stickers/  make.mjs（8 个动态表情）、wall.mjs（表情墙片段）
stunt/     stunt.mjs：首尾帧锁定的视频模型镜头
showcase/  预告片引擎：prep.mjs（切素材）、main.js（镜头和剪辑表）、hud.js / hud.css（字和界面）、engine.js（渲染器、转场、后期）、
           sfx.mjs / mix.mjs（卡拍音效、混音）、render.mjs（无头 Chrome → ffmpeg）
tools/     selftest（npm test）、pose-sheet、music、beats（找拍）、voice-check（whisper 逐句核对）、lipsync-score
cases/     vela（所有模块 + trailer/）、shen（电台、闪卡、官网）、_test
samples/   每个模块的成片
docs/      TRAILER.md（预告片怎么做的）
```

## 2. 换成你的角色

准备：Node 18+、Chrome、FFmpeg；`npm install`；`FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login`。
可选：`whisper-cli`（whisper.cpp）和 `ggml-small.bin` 模型，用来逐句核对配音。

1. **定稿图**（4 张候选约 200 积分）：`node cut/master.mjs cases/<名字>/puppet --n 4 --prompt "<原创角色描述，正面半身>"`，看 `candidates.jpg`，用户挑一张。
   描述要让人一眼记住：发型轮廓、一个标志性配饰、明确的配色、有细节的服装。默认是深色纯背景 + 主光 + 彩色轮廓光，光影最好。
2. **拆件**（13 个零件约 650 积分）：`node cut/cut.mjs cases/<名字>/puppet --pick <k>`（用户自己的图：`--image 图.png`）。
3. **对齐、绑骨、验收**（本地免费）：
   ```sh
   node cut/fit.mjs cases/<名字>/puppet          # qa.json 里 pass 为 true；看 qa.png
   node cut/build-rig.mjs cases/<名字>/puppet    # 会打印选了哪张张嘴图、脸上多少像素取自原图
   node tools/pose-sheet.mjs cases/<名字>         # 张嘴 30/60/100%、眨眼、wink、笑眼、左右转头
   ```
   哪个零件不好：`node cut/cut.mjs cases/<名字>/puppet --redo face_base`（约 50 积分），再 fit、rig。
   姿势表里张嘴像咧嘴笑或张得太大（男角色、安静的角色常见）：`node cut/lips.mjs cases/<名字>/puppet`（免费），
   改用嘴唇绑定：闭嘴图在唇线处一分为二，上唇不动、下唇张开，缝里露出牙、口腔和舌头（颜色取自张嘴图）。
   `--open 0.2` 是最大张口占嘴宽的比例（0.2 安静，0.3 活泼），`--off` 换回原来的方式。再出一次姿势表看。
4. **场景**（约 200 积分）：`node cut/scene.mjs cases/<名字>/scene --prompt "<场景>"`。
5. **口播片**：复制 `cases/vela/film.json`（直播间）或 `cases/shen/film.json`（电台），改 `lines`、`voice.style`。
   台词要像人在说话：短句、有转折，不喊口号。然后：
   ```sh
   node voice/say.mjs cases/<名字>/film.json          # segments 要等于 lines（约 4 积分/秒）
   node tools/voice-check.mjs cases/<名字>/film.json  # 每句 whisper 都听对
   node tools/music.mjs cases/<名字>/film.json --seconds 26 --out music/bed.wav --prompt "<轻柔纯音乐>"   # 可选
   node film/render.mjs cases/<名字>/film.json
   ```
6. **闪卡**（免费）：复制 `cases/vela/card.json`、`card-film.json`，改名字、称号、配色。`holo/index.html?card=cases/<名字>/card.json` 可交互。
7. **360° 世界**（50–100 积分）：`node world/pano.mjs cases/<名字>/world --prompt "<从正中间看这个地方>"`，打印的接缝比约等于 1 就看不出来（大于 1.6 会自动修）。片子：复制 `world-film.json`。
8. **动态漫画**（50 积分 + 配音 + 视频镜头）：
   ```sh
   node comic/page.mjs cases/<名字>/comic --panels "远景… | 特写… | … | …"
   node comic/detect.mjs cases/<名字>/comic            # 看 detect.jpg：4 格，每格 1 个气泡
   ```
   复制 `comic-film.json`（气泡里的字随配音逐字出现、镜头按格走），配音同第 5 步。视频镜头（HappyWan 约 86 积分/秒）：选一个角色停稳、没有字在打的时刻 T：
   ```sh
   node stunt/stunt.mjs cases/<名字>/comic-film.json --name meteor --at T --end T --model happywan --duration 5 \
     --prompt "…（想要的画面）… then returns to exactly the same frame as the first. No text."
   ```
   `first.png` / `last.png` 和片子那一帧的平均差 < 8 再加进 `inserts`（数字抄 stunt.json）。
9. **小游戏**（100–150 积分）：`node play/assets.mjs cases/<名字>`，然后 `play/runner.html?puppet=cases/<名字>/puppet&game=cases/<名字>/game`；
   录制：`node play/record.mjs "play/runner.html?demo=1&puppet=…&game=…" out.mp4 --seconds 12 --w 1920 --h 1080`。
10. **2.5D 官网**（约 150 积分）：`node site/scene25d.mjs cases/<名字>/scene` 让 NB3 画场景的深度图（白近黑远），再画 16:9 宽屏版和它的深度图，
    每张深度图自动对齐到原画。复制 `cases/vela/site.json`（或 `cases/shen/site.json`）改名字、文案、配色，
    同时（免费）生成每张图背后的补画层（`site/ldi.mjs`）。`site/index.html?site=cases/<名字>/site.json` 打开：场景有纵深，深度断层处撕开、露出背后补好的层，推镜不变形；鼠标是一盏灯，实时打光、带投影；开场是点云，由近及远变成画面。
    录屏：`node site/record.mjs cases/<名字>/site.json site.mp4 --w 540 --h 960 --dpr 2`（手机）或 `--w 1600 --h 900 --dpr 1.2`（桌面）。
11. **表情包**（免费）：`node stickers/make.mjs cases/<名字>`。
12. **预告片**（配乐约 400 积分 + 几句配音）：
    ```sh
    node tools/music.mjs cases/<名字>/trailer/trailer.json --seconds 52 --out music/score.wav --prompt "<纯音乐，140 BPM，开头就重击，2 秒内落拍，30 秒左右间奏，34 秒最后一次落拍，46 秒结束>"
    node tools/beats.mjs cases/<名字>/trailer/music/score.wav      # bpm 和 firstBeat 抄进 trailer.json
    node voice/say.mjs cases/<名字>/trailer/voice.json             # 开头两句（照抄 cases/vela/trailer/voice.json）
    ```
    复制 `cases/vela/trailer/trailer.json`：`music`、`voice`（别的片子的台词用 `offset` / `len` 从各自的配音里截，口型和声音就是同步的）、
    `clips`（各模块的成片）、章节标题和标签。然后 `node showcase/prep.mjs cases/<名字>`（切素材，免费）→
    `node showcase/render.mjs cases/<名字> out.mp4`。哪个镜头在哪一小节在 `showcase/main.js` 的 `EDL`，字在 `showcase/hud.js`；
    `--still 2.4,36.5` 先出几张静帧看。

## 3. 重新渲染示例

```sh
npm install && npm test                                               # 36 项离线检查
npm run trailer-prep && npm run showcase                              # 预告片（先渲染各模块的成片）
node film/render.mjs cases/vela/film.json                             # 直播间；shen/film.json 电台；vela/comic-film.json 漫画
node site/record.mjs cases/vela/site.json site.mp4 --w 540 --h 960 --dpr 2   # 官网录屏
```

## 4. 生成素材用的提示词

- 定稿图和零件：`cut/prompts.mjs`（LOOK、MASTER、PARTS），每个角色的描述在 `cases/<名字>/puppet/cut-log.json`。
- 场景：`cut/prompts.mjs`（SCENE、SCENE_LAYERS），`cases/<名字>/scene/scene.json`；官网的深度图和宽屏版：`site/scene25d.mjs`。
- 360° 全景：`cases/vela/world/world.json`；漫画页：`cases/vela/comic/gen.json`；游戏美术：`cases/vela/game/game.json`。
- 配音：各 film.json 的 `voice.style`；漫画和预告片用 `voices` 引用了直播间那条配音，锁住音色。
- 流星镜头：`cases/vela/stunt/meteor/stunt.json`。
- 配乐：每段音乐旁边的 `.json`（`cases/vela/music/bed.json`、`cases/vela/trailer/music/b.json`，`cases/shen/music/song.json`）里有提示词；`tools/music.mjs` 生成时会自动写。

## 5. 交片前检查

- `qa.json` pass；姿势表里嘴在嘴唇上、张口自然、眼睛能闭上、转头时头发上方不露皮肤。
- 配音段数 = 台词句数；`voice-check` 每句都过；字幕和气泡与台词一字不差。
- 口型：`node tools/lipsync-score.mjs`（定机位渲染）相关系数 > 0.8，静音时不张嘴（Vela 0.92；沈既白用嘴唇绑定 0.83）。
- 全景 / 游戏星空接缝比约等于 1；视频镜头首尾帧平均差 < 8。
- `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` 约 −14 LUFS、真峰值 ≤ −1 dBTP；`ffmpeg -v error -i out.mp4 -f null -` 什么都不打印。
- 看一遍缩略图墙（`ffmpeg -i out.mp4 -vf "fps=2,scale=135:-1,tile=12x8" -frames:v 1 sheet.png`），带声音完整看一遍。
- 只用原创角色；不用真人照片、名人、别家 IP 和商标；画面上的字全部由代码写，不让模型画字。
