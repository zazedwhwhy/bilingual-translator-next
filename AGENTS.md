# 拾页 Folio

拾页帮助用户从自己选择的网页和视频中积累英语表达。学习路径从主动收录词句开始，再通过日课和来源复盘练习原句理解、听读和表达回忆。当前操作流程见 [桌面版手册](desk/README.zh-CN.md)。

- 学习任务、复习间隔和 AI 出题见 [日课设计](docs/daily-ai-learning.md)。来源复盘和原句搭配见 [词汇学习调研](docs/baicizhan-vocabulary.md)及桌面版手册。
- 涉及浏览器摘录、学习库、翻译器适配或模型请求时，查看[数据流](docs/data-flow.md)及 [FluentRead 适配说明](docs/fluentread-folio-integration.md)中的相关部分。
- 扩展或共享学习逻辑用 `npm test` 验证，桌面 TypeScript 用 `npm --prefix desk run check` 验证。交付 Windows 包时运行 `npm --prefix desk run package:win`。记录真机、浏览器和在线服务验证的实际范围。

## Agent skills

### Issue tracker

规格和任务用 `.scratch/` 下的 Markdown 追踪。见 [Issue tracker](docs/agents/issue-tracker.md)。

### Triage labels

沿用 Matt Pocock 默认的五个分诊状态。见 [Triage labels](docs/agents/triage-labels.md)。

### Domain docs

单一上下文，术语放在仓库根目录的 `GLOSSARY.md`，架构决策放在 `docs/adr/`。见 [Domain docs](docs/agents/domain.md)。
