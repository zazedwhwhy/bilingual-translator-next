# Issue tracker

使用仓库内的 Markdown 追踪规格和任务，工作目录 `.scratch/` 已被 Git 忽略。

- 每项功能使用 `.scratch/<feature-slug>/`，规格放在 `spec.md`。
- 实现任务各自放在 `issues/<NN>-<slug>.md`，从 `01` 开始编号。用 `Blocked by: NN, NN` 记录依赖。
- 分诊状态写在文件开头的 `Status:` 行，讨论追加到 `## Comments` 下。状态见 [Triage labels](triage-labels.md)。
- 读取任务时使用用户给出的路径或当前功能下的编号。技能要求发布规格、任务或评论时，写到对应本地文件。

`wayfinder` 把决策图保存在 `.scratch/<effort>/map.md`，子任务仍放在 `issues/`。子任务用 `Type:` 标注 `research`、`prototype`、`grilling` 或 `task`。领取时将其标为 `Status: claimed`，解决后在 `## Answer` 下写入结论，标为 `Status: resolved`，并把结论摘要和链接补入决策图。
