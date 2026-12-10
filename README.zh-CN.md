# vibe-puppet · 一张图，出道

**一张图进去，出来一个会眨眼、会说话、会转头、能接 AI 视频特效、能当虚拟主播、还能玩游戏的角色。**
Nano Banana 3 负责把图拆成零件，代码负责牵线，视频模型负责特技——而且特技的首帧和尾帧就是代码画出来的那一帧，切回来看不出接缝。

[English →](README.md) · [影片格式](docs/FILM.md) · [Agent 技能](SKILL.md) · 在 [Flowith](https://flowith.io) 做同款

<p align="center"><a href="docs/media/showcase.mp4"><img src="docs/media/hero.gif" width="300"></a>
<a href="docs/media/showcase.mp4"><img src="docs/media/idol.gif" width="300"></a></p>
<p align="center"><b>▶ <a href="docs/media/showcase.mp4">看 52 秒展示片《五分钟前，我还只是一张图》</a></b><br>角色的每一帧都是代码画的；中间的变装是 HappyWan 生成的，从代码帧开始、回到代码帧结束。</p>

| Kiko · 虚拟主播 | Dango · 奶茶店吉祥物 | 青鸾 · 国风水墨 | Rin · 80 年代 City Pop |
|:-:|:-:|:-:|:-:|
| <img src="docs/media/kiko.jpg" width="200"> | <img src="docs/media/dango.jpg" width="200"> | <img src="docs/media/qingluan.jpg" width="200"> | <img src="docs/media/rin.jpg" width="200"> |
| [成片](docs/media/kiko.mp4) · 24 秒 · 普通话 + 特技 | [成片](docs/media/dango.mp4) · 14 秒 · 品牌 IP | [成片](docs/media/qingluan.mp4) · 10 秒 · 长发物理 | [成片](docs/media/rin.mp4) · 11 秒 · 日语口型 |

每个角色都只是 **一张 Nano Banana 3 的图**：拆 16 个零件 + 4 层场景约 1,000 积分（约 1 美元），配音每秒约 4 积分。

## 它做了什么

| 步骤 | 文件 | 做法 |
|---|---|---|
| **拆** | `cut/cut.mjs` | NB3 先画定稿图，再逐个「编辑」出 16 个透明、整幅对齐的零件：后发、身体、素脸、眼白、虹膜、睫毛、闭眼、眉毛、6 个口型（X A I U E O）、前发——**被挡住的地方也画出来**（刘海下的额头、眼皮下的眼睛）。场景同理，拆成远 / 中 / 近三层。 |
| **对齐 + 验收** | `cut/fit.mjs` | 模型会漂几个像素：用边缘倒角匹配把每个零件对回定稿图；新画的嘴周围多出来的皮肤自动裁掉；角落里的杂点清掉。然后**把零件重新叠回去、和原图逐像素比**（Kiko 平均误差 2.4/255），有问题的零件写进 `qa.json`。 |
| **绑骨** | `cut/build-rig.mjs` · `runtime/puppet.js` | 每个零件是一张 PixiJS 网格，每帧在 CPU 上移动顶点：2.5D 转头（零件按深度错开）、歪头、呼吸、身体摆动、带重力和风的弹簧头发、眨眼、眼神跳动、虹膜被眼白裁切、眉毛、口型。画面只由时间和定步长物理决定 → **同一帧永远画得一模一样**。 |
| **配音 + 口型** | `voice/say.mjs` · `voice/visemes.mjs` | 整段台词一次 Seed Audio 生成（同一个声音、语气连贯；可以引用上一条配音锁住音色），在停顿处切回每一句；**口型直接从音频算**：每 10 毫秒 LPC 求前两个共振峰 → 元音 → 嘴型。普通话、日语都行。 |
| **成片** | `film/*.json` → `film/render.mjs` | 一部片就是一个 JSON：角色、视差场景、镜头、字幕、HTML 浮层、拆层透视、叠加镜头和插入镜头，**时间可以对着台词写**（`"cue": 3` 就是第 3 句开始时），换一条配音不用重新卡点。无头 Chrome 逐帧走，ffmpeg 编码、混音，两遍 loudnorm 到 −14 LUFS。 |
| **特技** | `stunt/stunt.mjs` | 渲出片子自己的那一帧，作为**首帧和尾帧**交给视频模型（HappyWan），再把镜头作为「插入」接回去：插入期间片子的时钟停住，播完从同一个姿势继续。Kiko 实测：两处接缝的相邻帧差 2.45 和 1.93，落在普通动作帧差 1.4–3.1 之内。 |
| **玩** | `play/vtuber.html` · `play/runner.html` | 摄像头面捕驱动同一套骨骼（MediaPipe FaceLandmarker + one-euro 平滑，透明背景直接进 OBS）；跑酷小游戏也用同一套骨骼，起跳落地头发会甩。 |

## 快速开始

```sh
git clone https://github.com/flowith-ai/vibe-puppet && cd vibe-puppet
npm install                         # pixi.js、puppeteer-core、sharp、mediapipe（机器上要有 Chrome 和 ffmpeg）
npm test                            # 18 项离线检查：时间换算、对齐、口型、逐帧可复现
npm run serve                       # 打开 http://127.0.0.1:5177/play/vtuber.html?puppet=cases/kiko/puppet
node film/render.mjs cases/kiko/film.json            # → cases/kiko/out/film.mp4
node tools/pose-sheet.mjs cases/rin                  # 一张图看完骨骼好不好
```

做你自己的角色（要 Flowith 账号，命令行会给一个浏览器登录链接）：

```sh
FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login
node cut/cut.mjs cases/me/puppet --size 2K --prompt "一个原创角色：……"           # 约 850 积分
node cut/fit.mjs cases/me/puppet && node cut/build-rig.mjs cases/me/puppet    # 本地，免费
node cut/scene.mjs cases/me/scene --prompt "角色待的地方：……"                  # 约 200 积分
cp cases/rin/film.json cases/me/film.json   # 改台词、声线、镜头
node voice/say.mjs cases/me/film.json && node film/render.mjs cases/me/film.json   # 配音约 4 积分/秒
node stunt/stunt.mjs cases/me/film.json --name wow --at 6.2 --end 6.2 --prompt "……"   # 约 86 积分/秒
```

已经有图了？`cut/cut.mjs --image 我的图.png` 直接从这张图开始拆。

## 怎么知道它是对的

| 检查 | 方法 | Kiko 的结果 |
|---|---|---|
| 零件叠回去等于原图 | `cut/fit.mjs` → `qa.json`、`qa.png`（原图 · 重叠 · 差异） | 平均误差 2.38，坏像素 0.8% |
| 每个姿势都对 | `tools/pose-sheet.mjs`（静止、6 个口型、眨眼、左右转头、点头、拆层） | 见 `docs/media/pose-*.jpg` |
| 口型跟着声音 | `npm test` 源-滤波合成元音；`say.mjs` 检查切出的段数 = 台词句数 | AIOEU → AIOEU；11/11 句 |
| 逐帧可复现 | `npm test` 同一帧渲两次 | 差异总和 0 |
| 特技接缝看不出 | 首尾帧 vs 代码帧；接缝处相邻帧差 | 4.7 / 4.6 → 接缝 2.45 / 1.93 |
| 响度 | 两遍 loudnorm；`ffmpeg -af ebur128` | −14 LUFS，真峰值 ≤ −1.5 |

## 用到的开源库

[PixiJS](https://pixijs.com)（MIT，已放在 `vendor/`）· [Puppeteer](https://pptr.dev)（Apache-2.0）· [sharp](https://sharp.pixelplumbing.com)（Apache-2.0）· [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe)（Apache-2.0）· [FFmpeg](https://ffmpeg.org)（命令行调用）· Chrome for Testing；在 [Flowith](https://flowith.io) 上用的模型：Nano Banana 3（图）、Seed Audio 1.5（配音、配乐）、HappyWan（特技）。

## 许可

代码：MIT。四个示例角色及其场景、配音、配乐都是为这个项目在 Flowith 上原创生成的，见 [ASSETS.md](ASSETS.md)。
