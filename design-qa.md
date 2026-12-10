# 拾页樱粉便签视觉验收

2026 年 12 月 10 日。在 macOS 上打开本地签名包及随包浏览器伴侣，使用临时学习库与浏览器配置。设计依据是本聊天的「Exact Design & Engineering Spec」，其中规定了颜色、字体、尺寸和材质。旧版截图记录改版前的界面，截图对照用于验证实施过程中的修正。

## 渲染证据

桌面以 DPR 2 截图，浏览器以 DPR 1 截图。测试使用可离线复习的一条已收录例句。

| 界面与状态 | CSS 尺寸 | 截图像素 | 截图 |
| --- | --- | --- | --- |
| 紧凑便签，待学提醒 | 376×258 | 752×516 | [便签](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-compact.png) |
| 日课，填写义项 | 454×554 | 908×1108 | [日课](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-lesson.png) |
| 学习台，今日学习 | 940×700 | 1880×1400 | [学习台](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-expanded.png) |
| 学习台，缩至下限 | 680×520 | 1360×1040 | [最小学习台](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-expanded-minimum.png) |
| Chrome 扩展弹窗，收录表单 | 358×760 | 358×760 | [弹窗](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-extension-popup.png) |
| Chrome 网页，原位学习卡 | 900×640 | 900×640 | [学习卡](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-overlay.png) |
| FluentRead 模拟浮窗，收录操作 | 358×162 裁切 | 358×162 | [浮窗按钮](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-fluentread.png) |

## 界面核对

| 项目 | 结果 |
| --- | --- |
| 字体与可读性 | 中文操作使用指定系统字体，英语例句使用衬线字体。核对侧栏标识、原句换行、答题输入区和焦点轮廓。 |
| 布局与间距 | 便签透明余边容纳胶带和叠纸阴影。日课顶边固定，题卡可独立滚动。展开侧栏用缝线和索引页签组织导航。 |
| 色彩与状态 | 浅樱粉纸面、玫瑰色操作和黄色原词标记贯穿桌面端与浏览器伴侣。主按钮用更深的玫瑰色提高小字对比度。 |
| 图像与纸材 | 便签与日课五孔中心的 alpha 均为 0。核对胶带锯齿、压纹、卷角、叠纸和答题后的樱花印章。 |
| 文字与操作 | 「收回成便签」回到上次拖动的位置。原生关闭提示仍提供「在后台运行」「完全退出」「取消」。浏览器收录、释义和状态反馈可访问。 |

## 修正记录

| Before | After | Why |
| --- | --- | --- |
| 最小窗的侧栏英文标识换行，进度条使用灰色轨道。 | 标识改为单行，在窄窗减小字号和图标间距。进度条的底槽和填色都使用粉色主题。 | 保持窄窗的导航和进度清晰可读。 |
| 标题栏的原生拖动区域收不到 DOM 双击。 | 标题和中央空白区处理拖动与双击，外围保留系统拖动。 | 用户可以从同一块区域开始两种操作。 |
| 位置写入失败后，同一坐标的保存被跳过。 | 区分会话位置和上次成功写入的位置，并用失败后重试的回归用例验证。 | 临时写入问题解除后仍可恢复最新位置。 |
| 标题栏焦点顺序和按钮排列不同，初版 Windows EXE 图标资源缺少小尺寸。 | 按平台调整窗口按钮的 DOM 顺序，为 Windows EXE 写入多尺寸 ICO。 | 键盘顺序随布局排列，文件资源管理器可选择合适的图标尺寸。 |

最小窗口的两张 Retina 截图都从 1360×1040 归一到 680×520。组合截图可对照品牌标识、缝线、进度轨道和主次操作区域。 [最终对照截图](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/final-min-width-comparison.png)

## 测试结果

- `npm test` 通过 241 项，包含窗口夹取、定位锚点、缺失和损坏文件回退、原子替换、移动和写入重试。
- `npm --prefix desk run check` 与 `npm --prefix desk run build` 通过。纸纹、桌面图标、托盘图标与伴侣图标均核对到构建产物。
- `npm --prefix desk run package:mac` 通过。通用 DMG 镜像、arm64 与 x86_64 架构和应用签名通过校验。打包冒烟测试以临时库完成本机配对、离线查词和收录。候选包沿用项目版本 0.7.1，采用 ad-hoc 签名。
- 签名包实测覆盖三种窗口、拖动和重启位置恢复、最大化和还原、边缘缩放、最小化、原生关闭确认、减少动态效果、离线答题与印章。Chrome 158 实测扩展弹窗、Shadow DOM 学习卡和 Esc 关闭。FluentRead 收录按钮通过本地模拟浮窗验证。桌面和浏览器均无控制台渲染错误。
- Windows 验证到 Electron 42.11.18 x64 可执行文件的 PE 资源层。主要图标包含所需小尺寸，其他资源的字节保留。Windows 原生运行、托盘显示和 Intel Mac 实机启动待验证。

## 改动文件

| 范围 | 文件 |
| --- | --- |
| 窗口状态与操作 | `desk/app/main.ts`、`desk/app/window-state.ts` |
| 桌面界面与纸纹 | `desk/app/index.html`、`desk/app/desk.css`、`desk/app/paper-grain.svg`、`desk/app/renderer.ts`、`desk/app/practice.ts` |
| 图标与打包 | `desk/app/book.svg`、`desk/app/icon.png`、`desk/app/icon.ico`、`desk/app/tray.png`、`desk/build.mjs`、`desk/package-win-icon.mjs`、`desk/package-win.ps1`、`desk/package.json`、`desk/package-lock.json` |
| 浏览器伴侣 | `desk/browser/popup.html`、`desk/browser/overlay.js`、`desk/browser/fluentread-card.js`、`desk/browser/manifest.json`、`desk/browser/icon.png` |
| 测试与验收 | `test/window-state.test.mjs`、`test/folio-window.test.mjs`、`design-qa.md` |

## 结论

macOS 和 Chrome 的文字规格及交互验收已完成。Product Design 的图稿保真度比较缺少独立源视觉稿。

final result: blocked
