# 一张图，一个 IP · 模板工程（vibe-puppet）

一张原创角色图 → Nano Banana 3 出定稿、拆成 13 个零件 → 代码绑成会说话、会眨眼、会转头的角色 → 同一个角色做成：
口播片（虚拟主播）、镭射闪卡、360° 世界、动态漫画（中间一段 AI 视频镜头从漫画自己的那一帧接进来）、小游戏、角色官网、表情包，最后剪成一条卡点展示片。

示例：`film.mp4` 是 48 秒展示片《一张图，能变成什么？》，`samples/` 里是每个模块各自的成片。两个角色（Vela 星空偶像、沈既白 深夜电台主播）都是原创的，在 Flowith 上生成。

| 时间（展示片） | 画面 |
|---|---|
| 0–6 秒 | 一张静止的图（带相框）「一张图」→ 眨眼、活过来「能变成什么？」→ 天文台淡入；6 秒音乐落拍 |
| 6–12 秒 | 01 虚拟主播：直播间，「啊，你来啦。」「我还以为今晚只有月亮陪我。」 |
| 12–16 秒 | 02 换一张图，换一个人：沈既白的深夜电台 |
| 16–20 秒 | 03 收藏闪卡：卡飞进来，镭射随倾斜流动，卡里的她笑、wink |
| 20–24 秒 | 04 360° 世界：小星球 → 走进天文台 → 她出现 |
| 24–30 秒 | 05 会动的漫画：「……流星？」→ HappyWan 流星镜头 |
| 30–34 秒 | 06 小游戏：骑彗星云飞过云海 |
| 34–38 秒 | 07 角色官网（手机里）：她看鼠标、被点后眨眼，往下滑 |
| 38–40 秒 | 08 表情包：8 个动态表情依次弹出 |
| 40–47.6 秒 | 回到她：「晚安，下次见。」wink → 片尾卡「一张图，一个 IP。」 |

每个剪辑点都在配乐的小节线上（`tools/beats.mjs` 测出 120 BPM 和每个强拍）。

## 1. 目录

```
project.json · PROJECT.md · film.mp4 · poster.jpg · LICENSES.md · README.md · SKILL.md
cut/       定稿候选（master.mjs）、拆图（cut.mjs、prompts.mjs）、对齐验收（fit.mjs）、绑骨（build-rig.mjs）、场景（scene.mjs）
runtime/   puppet.js：网格角色、2.5D 转头、头发物理、眨眼 / wink / 笑眼、连续口型、下巴
voice/     say.mjs（Seed Audio 配音 + 切句 + 口型轨）、visemes.mjs（共振峰 → 张口 / 嘴形）
film/      player（逐帧播放器）、render.mjs（无头 Chrome + ffmpeg，配乐自动避让人声）、fx.js（轮廓光、柔光、颗粒、粒子）、
           frames.mjs（任何视频 → 片段）、device.mjs（把网站 / 横屏游戏放进手机框）
holo/      闪卡（card.js），index.html 可交互
world/     pano.mjs（360° 全景 + 接缝修复）、view.js（小星球 ↔ 室内）、seam.mjs
comic/     page.mjs（漫画页）、detect.mjs（找分格和气泡）、wrap.js（气泡里按词组换行）、bake.mjs
play/      runner（小游戏）、assets.mjs（游戏美术）、vtuber（摄像头面捕）、record.mjs（录屏）
site/      角色官网
stickers/  make.mjs（8 个动态表情）、wall.mjs（表情墙片段）
stunt/     stunt.mjs：首尾帧锁定的视频模型镜头
tools/     selftest（npm test）、pose-sheet、music、beats（找拍）、voice-check（whisper 逐句核对）、lipsync-score
cases/     vela（所有模块 + showcase.json）、shen（电台）、_test
samples/   每个模块的成片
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
10. **官网、表情包**（免费）：复制 `site.json` → `site/index.html?site=cases/<名字>/site.json`；`node stickers/make.mjs cases/<名字>`。
11. **展示片**：`node tools/music.mjs … --seconds 50`（约 200 积分）→ `node tools/beats.mjs music/showcase.wav` 拿到每个强拍 →
    `film/frames.mjs` 切每个模块的片段（网站和横屏游戏先过 `film/device.mjs`），`stickers/wall.mjs` 做表情墙 → 复制 `showcase.json`，
    把每段的 `t0` / `t1` 放到强拍上，别的片子的人声用 `sfx` 的 `offset` / `len` 截进来 → `node film/render.mjs`。

## 3. 重新渲染示例

```sh
npm install && npm test                                               # 25 项离线检查
node film/render.mjs cases/vela/showcase.json film.mp4                # 展示片（片段的帧会从 clip.mp4 自动解出来）
node film/render.mjs cases/vela/film.json                             # 直播间；shen/film.json 电台；vela/comic-film.json 漫画
```

## 4. 生成素材用的提示词

- 定稿图和零件：`cut/prompts.mjs`（LOOK、MASTER、PARTS），每个角色的描述在 `cases/<名字>/puppet/cut-log.json`。
- 场景：`cut/prompts.mjs`（SCENE、SCENE_LAYERS），`cases/<名字>/scene/scene.json`。
- 360° 全景：`cases/vela/world/world.json`；漫画页：`cases/vela/comic/gen.json`；游戏美术：`cases/vela/game/game.json`。
- 配音：各 film.json 的 `voice.style`；漫画和展示片用 `voices` 引用了直播间那条配音，锁住音色。
- 流星镜头：`cases/vela/stunt/meteor/stunt.json`。
- 配乐：每段音乐旁边的 `.json`（`cases/vela/music/bed.json`、`showcase.json`，`cases/shen/music/song.json`）里有提示词；`tools/music.mjs` 生成时会自动写。

## 5. 交片前检查

- `qa.json` pass；姿势表里嘴在嘴唇上、张口自然、眼睛能闭上、转头时头发上方不露皮肤。
- 配音段数 = 台词句数；`voice-check` 每句都过；字幕和气泡与台词一字不差。
- 口型：`node tools/lipsync-score.mjs`（定机位渲染）相关系数 > 0.8，静音时不张嘴。
- 全景 / 游戏星空接缝比约等于 1；视频镜头首尾帧平均差 < 8。
- `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` 约 −14 LUFS、真峰值 ≤ −1 dBTP；`ffmpeg -v error -i out.mp4 -f null -` 什么都不打印。
- 看一遍缩略图墙（`ffmpeg -i out.mp4 -vf "fps=1/2,scale=150:-1,tile=12x2" -frames:v 1 sheet.png`），带声音完整看一遍。
- 只用原创角色；不用真人照片、名人、别家 IP 和商标；画面上的字全部由代码写，不让模型画字。
