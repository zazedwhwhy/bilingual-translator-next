# 拾页第二阶段复习视觉验收

对照以改造前的签名拾页应用作为粉色纸本基线。两版使用相同的临时学习库和示例语境，分别在各自的 Electron 应用内截图。旧版没有热身或闪卡，用同尺寸的便签、独立词题面和释义反馈作为最近的可比状态。新版查看使用了最终签名应用。

| 状态 | CSS 视口 | 两侧原图 | 基线与最终截图 |
| --- | --- | --- | --- |
| 便签，热身和提醒同屏 | 376×258 | 752×516，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/before-compact.png) · [最终](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-compact.png) · [并排对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/compact-comparison.png) |
| 原句四选一 | 454×554 | 908×1108，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/before-sentence-choice.png) · [最终](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-sentence-choice.png) · [并排对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/sentence-choice-comparison.png) |
| 独立词题面 | 454×554 | 908×1108，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/before-standalone-choice.png) · [最终](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-standalone-choice.png) · [并排对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/standalone-choice-comparison.png) |
| 闪卡正面与翻面 | 454×554 | 908×1108，DPR 2 | [正面对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/flashcard-front-comparison.png) · [背面对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/flashcard-revealed-comparison.png) |
| 结算与当周印章 | 454×554 | 908×1108，DPR 2 | [基线](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/before-complete.png) · [最终](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-complete.png) · [并排对照](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/complete-comparison.png) |

并排图将两侧原图均按 2∶1 缩至 CSS 尺寸，保留透明边缘，在同一背景色上查看。另用两倍原图检查 [更多菜单](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-review-overflow.png)、[静音按钮焦点](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-keyboard-enter-muted-control.png) 和 [长原句滚动](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-long-sentence-scrolled.png)。

## 修正与复验

| 级别 | Before | After | Why |
| --- | --- | --- | --- |
| P2 | 紧凑便签添加热身后，提醒按钮仍在滚动区底部，直接点击不可达。 | 将新增入口改成独立纸签，收紧此状态的垂直间距。最终 376×258 中五个按钮同时可见且可点。 | 保留原提醒操作和便签尺寸。 |
| P2 | 切到下一张卡时，整个透明边缘出现焦点轮廓。 | 复习区承接程序焦点，焦点轮廓留在真实控件上。 | 键盘继续可用，能确认当前控件。 |
| P2 | 聚焦发音按钮按 Enter 会抢先翻卡，第一次修正又因禁用按钮而丢失焦点。 | Enter 遵循聚焦控件的原生操作，重画时还原发音按钮焦点。 | 可以连续键盘操作，并从按下状态确认静音设置。 |

证据顺序为 [初版紧凑便签](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/preview-compact.png)、[较早的键盘焦点](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/preview3-keyboard-tab-focus.png)、[最终紧凑便签](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-compact.png) 和 [最终键盘焦点](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-keyboard-enter-muted-control.png)。

## 验收情况

- 字体。保留中文圆体层次与英文衬线字。独立词加大居中，长原句可纵向滚动，选项没有横向溢出。
- 间距。原句、选项、快捷键和反馈在同一纸面排布。窄窗的菜单四项操作均可读。基础素材仍使用原来的和纸、孔洞、透明边和纸纹。
- 色彩。选项以纸白和粉边界区分，主动作使用更深的玫瑰墨色。强调文字、提示按键和当前焦点均可辨认。
- 图像与细节。对照了透明页边、孔洞、纸纹和新增印章的边缘。复习工具图标使用同一线重，印章与原周记录上的图样一致。
- 文案与交互。实测数字键选择、Space 翻面、Enter 继续、闪卡三档、填义、静音、撤销掌握、同组错题回流，以及单词库仅有一条时离线生成四个选项。使用临时库确认热身写入释义展示时间，正式到期日和学习历史保持原样。

证据见 [Electron 渲染与流程检查](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-review-qa.json) 和 [键盘检查](/Users/andywang/.codex/visualizations/2026/12/10/01a26013-bde1-73c3-811b-b7b28944fea5/folio-qa/review-phase2/final-review-keyboard.json)。Windows 原生操作和联网 AI 示例仍待对应环境验证。

final result: passed
