# vibe-puppet · 一张图，一个 IP

**一张角色图进去，一整个角色出来。** Nano Banana 3 画角色、拆零件，代码来牵线。
同一张图，变成：口型真跟着声音走的虚拟主播、会随倾斜闪光的收藏卡、360° 的她的世界、带 AI 视频特效的动态漫画、
她自己当主角的小游戏、会看你会眨眼的角色官网、8 个动态表情包 —— 都是同一个角色，每一帧都由代码精确渲染。

[English →](README.md) · [影片格式](docs/FILM.md) · [Agent 技能](SKILL.md) · 在 [Flowith](https://flowith.io) 上做同款

<p align="center"><a href="docs/media/showcase.mp4"><img src="docs/media/hook.gif" width="280" alt="一张静止的图，眨眼，活过来，天文台淡入"></a>
<a href="docs/media/card.mp4"><img src="docs/media/card.gif" width="280" alt="镭射收藏卡，卡里的她是活的"></a></p>
<p align="center"><b>▶ <a href="docs/media/showcase.mp4">看 48 秒展示片</a></b>《一张图，能变成什么？》—— 每个剪辑点都落在配乐的小节线上。</p>

| 虚拟主播 | 换一个角色 | 收藏闪卡 | 360° 世界 |
|:-:|:-:|:-:|:-:|
| <a href="docs/media/vtuber.mp4"><img src="docs/media/vtuber.jpg" width="190"></a> | <a href="docs/media/radio.mp4"><img src="docs/media/radio.jpg" width="190"></a> | <a href="docs/media/card.mp4"><img src="docs/media/card.jpg" width="190"></a> | <a href="docs/media/world.mp4"><img src="docs/media/world.jpg" width="190"></a> |
| **动态漫画** | **小游戏** | **角色官网** | **表情包** |
| <a href="docs/media/comic.mp4"><img src="docs/media/comic.jpg" width="190"></a> | <a href="docs/media/game.mp4"><img src="docs/media/game.jpg" width="190"></a> | <a href="docs/media/site.mp4"><img src="docs/media/site.jpg" width="190"></a> | <img src="docs/media/stickers.jpg" width="190"> |

两个原创角色：**Vela**（星空偶像，上面所有模块）和 **沈既白**（深夜电台主播：同一套流程，换一张图）。

## 一张图能变成什么

| 模块 | 是什么 | 用到 | 积分 |
|---|---|---|---|
| **角色** | 先出几张候选定稿图挑一张，拆成 13 个零件（被挡住的地方补画），对齐、绑骨 | `cut/master.mjs`、`cut/cut.mjs`、`cut/fit.mjs`、`cut/build-rig.mjs` | ≈ 900 |
| **场景** | 一张画，拆成远 / 中 / 近三层做视差 | `cut/scene.mjs` | ≈ 200 |
| **口播片** | 竖屏口播：按声音连续变化的口型、头发物理、轮廓光、柔光、弹幕 | `voice/say.mjs`、`film/render.mjs` | 配音 ≈ 4/秒 |
| **实时虚拟主播** | 摄像头面捕驱动同一个角色（透明背景，可进 OBS） | `play/vtuber.html` | 免费 |
| **收藏闪卡** | 卡里是活的角色；镭射、闪粉、高光跟着倾斜（鼠标 / 陀螺仪）流动 | `holo/index.html`、`holo/card.js` | 免费 |
| **360° 世界** | 一句话生成等距全景图，测量并修好左右接缝；小星球 → 走进去的镜头 | `world/pano.mjs`、`world/view.js` | ≈ 50–100 |
| **动态漫画** | 一页漫画：自动找分格和对话框，台词随配音逐字打进气泡，镜头按格阅读，AI 视频镜头从漫画自己的那一帧接进来、再接回去 | `comic/detect.mjs`、`comic/wrap.js`、`stunt/stunt.mjs` | 漫画 50 · 视频 ≈ 86/秒 |
| **小游戏** | 星光跑酷：她骑着彗星云飞过无缝循环的星空云海；精灵图也是 NB3 画的；确定性、可录制 | `play/assets.mjs`、`play/runner.html` | ≈ 100–150 |
| **角色官网** | 她的主页：会看你的鼠标，点她会眨眼；资料、闪卡、她的世界、漫画、表情包 | `site/index.html` | 免费 |
| **表情包** | 8 个 2 秒循环表情，带字，透明 GIF 和动态 WebP，外加一张总览图 | `stickers/make.mjs` | 免费 |
| **展示片** | 上面全部，按生成的配乐卡点剪辑，人声出来时音乐自动避让 | `tools/music.mjs`、`tools/beats.mjs`、`film/device.mjs` | 配乐 ≈ 4/秒 |

Vela 上面这一整套：约 2,300 Flowith 积分，大头是角色、场景和那一个 5 秒的视频镜头。

## 原理

```
 一张图 ─► 定稿 ─► 拆件 ─► 对齐 ─► 绑骨 ─┬─► 影片 JSON ─► 无头 Chrome 逐帧渲染 ─► MP4，−14 LUFS
 (NB3)    候选    13 个   + 验收   网格   │     ▲ 配音：Seed Audio，按句切分，连续口型轨
                  补画被挡部分     物理   │     ▲ 特技：视频模型，首帧 = 尾帧 = 片子自己的那一帧
                                         ├─► 闪卡 · 世界 · 漫画 · 游戏 · 官网 · 表情包（同一个角色、同一个播放器）
                                         └─► 实时虚拟主播（摄像头）
```

- **角色**（`runtime/puppet.js`）：每个零件是一个 PixiJS 网格，每帧在 CPU 上变形：2.5D 转头、歪头、呼吸、弹簧物理的头发、眨眼、单眼 wink、笑眼、眼神、眉毛、下巴。只取决于时间和固定步长的物理状态，任何一帧渲染多少次都一样。
- **口型**（`voice/visemes.mjs`）：不是在几张嘴型图之间切换，而是一张张嘴图连续拉伸。张口 = 响度 × 第一共振峰（下巴高度）× 音节节拍；嘴宽跟第二共振峰（「衣」扁、「乌」圆）；快张慢合，比声音提前 35 毫秒（真人说话就是这样）。共振峰按说话人自己的音域归一化，高音的女声不会「一直在笑」。
- **影片**（`film/player.js`、`film/render.mjs`）：角色、带景深模糊的视差场景、轮廓光、柔光、颗粒、粒子、字幕、HTML 叠层、闪卡、360° 世界、漫画页、片段和插入镜头，按秒或按台词计时。ffmpeg 混人声、音效和自动避让的配乐，两遍响度归一到 −14 LUFS。
- **特技**（`stunt/stunt.mjs`）：片子先渲染出自己的那一帧，交给视频模型当首帧和尾帧，生成的镜头作为「插入」接回去：播放时片子的时钟停住，结束后从同一个姿势继续。

## 快速开始

```sh
git clone https://github.com/flowith-ai/vibe-puppet && cd vibe-puppet
npm install                         # 需要本机有 Chrome 和 ffmpeg
npm test                            # 25 项离线检查
npm run serve                       # 打开 http://127.0.0.1:5177/site/index.html（或 holo/、play/vtuber.html、play/runner.html?game=cases/vela/game）
node film/render.mjs cases/vela/film.json            # → cases/vela/out/film.mp4
npm run showcase                                     # 48 秒展示片
```

做你自己的角色（需要 Flowith 账号，CLI 用浏览器链接登录）：

```sh
FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login      # 登录信息存在 .cw/（不进 git）
node cut/master.mjs cases/me/puppet --n 4 --prompt "一个原创角色：……"         # 4 张候选，≈ 200
node cut/cut.mjs cases/me/puppet --pick 2                     # 用第 2 张拆件，≈ 650
node cut/fit.mjs cases/me/puppet && node cut/build-rig.mjs cases/me/puppet && node tools/pose-sheet.mjs cases/me
node cut/scene.mjs cases/me/scene --prompt "她在哪里：……"                      # ≈ 200
cp cases/vela/film.json cases/me/film.json      # 写台词和声线
node voice/say.mjs cases/me/film.json && node tools/voice-check.mjs cases/me/film.json && node film/render.mjs cases/me/film.json
node stickers/make.mjs cases/me                 # 免费
node world/pano.mjs cases/me/world --prompt "从正中间看这个地方：……"           # ≈ 50–100
node play/assets.mjs cases/me                   # 游戏美术，≈ 100–150
```

## 怎么知道它真的好

每一步都有测量，检查跑在真实产出上。

| 检查 | 方法 | 结果 |
|---|---|---|
| 零件拼回去等于原图 | `cut/fit.mjs` → `qa.json`、`qa.png` | 平均误差 Vela 8.3 · 沈既白 5.8（合格线 14） |
| 口型跟着声音 | `tools/lipsync-score.mjs` 跑 `cases/vela/lipsync-test.json`：每帧张嘴面积 vs 响度 | 相关系数 **0.92**（切换嘴型图的老办法：0.15）；大跳变 0.24 次/秒；静音时从不张嘴 |
| 每句台词都说对了 | `tools/voice-check.mjs`：whisper.cpp 逐句转写，和台词对比 | 全部通过；展示片成片（人声在音乐下）也逐段转写正确 |
| 特技接缝看不出来 | 视频镜头的首/尾帧 vs 片子那一帧（平均 \|Δ\|） | 流星 2.0 / 2.2 |
| 全景图能无缝循环 | `world/seam.mjs`：接缝处的色差 ÷ 图里相邻两列的正常色差 | 天文台全景 1.01 · 游戏星空 3.71 → 修复后 0.97 |
| 卡点 | `tools/beats.mjs`：起音包络自相关 + 动态规划找拍 | 配乐 120.0 BPM，每个剪辑点都在小节线上 |
| 帧可复现 | `npm test` 同一帧渲染两次 | Σ\|Δ\| = 0 |
| 响度 | 两遍 loudnorm，`ffmpeg -af ebur128=peak=true` | −14.0 LUFS，真峰值 −1.4 dBFS |

## Flowith 模板

这个仓库出两个社区模板：**一张图，一个 IP**（全套）和 **一张图，虚拟主播**（只做口播片）。`node tools/pack-community.mjs suite|vtuber` 打包。

## 用到的开源项目

[PixiJS](https://pixijs.com)（MIT，已内置）· [pixi-filters](https://github.com/pixijs/filters)（MIT，已内置）· [Puppeteer](https://pptr.dev)（Apache-2.0）· [sharp](https://sharp.pixelplumbing.com)（Apache-2.0）· [MediaPipe](https://ai.google.dev/edge/mediapipe)（Apache-2.0）· [FFmpeg](https://ffmpeg.org) · [whisper.cpp](https://github.com/ggerganov/whisper.cpp)（MIT，用于检查）· 以及 [Flowith](https://flowith.io) 上的 Nano Banana 3（图）、Seed Audio（配音、配乐）、HappyWan（视频镜头）。

代码：MIT。示例角色、美术、配音、音乐：见 [ASSETS.md](ASSETS.md)。
