# play/ 和 runtime、film 的接口说明（给主线程决定是否改）

## 怎么打开
- 起服务：`node film/serve.mjs 5177`
- VTuber：`http://127.0.0.1:5177/play/vtuber.html`
  - 可选参数：`?puppet=cases/<name>/puppet`、`?bg=transparent`（OBS 浏览器源）、`?face=1`（一打开就请求摄像头）、`?wire=1`、`?explode=1`、`?flip=1`（头转方向反了时用）、`?demo=1`（自动演，headless 可用）
- 跑酷：`http://127.0.0.1:5177/play/runner.html`
  - 可选参数：`?puppet=…`、`?bg=cases/<name>/scene`（读其中的 `layers.json`，格式 `[{src, depth}]`）、`?demo=1`（自动玩）、`?seed=n`（换一条赛道）

## 录制
`film/render.mjs` 写死了打开 `film/player.html?film=…`，所以 play 页改用 `play/record.mjs`，接口一样，都是 `window.__ready` 加 `window.seek(frame)`：
```
node play/record.mjs "play/runner.html?demo=1" out/runner-9x16.mp4 --seconds 15 --fps 30 --w 1080 --h 1920
node play/record.mjs "play/vtuber.html?demo=1&wire=1&explode=1" out/xray.mp4 --seconds 8 --w 1080 --h 1350
node play/record.mjs "play/vtuber.html?demo=1" out/still.png --at 2.5
```
- 两个页面的 `seek(n)` 含义相同：从头起，按 `n / fps` 秒确定性推进；往回 seek 会从头重算。
- 跑酷内部用 1/60 s 固定步长模拟；VTuber 用 1/fps 步长。
- 只录画面，不带声音。

## 建议改的地方（我没有动 runtime/ 和 film/）
1. **film/serve.mjs 的 MIME 表**：缺 `.wasm`（应为 `application/wasm`）和 `.task`。MediaPipe 现在会报 `wasm streaming compile failed` 并退回 ArrayBuffer 加载，能用，但慢一点、有报错日志。
2. **Puppet 加几个公开方法**，替代页面直接改内部状态：
   - `resetPhysics()`：两个页面在往回 seek 时都直接改 `pup.sim` 和 `pup.time`。
   - `impulse(dx, dy)`：跑酷起跳和落地时直接改 `pup.sim` 里的 vx、vy 来甩头发。
   - 参数里加 `wind` 或 `anchorVelocity`：现在整个角色平移（跳跃）不会带动头发物理，因为物理只看头部参数；跑酷里是每帧把 `s.ox` 往 -26 拉，模拟迎风。
   - `setIrisMask(on)`：爆炸图拉开部件时要去掉虹膜遮罩，现在是 `play/lib.js` 直接改 `iris.s.mask`。
3. **部件拆解和网格线框**：现在都在 `play/lib.js` 的 XRay 类里，从外部套在 Puppet 上。
   - 用法：pose 之后调 `xray.update()`。它会给每个 mesh 设 `position` 偏移，给眼睛 sprite 叠加偏移。
   - 如果展示片的 `film/player.js` 也要这个镜头，可以直接 import `play/lib.js` 的 XRay，或者把它挪进 runtime。

## 已知限制
- **面捕没用真人验证过**：
  - headless 下用 Chrome 假摄像头测过：模型能加载，`detectForVideo` 能跑，没检测到脸时会自动退回「自动演」。
  - 头转方向、视素阈值都还没用真脸调过。方向反了加 `?flip=1`。
- **GitHub Pages 上跑不了**：页面从 `../node_modules/` import pixi，而 node_modules 不会发布到 Pages。要么加 import map 指向 CDN（如 `https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.min.mjs`），要么加一步打包。
  - MediaPipe 本地加载失败时，已经会自动改用 CDN。
- 测试角色只有上半身，所以跑酷里让她站在一块香蕉滑板上，不画腿。
