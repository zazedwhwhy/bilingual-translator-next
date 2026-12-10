# 拾页第二轮视觉验收

2026 年 12 月 10 日。以上一轮签名包实拍作为基线，逐项核对本轮文字规格。桌面与浏览器截图使用临时配置和同一条离线测试例句。比较图中的桌面截图归一到 CSS 尺寸，网页截图保留 DPR 1。

## 截图与对照

| 界面与状态 | CSS 尺寸 | 各轮原图尺寸 | 基线 | 第二轮 |
| --- | --- | --- | --- | --- |
| 紧凑便签，待学提醒 | 376×258 | 752×516，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-compact.png) | [截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-compact.png) · [对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/compact-comparison.png) |
| 日课，释义输入框聚焦 | 454×554 | 908×1108，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-lesson.png) | [截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-lesson.png) · [对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/lesson-comparison.png) |
| 展开学习台，今日学习 | 940×700 | 1880×1400，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-expanded.png) | [截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-expanded.png) · [对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/expanded-comparison.png) |
| 展开学习台，最小窗口 | 680×520 | 1360×1040，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-expanded-minimum.png) | [截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-expanded-minimum.png) · [对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/expanded-minimum-comparison.png) |
| Chrome 弹窗，收录表单 | 358×760 | 358×760，DPR 1 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-extension-popup.png) | [截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-extension-popup.png) · [对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/extension-popup-comparison.png) |
| Chrome 网页，原位学习卡 | 900×640 | 900×640，DPR 1 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-overlay.png) | [截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-overlay.png) · [对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/overlay-comparison.png) |

局部检查包括[紧凑便签卷角](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/compact-focus-comparison.png)、[便签悬停](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-compact-hover.png)、[网页学习卡的五孔与胶带](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/overlay-focus-comparison.png)、[浏览器弹窗底部](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-extension-popup-footer.png)和 [FluentRead 模拟浮窗的胶囊按钮](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-fluentread.png)。

## 界面核对

| 项目 | 结果 |
| --- | --- |
| 色彩与按钮 | 主按钮使用 `#DC6A8E` 到 `#C85278` 的渐变、白色粗体和玫瑰色底缘。常态渐变两端的白字对比分别为 3.23∶1 和 4.26∶1。高对比度偏好使用 `#C44A71`，白字对比为 4.60∶1。 |
| 字体与文字 | macOS 实测中文圆体采用 Hiragino Maru Gothic ProN 和苹方回退，英文原句采用 Georgia。按钮名称、学习题干和操作顺序保留。 |
| 纸手账与间距 | 展开窗口默认有 14 px 透明外圆角，最大化恢复直角。常用纸页采用 12 px 圆角，横线或 5 px 浅粉胶带、纸纹与轻阴影可见。窄窗保留导航、窗口按钮和主次操作间距。 |
| 紧凑便签与日课 | 卷角裁切到纸面，长内容滚动时卷角不移位。减少动态效果设置关闭便签浮起和印章过渡。日课新增胶带、叠纸和输入焦点光晕。 |
| 浏览器伴侣 | 弹窗按查词工具、收录与其他浏览器操作分组，底部留白可滚动到。网页内学习卡顶边有五个圆孔和小胶带。FluentRead 使用本地模拟浮窗验证。 |

## 修正与复验

| Before | After | Why |
| --- | --- | --- |
| 首次预览虽然画出了圆角边框，窗口角点仍为不透明粉色。 | 修正视口背景传播，并裁切到 14 px 圆角。普通展开窗四角及向内 5 个物理像素的对角采样均透明，最大化仍覆盖全窗。 | 让桌面背景出现在圆角外。 |
| 卷角装饰与滚动内容共用容器，长内容可能使卷角错位。 | 纸面和卷角固定，内层内容在模拟长文测试中滚动了 266.5 px，卷角坐标保持一致。 | 卷角停留在纸边。 |
| 重绘会重新播放已完成日期的印章，局部英文提示和次级操作缺少统一样式。 | 新完成的当日印章才播放短过渡，英文词条沿用衬线，相邻操作组保留纵向留白。 | 减少重复动效，保留明确的任务层次。 |

圆角回归可对照[初次预览](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/preview-expanded.png)、[仅修正背景传播的中间版](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/corrected-expanded.png)、[最终普通窗口](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-expanded.png)和[最终最大化](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/round2/final-expanded-maximized.png)。

签名包通过便签拖动和位置恢复、标题栏双击、最小边缘缩放、关闭确认、离线答题与印章检查。Chrome 实测弹窗和原位学习卡。Electron 和 Chrome 均无渲染错误。

## 构建与部署

- `npm test` 通过 241 项。桌面类型检查与构建通过。
- [macOS Universal DMG](/Users/andywang/Documents/Codex/Projects/translate/dist/macos/Folio-Learn-0.7.1-macOS-universal.dmg) 使用验证过的 Electron 缓存重打。核对 DMG、ad-hoc 签名、arm64 与 x86_64，以及打包应用的离线查词与收录。
- [Windows x64 便携 ZIP](/Users/andywang/Documents/Codex/Projects/translate/dist/Folio-Learn-0.7.1-win-x64.zip) 按项目便携包流程在 Mac 上交叉打包。核对 x64 PE 类型、30 个应用文件与多尺寸粉色 ICO。Windows 原生运行待实机验证。
- 本机应用路径为 `/Applications/拾页.app`，浏览器伴侣路径为 `~/Library/Application Support/Folio Reading Desk/browser-companion`。安装验收核对学习库、窗口位置和配对文件，以及 Chrome 的原有连接。

## 改动文件

- 桌面 `desk/app/desk.css`、`desk/app/index.html`、`desk/app/renderer.ts`
- 浏览器 `desk/browser/popup.html`、`desk/browser/overlay.js`、`desk/browser/fluentread-card.js`
- 视觉验收 `design-qa.md`

final result: passed
