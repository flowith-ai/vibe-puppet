# 一张图，出道 · 模板工程（vibe-puppet）

一张角色图 → Nano Banana 3 拆成 16 个零件 → 代码绑成会眨眼、说话、转头的角色 → 竖屏口播片，中间一段 HappyWan 特技从角色自己的那一帧开始、回到那一帧结束。
同一个角色还能接摄像头当 VTuber（`play/vtuber.html`），或者玩跑酷小游戏（`play/runner.html`）。

示例：`film.mp4` 是 52 秒展示片《五分钟前，我还只是一张图》（Kiko 自我介绍 + 变装特技 + 三位朋友）；`samples/` 里是四个角色各自的短片。四个角色都是原创的，在 Flowith 上生成。

| 时间（展示片） | 画面 |
|---|---|
| 0–2.6 秒 | 一张静止的图（kiko.png），旁白「五分钟前，我还只是一张图」 |
| 2.6–6 秒 | 眨眼、活过来，直播间淡入 |
| 6–15 秒 | 拆成 19 层的透视图 + 网格，「代码给我装上骨骼、头发物理和口型」 |
| 15–23 秒 | 「想看点特效吗？」→ HappyWan 变装（6 秒）→ 无缝回到代码角色 |
| 23–31 秒 | 直播间弹幕 / 跑酷小游戏 |
| 31–42 秒 | 三位朋友各一句：Dango（奶茶店吉祥物）、青鸾（国风水墨）、Rin（80 年代 City Pop，日语） |
| 42–52 秒 | 四人合影，片尾卡 |

## 1. 目录

```
project.json · PROJECT.md · film.mp4 · poster.jpg · LICENSES.md · README.md · SKILL.md
cut/        拆图（cut.mjs、prompts.mjs）、对齐验收（fit.mjs）、绑骨（build-rig.mjs）、场景（scene.mjs）、CLI 封装（cw.mjs）
runtime/    puppet.js：网格角色、2.5D 转头、头发弹簧物理、眨眼、口型
voice/      say.mjs（Seed Audio 配音 + 切句）、visemes.mjs（LPC 共振峰 → 口型）
film/       player.html/js（逐帧播放器）、render.mjs（无头 Chrome + ffmpeg）、cues.js（按台词计时、插入镜头）、frames.mjs
stunt/      stunt.mjs：首尾帧锁定的视频模型镜头
play/       vtuber.html（MediaPipe 面捕）、runner.html（跑酷）、record.mjs（录屏）
tools/      selftest.mjs（npm test）、pose-sheet.mjs、music.mjs
vendor/     pixi.min.mjs（MIT）
cases/      kiko（含 showcase.json）、dango、qingluan、rin、_test：每个角色的 film.json、puppet/、scene/、voice/
samples/    四个角色的短片
docs/       FILM.md（影片格式）
```

## 2. 换成你的角色

1. 准备：Node 18+、Chrome、FFmpeg；`npm install`；`FLOWITH_HOME=.cw npx -y @flowith/canvas-cowork@2 login`。
2. 拆图（约 850 积分）：`node cut/cut.mjs cases/<名字>/puppet --size 2K --prompt "<原创角色描述，正面半身>"`。已有图：`--image 图.png`。只想先看定稿图：加 `--only none`，满意了再去掉重跑（零件从同一张定稿图拆）。
3. 对齐、验收、绑骨（本地免费）：
   ```sh
   node cut/fit.mjs cases/<名字>/puppet        # qa.json 里 pass 为 true、meanAbsError < 6；看 qa.png
   node cut/build-rig.mjs cases/<名字>/puppet
   node tools/pose-sheet.mjs cases/<名字>       # 看 6 个口型、闭眼、左右转头
   ```
   哪个零件不好：`node cut/cut.mjs cases/<名字>/puppet --redo mouth_E`（约 50 积分），再 fit、rig。被标出问题的口型会被自动去掉，用最近的口型代替。
4. 场景（约 200 积分）：`node cut/scene.mjs cases/<名字>/scene --canvas <画布> --prompt "<场景>"`。
5. 片子：复制 `cases/rin/film.json`（短）或 `cases/kiko/film.json`（带拆层、浮层、特技），改 `lines`、`voice.style`、镜头。时间可以写 `"cue": 3`（第 3 句开始时），见 `docs/FILM.md`。
6. 配音（约 4 积分/秒）：`node voice/say.mjs cases/<名字>/film.json`，打印的 segments 要等于 lines。
7. 特技（HappyWan 约 86 积分/秒）：选两句之间、角色停稳、没有字幕的时刻 T：
   ```sh
   node stunt/stunt.mjs cases/<名字>/film.json --name wow --at T --end T --model happywan --duration 5 \
     --prompt "…（想要的特技）… then returns to exactly the same pose as the first frame. No text."
   ```
   然后在 film.json 的 `inserts` 里加 `{ "t0": T, "frames": "stunt/wow/frames", "count", "fps", "len", "audio": "stunt/wow/clip.wav" }`（数字抄 stunt.json）。
8. 出片：`node film/render.mjs cases/<名字>/film.json`（输出到 `cases/<名字>/out/film.mp4`，自动两遍响度到 −14 LUFS）。

## 3. 重新渲染示例片

```sh
npm install
npm test                                                   # 18 项离线检查
node film/render.mjs cases/kiko/showcase.json film.mp4     # 展示片（插入镜头的帧会从 clip.mp4 自动解出来）
node film/render.mjs cases/kiko/film.json                  # Kiko 短片；dango / qingluan / rin 同理
```

## 4. 生成素材用的提示词

- 角色定稿图和 16 个零件：`cut/prompts.mjs`（MASTER、PARTS），每个角色的描述在 `cases/<名字>/puppet/cut-log.json` 和本仓库 README。
- 场景：`cut/prompts.mjs`（SCENE、SCENE_LAYERS），描述在 `cases/<名字>/scene/scene.json`。
- 配音：`cases/<名字>/film.json` 的 `voice.style`；Kiko 展示片用 `voices` 引用了她第一条配音，锁住音色。
- 特技：`cases/kiko/stunt/*/stunt.json` 的 `prompt`。
- 配乐（Seed Audio，54 秒）：「明亮、俏皮的 future funk / City Pop 风纯音乐，约 112 BPM……开头 3 秒只有轻轻的电钢琴……结尾 2 秒干脆收住。没有人声。」（`node tools/music.mjs`）

## 5. 交片前检查

- `cases/<名字>/puppet/qa.json` pass；姿势表里口型都在嘴上、眼睛能闭上、转头时头发上方不露皮肤。
- 配音段数 = 台词句数；字幕和台词一字不差。
- 特技首帧 / 尾帧和代码帧的平均差异 < 8（Kiko 两段：4.4/4.5、4.7/4.6）。
- `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` 约 −14 LUFS、真峰值 ≤ −1 dBTP；`ffmpeg -v error -i out.mp4 -f null -` 什么都不打印。
- 只用原创角色；不用真人照片、名人、别家 IP 和商标。
