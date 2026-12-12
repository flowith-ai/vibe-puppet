# vibe-puppet · 一张图，一个 IP

**一张角色图进去，一整个角色出来。** Nano Banana 3 画角色、拆零件，代码来牵线。
同一张图，变成：口型真跟着声音走的虚拟主播、会随倾斜闪光的收藏卡、360° 的她的世界、带 AI 视频特效的动态漫画、
她自己当主角的小游戏、2.5D 视差角色官网、8 个动态表情包，再加一条本身就是代码的预告片 —— 都是同一个角色，每一帧都由代码精确渲染。

[English →](README.md) · [影片格式](docs/FILM.md) · [预告片引擎](docs/TRAILER.md) · [Agent 技能](SKILL.md) · 在 Flowith 社区做同款：[一张图，一个 IP](https://flowith.io/community/one-picture-one-ip-the-nano-banana-3-character-s) · [一张图，虚拟主播](https://flowith.io/community/one-picture-vtuber-a-talking-character-film)

<p align="center"><a href="docs/media/showcase.mp4"><img src="docs/media/hook.gif" width="280" alt="图被扫描读出，在 3D 里拆成 13 层，再活过来"></a>
<a href="docs/media/card.mp4"><img src="docs/media/card.gif" width="280" alt="镭射收藏卡，卡里的她是活的"></a></p>
<p align="center"><b>▶ <a href="docs/media/showcase.mp4">看 47 秒预告片</a></b>《一张图，能变成什么？》—— 图被扫描读出、在 3D 里拆成 13 层、活过来，变成一整面墙的形态、一整个银河，每一刀都卡在 140 BPM 配乐的拍上。预告片本身也是代码：<a href="docs/TRAILER.md">showcase/</a>。</p>
<p align="center"><b>◎ 在线示例 · 角色官网：<a href="https://flowith-ai.github.io/vibe-puppet/site/index.html?site=cases/vela/site.json">Vela 星空偶像</a> · <a href="https://flowith-ai.github.io/vibe-puppet/site/index.html?site=cases/shen/site.json">沈既白 深夜电台</a></b>（手机、电脑都能打开，往下滑）</p>
<p align="center"><b>▶ <a href="docs/media/full.mp4">看完整版（4 分 13 秒）</a></b>：每个案例完整播放一遍（含烛照），旁边写清楚它是什么、能做什么、用哪些工具、花多少积分。</p>

| 虚拟主播 | 换一个角色 | 收藏闪卡 | 360° 世界 |
|:-:|:-:|:-:|:-:|
| <a href="docs/media/vtuber.mp4"><img src="docs/media/vtuber.jpg" width="190"></a> | <a href="docs/media/radio.mp4"><img src="docs/media/radio.jpg" width="190"></a> | <a href="docs/media/card.mp4"><img src="docs/media/card.jpg" width="190"></a> | <a href="docs/media/world.mp4"><img src="docs/media/world.jpg" width="190"></a> |
| **动态漫画** | **小游戏** | **角色官网** | **表情包** |
| <a href="docs/media/comic.mp4"><img src="docs/media/comic.jpg" width="190"></a> | <a href="docs/media/game.mp4"><img src="docs/media/game.jpg" width="190"></a> | <a href="docs/media/site.mp4"><img src="docs/media/site.jpg" width="190"></a> | <img src="docs/media/stickers.jpg" width="190"> |

三个原创角色：**Vela**（星空偶像，上面所有模块）、**沈既白**（深夜电台主播：同一套流程，换一张图）和 **烛照 Candela**（头戴烛环的飞蛾神祇，有第二形态，见下）。

## v4 新增 · 烛照 Candela：绑好的角色，就是那张图

<p align="center"><a href="docs/media/candela.mp4"><img src="docs/media/candela.gif" width="560" alt="光环上的蜡烛一支支点燃，金光一闪，第二形态 Seraph Blaze 现身，翅膀上的八只眼睛依次睁开"></a></p>
<p align="center"><b>▶ <a href="docs/media/candela.mp4">看 41 秒短片</a></b>（1920 × 1080，每一帧都由代码渲染）：拆层、锁定带来的四个能力、误差图从 191 归零、变身、两个形态同屏。</p>
<p align="center"><b>▶ <a href="docs/media/candela-full.mp4">看她的完整演示（2 分 22 秒）</a></b>：像素锁定、会动的小细节、深夜直播、变身、闪卡、她自己的表情包、预告片 · <b>▶ <a href="docs/media/candela-vertical.mp4">竖版演示（57 秒，9:16）</a></b>：她用中文和英文直播，然后变身 Seraph Blaze。</p>

细节多的图（眼妆、层叠的翅膀、光环、长发）以前一动就散：模型重画的每个零件都和原图差一点。v4 把绑骨锁定到原图上，并且量出来：

- **像素锁定**（`build-rig.mjs --lock`、`cut/lock.mjs`）：眼睛、眉毛、嘴唇直接从原图切；静止时露出来的每个像素都取原图；每个零件平时被挡住的部分（头发下的脸、裙子后的翅膀）补全，动起来才露出。静止时，绑好的角色就是那张图。
- **审计是门槛**（`npm run audit -- cases/<n>`）：静止时和原图相比误差超过 10/255 的 64px 方格 —— Candela 用模型画的零件：**191 / 2752**；锁定后：**0**，两个形态都是。另有接缝检查（像影片那样把绑骨错开半个像素渲染，和同样采样的原图比，零件之间不能透出底色）、20 个姿势的全尺寸总表、眨眼 / 视线 / 转头序列、归属图，拍片前逐张看。
- **形态**（影片里的 `forms`）：第二形态是用它自己那张图切出来的独立绑骨，不用叠化。光环上的蜡烛逐支点燃，金光到达峰值，就在那一帧换绑骨（头部对齐，绝不会两个半透明叠在一起），镜头拉远，翅膀上的八只眼依次睁开，第三只眼最后睁开。用杏仁形光轮遮罩（`oval`）把 2:3 的绑骨放进 16:9 画面。
- **复杂角色**（`layers.json`）：同一根部的多对翅膀按角度自动分对（`wingPairs`），翅膀在身体后面保持不动、只在外侧扇动（`wingPin`），部件的火焰闪烁（`glow`），不浮动的冠冕，主视觉姿势的限位（`limits`），翅膀上能睁开的眼睛（`cut/wing-eyes.mjs`），自带闭合额头的第三只眼，`cut.mjs --face-crop` 让脸部零件更清晰也更便宜。她说话时张开的是自己的红唇（嘴唇绑骨 `cut/lips.mjs --teeth-shade`，不再换成一张画好的张嘴图），两只耳坠挂在耳钩上随动作摆动（`cut/pendant.mjs`：从头发上抠出来，底下的头发补全，运行时是阻尼摆）。原画里的其他小东西也用同一套切法自己动起来：烛冠上的烛火从烛芯处跳动（`--motion flame`），停在冠上的小飞蛾一阵一阵扇翅（`--motion flutter`），腰间链子上的灭烛器跟着身体摆；`cut/unbg.mjs` 把锁定后光环里自带的原画灰底去掉，放在任何背景上都不会出现灰框和灰点。转头时脖子在下颌和领口之间跟着头转（`puppet.json` 里的 `neckFollow`）；`cut/underlay.mjs` 处理转头时脸旁边露出来的东西：前发放掉锁定时被画上去的下颌线和领口碎片（它们原来会留下第二条线），前发后面的后发换成原画里的发丝（脖子边不再露出一条白边）。

| 原图 · 模型画的零件 · 锁定后 | 日常形态 20 个姿势 | Seraph Blaze 20 个姿势 |
|:-:|:-:|:-:|
| <a href="docs/media/candela-lock.jpg"><img src="docs/media/candela-lock.jpg" width="300"></a> | <a href="docs/media/candela-poses.jpg"><img src="docs/media/candela-poses.jpg" width="260"></a> | <a href="docs/media/candela-seraph-poses.jpg"><img src="docs/media/candela-seraph-poses.jpg" width="260"></a> |

日常形态全范围可动（转头 ±0.35 以内，再大这么密的一张图会错层；点头、眨眼、wink、笑眼、视线、说话、头发、翅膀、光环）。Seraph Blaze 是**主视觉姿势**：这么密的一张图（四对翅膀、穿过头发的火焰、一圈烛冠）只在它被画出来的那个姿势附近才完整，所以这套绑骨会说话、扇翅、火焰闪烁、十一只眼睁开，但不转头、不摆身、不眨眼（见它的 `layers.json` 里的 `limits`；补一张这个形态的闭眼图就能眨眼）。Candela 两个形态、变身和这条短片：她的画布上共约 4,700 Flowith 积分 —— 约 1,360 用在探索造型，2,980 是两套绑骨（含重做），350 是声音（其中 175 是一条弃用的配乐）。完整演示和竖版演示又用了约 200：音效 63，直播中文配音 73，四句英文 61。

## 一张图能变成什么

| 模块 | 是什么 | 用到 | 积分 |
|---|---|---|---|
| **角色** | 先出几张候选定稿图挑一张，拆成 13 个零件（被挡住的地方补画），对齐、绑骨；沉稳、低音的角色用「嘴唇绑骨」：张开角色自己的闭嘴，而不是拉伸一张大笑的嘴 | `cut/master.mjs`、`cut/cut.mjs`、`cut/fit.mjs`、`cut/build-rig.mjs`、`cut/lips.mjs` | ≈ 900 |
| **场景** | 一张画，拆成远 / 中 / 近三层做视差 | `cut/scene.mjs` | ≈ 200 |
| **口播片** | 竖屏口播：按声音连续变化的口型、头发物理、轮廓光、柔光、弹幕 | `voice/say.mjs`、`film/render.mjs` | 配音 ≈ 4/秒 |
| **实时虚拟主播** | 摄像头面捕驱动同一个角色（透明背景，可进 OBS） | `play/vtuber.html` | 免费 |
| **收藏闪卡** | 卡里是活的角色；镭射、闪粉、高光跟着倾斜（鼠标 / 陀螺仪）流动 | `holo/index.html`、`holo/card.js` | 免费 |
| **360° 世界** | 一句话生成等距全景图，测量并修好左右接缝；小星球 → 走进去的镜头 | `world/pano.mjs`、`world/view.js` | ≈ 50–100 |
| **动态漫画** | 一页漫画：自动找分格和对话框，台词随配音逐字打进气泡，镜头按格阅读，AI 视频镜头从漫画自己的那一帧接进来、再接回去 | `comic/detect.mjs`、`comic/wrap.js`、`stunt/stunt.mjs` | 漫画 50 · 视频 ≈ 86/秒 |
| **小游戏** | 星光跑酷：她骑着彗星云飞过无缝循环的星空云海；精灵图也是 NB3 画的；确定性、可录制 | `play/assets.mjs`、`play/runner.html` | ≈ 100–150 |
| **角色官网** | 2.5D 官网：NB3 深度图把场景变成有纵深的空间，深度断层处撕开、露出背后补画好的层，推镜不拉伸变形；鼠标是一盏灯，实时给场景打光、带投影（她也投影）；开场先是带实时测距的点云，再由近及远变成画面；滚动时镜头推向她；零件在 3D 里炸开、点云肖像、闪卡、360° 世界、纵深漫画、表情包墙，段落之间用 gl-transitions 切换（Three.js · GSAP · Lenis） | `site/scene25d.mjs`、`site/ldi.mjs`、`site/index.html`、`site/record.mjs`、`tools/build-pages.mjs`（在线示例） | 深度图 + 宽屏版 ≈ 150 |
| **表情包** | 8 个 2 秒循环表情，带字，透明 GIF 和动态 WebP，外加一张总览图 | `stickers/make.mjs` | 免费 |
| **像素锁定 + 审计** | 静止时绑骨逐像素等于原图，并且量出来：误差图、20 个姿势的全尺寸总表、眼睛序列、每个像素归哪个零件 | `cut/lock.mjs`、`tools/audit.mjs` | 免费 |
| **形态 / 变身** | 第二形态是独立的一套绑骨；蜡烛逐支点燃、金光一闪、在一帧内换形态、翅膀和眼睛依次打开 | 影片里的 `forms` / `candles`，`cut/wings.mjs`、`cut/wing-eyes.mjs` | 第二张图的零件 |
| **预告片** | 47 秒的代码视频：图被青色抖动网点扫描读出 → 13 个部件在 3D 里炸开、带引线标注 → 穿进去、她在自己的世界里活过来 → 一整面所有形态的墙 → 168 张小片组成的银河绕着她的星球转，最后全部落回她身上。Three.js 场景、gl-transitions 转场、GSAP 卡点的字体和 HUD，音效按配乐的拍子用代码合成 | `showcase/` · `tools/music.mjs`、`tools/beats.mjs` | 配乐 ≈ 4/秒 |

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
- **口型**（`voice/visemes.mjs`、`cut/lips.mjs`）：不是在几张嘴型图之间切换，而是一张张嘴图连续拉伸。张口 = 响度 × 第一共振峰（下巴高度）× 音节节拍；嘴宽跟第二共振峰（「衣」扁、「乌」圆）；快张慢合，比声音提前 35 毫秒（真人说话就是这样）。共振峰按说话人自己的音域归一化，高音的女声不会「一直在笑」。拉伸一张「啊」的嘴放在沉稳的脸上像在咧嘴笑，所以 `cut/lips.mjs` 可以照画嘴的方式绑：闭着的嘴沿嘴线一分为二，上唇不动、下唇往下张，缝里露出上牙、口腔和舌头（颜色取自 NB3 画的张嘴图）。
- **影片**（`film/player.js`、`film/render.mjs`）：角色、带景深模糊的视差场景、轮廓光、柔光、颗粒、粒子、字幕、HTML 叠层、闪卡、360° 世界、漫画页、片段和插入镜头，按秒或按台词计时。ffmpeg 混人声、音效和自动避让的配乐，两遍响度归一到 −14 LUFS。
- **特技**（`stunt/stunt.mjs`）：片子先渲染出自己的那一帧，交给视频模型当首帧和尾帧，生成的镜头作为「插入」接回去：播放时片子的时钟停住，结束后从同一个姿势继续。

## 快速开始

```sh
git clone https://github.com/flowith-ai/vibe-puppet && cd vibe-puppet
npm install                         # 需要本机有 Chrome 和 ffmpeg
npm test                            # 46 项离线检查
npm run serve                       # 打开 http://127.0.0.1:5177/site/index.html（或 holo/、play/vtuber.html、play/runner.html?game=cases/vela/game）
node film/render.mjs cases/vela/film.json            # → cases/vela/out/film.mp4
npm run trailer-prep && npm run showcase             # 47 秒预告片（showcase/，见 docs/TRAILER.md）
```

做你自己的角色（需要 Flowith 账号，CLI 用浏览器链接登录）：

```sh
FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login      # 登录信息存在 .cw/（不进 git）
node cut/master.mjs cases/me/puppet --n 4 --prompt "一个原创角色：……"         # 4 张候选，≈ 200
node cut/cut.mjs cases/me/puppet --pick 2                     # 用第 2 张拆件，≈ 650
node cut/fit.mjs cases/me/puppet && node cut/build-rig.mjs cases/me/puppet --lock
npm run audit -- cases/me                       # 门槛：PASS rest 0，再逐张看 out/audit-puppet/ 里的姿势表、眼睛序列和归属图
node cut/scene.mjs cases/me/scene --prompt "她在哪里：……"                      # ≈ 200
cp cases/vela/film.json cases/me/film.json      # 写台词和声线
node voice/say.mjs cases/me/film.json && node tools/voice-check.mjs cases/me/film.json && node film/render.mjs cases/me/film.json
node stickers/make.mjs cases/me                 # 免费
node site/scene25d.mjs cases/me/scene           # 官网用：深度图 + 16:9 宽屏版和它的深度图，≈ 150；再写 cases/me/site.json（照抄 cases/vela/site.json）
node world/pano.mjs cases/me/world --prompt "从正中间看这个地方：……"           # ≈ 50–100
node play/assets.mjs cases/me                   # 游戏美术，≈ 100–150
```

## 怎么知道它真的好

每一步都有测量，检查跑在真实产出上。

| 检查 | 方法 | 结果 |
|---|---|---|
| 零件拼回去等于原图 | `cut/fit.mjs` → `qa.json`、`qa.png` | 平均误差 Vela 8.3 · 沈既白 5.8（合格线 14） |
| 口型跟着声音 | `tools/lipsync-score.mjs` 跑 `cases/vela/lipsync-test.json`：每帧张嘴面积 vs 响度 | 相关系数 **0.92**（切换嘴型图的老办法：0.15）；大跳变 0.24 次/秒；静音时从不张嘴 |
| 嘴唇绑骨也一样 | 同上，跑 `cases/shen/lipsync-test.json`（沈既白，`cut/lips.mjs`） | **0.83**（原来拉伸嘴图 0.81，看着像咧嘴笑）；大跳变 0.1 次/秒；静音时从不张嘴 |
| Candela 两个形态 | 同上加 `--diff`（红唇：张嘴量按和闭嘴的差来算），跑 `cases/candela/lipsync-test.json` 和 `lipsync-test-seraph.json`，两个形态都用嘴唇绑骨；打分框同时框住新旧两种嘴（`--box 504,586,88,54` / `492,630,106,62`） | 日常 **0.88**，Seraph Blaze **0.88**（换张嘴图的旧嘴，同样的框：0.82 / 0.82）；大跳变 0.8 / 0.9 次/秒（旧嘴 2.3 / 3.1）；静音时张嘴的帧占 2% |
| 每句台词都说对了 | `tools/voice-check.mjs`：whisper.cpp 逐句转写，和台词对比 | 全部通过；展示片成片（人声在音乐下）也逐段转写正确 |
| 特技接缝看不出来 | 视频镜头的首/尾帧 vs 片子那一帧（平均 \|Δ\|） | 流星 2.0 / 2.2 |
| 全景图能无缝循环 | `world/seam.mjs`：接缝处的色差 ÷ 图里相邻两列的正常色差 | 天文台全景 1.01 · 游戏星空 3.71 → 修复后 0.97 |
| 卡点 | `tools/beats.mjs`：起音包络自相关 + 动态规划找拍 | 预告片配乐 139.95 BPM，每个剪辑点和每个音效都放在这套拍子上 |
| 静止时绑骨就是原图 | `npm run audit`：冻结的绑骨与 `master.png` 比，误差超过 10/255 的 64px 方格 | Candela：模型画的零件 191 / 2752 → 锁定后 **0 / 2752**，两个形态都是 |
| 变身不会叠影 | `cases/candela/transform.json` 换形态前后的每一帧 | 每一帧只有一个形态；换形态落在金光峰值那一帧 |
| 帧可复现 | `npm test` 同一帧渲染两次 | Σ\|Δ\| = 0 |
| 响度 | 两遍 loudnorm，`ffmpeg -af ebur128=peak=true` | −14.0 LUFS，真峰值 −1.4 dBFS |

## Flowith 模板

这个仓库出两个社区模板：**一张图，一个 IP**（全套）和 **一张图，虚拟主播**（只做口播片）。`node tools/pack-community.mjs suite|vtuber` 打包。

## 用到的开源项目

[PixiJS](https://pixijs.com)（MIT，已内置）· [pixi-filters](https://github.com/pixijs/filters)（MIT，已内置）· [three.js](https://threejs.org)（MIT）· [GSAP](https://gsap.com) 及 SplitText、CustomEase（免费标准许可）· [Lenis](https://lenis.darkroom.engineering)（MIT）· [gl-transitions](https://gl-transitions.com)（MIT）· [Fontsource](https://fontsource.org)：Unbounded、JetBrains Mono、思源黑体、思源宋体（OFL）· [Puppeteer](https://pptr.dev)（Apache-2.0）· [sharp](https://sharp.pixelplumbing.com)（Apache-2.0）· [MediaPipe](https://ai.google.dev/edge/mediapipe)（Apache-2.0）· [FFmpeg](https://ffmpeg.org) · [whisper.cpp](https://github.com/ggerganov/whisper.cpp)（MIT，用于检查）· 以及 [Flowith](https://flowith.io) 上的 Nano Banana 3（图）、Seed Audio（配音、配乐）、HappyWan（视频镜头）。

代码：MIT。示例角色、美术、配音、音乐：见 [ASSETS.md](ASSETS.md)。
