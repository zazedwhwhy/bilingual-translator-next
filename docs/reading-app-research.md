# 网页与 YouTube 偶遇英语学习调研

核查日期为 2026-11-19。学习从用户日常打开的英文网页或 YouTube 视频开始。调研依据已发表实验、研究作者的定量综合、官方文档与仓库记录。项目现况以 `7588332` 和 0.4.0 的既有记录为基线。本轮做了资料核查，竞品运行、真实账号与学习成效均待实测。[当前英语学习流程](english-learning.md) · [0.4.0 模拟服务与浏览器验证记录](evidence/learning-0.4.0.json)

## 首版选择

建议让用户留在正在浏览的网页或 YouTube 播放器里。看原文、听原音，能顺着上下文理解就继续，卡住时原地查一个词、语块或短句。遇到想记的表达再主动收藏，保存它实际出现的位置。Windows 桌面端用 Electron 管理少量主动收藏的表达和到期复习，卡片可以返回原网页段落或 YouTube 时间点。研究分别支持偶遇习得、语境释义及间隔提取。保留原位援助能否减少打断，以及这个流程能否提升延迟回忆，是本产品要验证的假设。[偶遇习得研究综合](https://doi.org/10.1017/S0261444822000507) · [释义研究综合](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/abs/how-do-different-forms-of-glossing-contribute-to-l2-vocabulary-learning-from-reading/38124150D59DF3039EE1FF5AE88FE922) · [搭配间隔练习实验](https://doi.org/10.1017/S0272263122000225)

## 学习证据与设计选择

| 问题 | 一手证据和适用范围 | 首版设计选择 |
| --- | --- | --- |
| 日常阅读和观看能学到多少 | Webb、Uchihara 和 Yanagisawa（2023）综合以理解内容为主的阅读、听力与观看研究，发现都有偶遇词汇习得。即时测量中学到的目标词比例有限，随访比较从即时的 29 项降至 9 项，方式之间的描述性比例还受材料和测试不同影响。Peters 与 Webb（2018）用 L2 电视节目做了两项实验，表明观看可带来词汇学习，词的出现频率、已有词汇等参与解释结果。[偶遇习得研究综合](https://doi.org/10.1017/S0261444822000507) · [电视观看原始实验](https://doi.org/10.1017/S0272263117000407) | 用户照常看自己感兴趣的网页和视频。一次看懂或看过释义只算一次接触。想留下的表达进入显式学习流程。 |
| 先猜还是先给释义 | Elgort 等在成人中文母语者读英语的实验中发现，语境遇词后给定义比提前给定义更利于显性词义知识。错误推断缺少订正时有代价，在线阅读加工收益较弱。Yanagisawa 等的 42 项研究综合也支持原文附释义对目标词的即时和延迟词汇收益。实验材料经过设计，无法直接决定任意网页或视频里各种弹窗的优劣。[语境推断实验](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/contextual-word-learning-in-the-first-and-second-language/D3C1B4649450133D59D3334356BCF20C) · [释义研究综合](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/abs/how-do-different-forms-of-glossing-contribute-to-l2-vocabulary-learning-from-reading/38124150D59DF3039EE1FF5AE88FE922) | 让用户可以先靠原文、上下文和画面推断，随时单击查证。首次打开给简短词义，按需再展开上下文解释或句译。无需提交猜测才能显示答案，释义关闭后回到原位置。 |
| 同语字幕、原音和画面 | Kurokawa 等（2026）比较有无同语字幕以及重复观看。字幕有助部分初次词汇测量，延迟义项识别未获明显收益，延迟回忆的优势也有限。Pujadas 与 Muñoz 的青少年长程观看实验专门比较英语同语字幕和母语字幕，理解结果受学习者词汇、片段覆盖率及测试形式影响。这些实验采用指定节目，尚未检验不同 YouTube 体裁、自动字幕质量和按需揭示的组合。[重复观看与字幕实验](https://doi.org/10.1002/tesq.70081) · [字幕与观看理解实验](https://doi.org/10.1017/S0272263120000042) | 保留用户现有字幕偏好和播放器操作。听不清时可重放并查看同语字幕，读懂字幕仍卡住时再给简短中文义项或句译。听障用户及初学者可持续显示字幕。自动字幕标明来源，允许核对与更正。 |
| 重遇多少次有用 | Webb（2007）控制同一词的 1、3、7、10 次接触，结果显示接触增多能改善不同词汇知识，10 次后仍可能只获得部分知识。Hulstijn 等（1996）在高阶法语学习者的短篇阅读里发现，有词义可核对时重复出现更容易带来习得。受控接触数无法当成自然网页或视频的通用习得门槛。[接触次数实验](https://doi.org/10.1093/applin/aml048) · [重复、释义与词典实验](https://doi.org/10.1111/j.1540-4781.1996.tb01614.x) | 在当前网页或当前视频字幕重遇已收藏语块时，安静地提供回想入口。只把可核对的位置记录为一次接触。同一轮播放回跳和页面重复渲染去重，词形一致但语义不同的候选交给用户确认。 |
| 延迟提取及能否迁移 | Karpicke 与 Roediger（2008）的外语词对实验显示，正确后继续主动提取比继续重读更有利于延迟回忆。Yamagata 等（2023）在受控课堂中发现，分布练习既改善已学动词–名词搭配填空，也有部分同动词新搭配迁移。Pan 与 Rickard（2018）发现提取迁移取决于测验与新任务之间的关系。自选原句挖空相较其他提取形式的收益，以及听懂、说出和跨义项迁移均需另测。[延迟提取实验](https://doi.org/10.1126/science.1152408) · [搭配迁移实验](https://doi.org/10.1017/S0272263122000225) · [提取迁移研究综合](https://doi.org/10.1037/bul0000151) | 到期先根据原句挖空回忆原表达，再揭晓并允许返回来源核对。以另一处真实用例或来自新视频的声音检验迁移。原句答对、同义新语境认出、只听音频认出分别记结果。 |
| 渐隐提示和复习间隔 | Finley 等（2011）用词对和字母提示做实验，跨轮逐步减少字母提示改善了实验中的线索回忆。这是实验室的提示线索操纵，尚未检验网页标记或视频字幕渐隐。Nakata（2015）发现间隔量本身作用较大，逐步拉长的额外优势有限。Nakata 与 Elgort（2021）在情境词汇任务中发现，间隔有益于显性回忆和匹配，语义启动指标未呈现同样优势。[字母提示渐隐实验](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2016/07/Finley_Benjamin_Hays_RBjork_Kornell_2011.pdf) · [间隔实验](https://doi.org/10.1017/S0272263114000825) · [情境词汇间隔实验](https://doi.org/10.1177/0267658320927764) | 首轮可保留原句与可点开的提示，后续在独立答出之后再减少提示。卡住时立即恢复辅助。间隔可沿用 0.4.0 的 1、3、7、14、30 天做可解释原型参数，重遇渐隐和天数单独验证。[旧版复习规则](english-learning.md) |

## 就地学习、自然重遇与到期回忆

1. **原位援助。** 网页以鼠标或键盘选取原文的词、搭配和短句。YouTube 以正在看的时刻为入口，按需重放当前片段、展开可取得的同语字幕或选中其中的词。援助由用户触发，关闭后可继续阅读或播放。离线词典给词典义项，语境说明是可单独请求的辅助。
2. **保留实际出处。** 主动收藏时保存选中的原文、确认的上下文、网页 URL 和定位信息。视频记录 ID、开始时间、可取得的字幕区间和字幕轨类型。YouTube 官方提供按时刻分享，字幕可用性和质量随视频变化。字幕缺失时仍可按用户操作保留时间书签或手录摘句，并明确标记来源。原句边界或时间不可靠时提示核对，只有可核对的原文片段才生成原句挖空。页面变更或视频失效时显示已保存摘录及原链接。[YouTube 时间点分享](https://support.google.com/youtube/blog/425735532/updating-how-you-share-video-moments?hl=en-AS) · [YouTube 自动字幕说明](https://support.google.com/youtube/answer/6373554)
3. **自然重遇采取低打扰入口。** 重遇的是自己收藏过的词和语块。初期可轻标记并允许用户点开释义。后续独立答出时，可以从轻标记渐隐为手动查询，且有恢复开关。只降低应用添加的学习提示，用户控制原网页样式偏好和 YouTube 的字幕。出现频率只用于记录接触和选择是否提供入口，用户显式尝试回忆后再记录复习结果。
4. **到期复习单独安排。** 到期从原句或时间点触发主动回忆，先给可尝试的线索，再按需添加中文义项、首字母或其他提示。揭晓后能看原句、听原音或返回来源。根据有提示答出、独立答出、忘记和跳过记录结果，只有参与作答才更新记忆进度。来自另一处真实内容的新用例可单独检验迁移。渐隐层级、间隔以及什么时候提示是产品设计假设。

现有扩展已经有选区释义、原文内容校验、网页重遇、人工标记和 JSON 导入导出。旧版会把部分查询自动入库，本方案以主动收藏作为入队条件，并在网页和 YouTube 并列验证来源回查。旧版学习验证基于隔离 Playwright 与本地模拟 AI。[项目英语学习说明](english-learning.md) · [验证记录](evidence/learning-0.4.0.json)

## 浏览器结合与跨平台方案

新业务代码选 TypeScript。扩展与桌面端可复用现有 JavaScript 的选区、字幕解析和复习逻辑，并检查来源锚点、收藏格式和进程间消息的类型。选择 Electron 的代价是发包包含 Chromium 运行时。先在 Windows 验证安装、浏览器交接、来源回查和本地持久化，再评估其他平台的交接方式。[TypeScript 官方说明](https://www.typescriptlang.org/docs/handbook/intro.html) · [Electron 官方文档](https://www.electronjs.org/docs/latest/)

内置常用英汉词典让未配置模型的用户也能查询自己遇到的词。词典义项与 AI 语境解释分别标注，用户收藏时可以改写词义。词库版本、筛选条件和词形处理见[离线词典清单](../desk/data/README.md)。

| 方案 | 已核实的能力和代价 | 建议用法 |
| --- | --- | --- |
| 现有浏览器扩展 | 内容脚本可在获准页面中读取和操作 DOM。Chrome `activeTab` 由用户操作触发并临时授权，受限页面仍无法读取。用户在当前浏览器内访问网页，站点登录仍由浏览器处理。[Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) · [WebExtensions 内容脚本](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_scripts) | 在当前页提供按需释义、收藏和重遇提示。通过授权路径传递本次选区、最小上下文和来源锚点。对页面或字幕不可读等情况显式告知，允许主动复制选区、记录时间书签。 |
| Electron 桌面端 | 随二进制分发 Chromium 和 Node.js，可共享 Windows、macOS、Linux 的 JavaScript 界面与业务逻辑。维护者需要跟进框架与内核更新、各系统的打包和签名。Electron 只实现 Chrome 扩展 API 的子集，官方不支持任意商店扩展。[Electron 介绍](https://www.electronjs.org/docs/latest/) · [安全文档](https://www.electronjs.org/docs/latest/tutorial/security) · [应用打包](https://www.electronjs.org/docs/latest/tutorial/application-distribution) · [扩展支持](https://www.electronjs.org/docs/latest/api/extensions) | 承载本地收藏与复习。先让 Windows 的安装、保存、重开、断网复习和来源回查通过。原网页和 YouTube 在系统浏览器打开。 |
| Electron 内嵌网页 | `WebContentsView` 能显示独立 `WebContents`。官方针对不受信任的网页强调进程沙箱、上下文隔离、禁用 Node 集成、保留网页安全策略、限制导航及验证 IPC 发送端。嵌入能力不代表网站的登录、权限或扩展体验等同系统浏览器。[WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) · [安全文档](https://www.electronjs.org/docs/latest/tutorial/security) | 当前日常偶遇场景由现有浏览器承载。独立桌面会话能否改进回到来源的体验需另测。 |
| Tauri 桌面端 | 界面可继续用 JS/TS。Windows 使用 WebView2，macOS 与 Linux 使用各自的 WebKit 组件，运行时与 Web API 覆盖随操作系统变化。[Tauri 系统 WebView 矩阵](https://v2.tauri.app/reference/webview-versions/) | 若安装尺寸或内存实测成为主要问题，可用同一套收藏和复习界面对照，同时测本地持久化和跨平台渲染。当前选择 Electron 基于一致 Chromium 环境和现有 JS 代码，资源占用仍待测量。 |
| 独立网页或 PWA | 网页可承载收藏与复习界面，读取任意站点内容仍受同源和站点嵌入策略影响。[MDN 同源策略](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy) · [MDN 嵌入限制](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) | 可服务浏览器内的收藏和复习，实际网页和 YouTube 的原位入口仍来自各自页面及授权的扩展。 |

扩展与桌面端先用带版本号的来源摘录格式验证数据合约。需要一键交接时，Chrome Native Messaging 有官方机制，但需安装注册原生 host、限制 `allowed_origins` 并处理 Windows 注册表及其他系统的不同位置。桌面端将摘录作为文本渲染。缺少可核对的选区或字幕时，在触发处显示失败原因。[Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

## FluentRead 上游、许可与重叠范围

项目上游是 `FluentRead/FluentRead`。核查时 GitHub `latest` 指向 11 月 15 日发布的 `v0.0.42`，对应 release 页面所列提交 `6c7754a`。官方 README 已列出网页双语、悬停和选区翻译、包含段落上下文的 AI 阅读卡，以及保存有上下文的词、短语和句子供学习及复习。`v0.0.42` 还扩展了视频整句学习卡。11 月 10 日的本地调研对应 `v0.0.41` 时点，保留其版本说明。学习收藏、释义和练习已有功能重叠。公开材料能核实上述范围，FluentRead 的原句挖空形式、到期规则和全流程效果本次仍未确认。[FluentRead 官方仓库](https://github.com/FluentRead/FluentRead) · [0.0.42 发布说明](https://github.com/FluentRead/FluentRead/releases/tag/v0.0.42) · [本地历史调研](fluentread-research-2026-11-10.md)

上游 README 声明 GPL-3.0，仓库 `LICENSE` 为 GPL v3 原文。其第 5、6 节规定发布受许可覆盖的修改版本或目标代码时应满足的条件，包括适用范围内的同许可证发行与对应源码义务。当前 `bilingual-translator-next` 0.4.0 标注 MIT。若延续本项目的 MIT 发行方式，建议把 FluentRead 用作公开功能参考并独立实现，拟引入的库及素材逐项查看许可。是否构成受其许可覆盖的组合作品需要依据实际代码与分发方式判断。[上游许可声明](https://github.com/FluentRead/FluentRead#license-and-privacy) · [上游 GPL 条文](https://github.com/FluentRead/FluentRead/blob/main/LICENSE) · [当前项目许可](../LICENSE) · [当前项目包声明](../package.json)

## 沉浸式翻译证据的边界

官方网页翻译说明确认了正文优先和手动切换整页。历史日志记录过即时翻译、首批处理、并发及缓存优化。项目此前对本地安装包 1.34.4 的局部静态核查，读到了视口相交后的延迟段落处理、按服务控制并发和缓存备用层。当前线上版本的真实队列、具体请求数、缓存命中和同页同服务速度仍待实测。本产品可以沿用显式请求、在途去重与取消，分别测量网页选区查义及视频唤出字幕或重放的响应时间。[官方网页翻译说明](https://immersivetranslate.com/en/docs/features/webpage/) · [历史版本日志](https://immersivetranslate.com/en/docs/CHANGELOG/) · [项目已有静态核查](immersive-speed-research.md)

## 原型验证

- 在用户正在看的网页和 YouTube 视频各走一次选取或重放、释义、主动收藏、重新打开、到期提取和来源回查。检查字幕缺失、自动字幕误识、原网页改动、视频无法访问、取消和存储失败时的状态。模拟服务功能验证与授权账号的真实访问、响应和费用检查分别记录。[既有模拟验证基线](evidence/learning-0.4.0.json) · [YouTube 自动字幕说明](https://support.google.com/youtube/answer/6373554)
- 用从卡住到继续阅读或播放的时间、用户是否主动收藏、是否实际完成复习衡量产品使用成本。数日后分别测原句独立回忆、真实新句中的同义识别、有同语字幕和只听音频时的识别。验证提示渐隐时比较相同间隔下的独立答出率、需要恢复提示的频率及打断感。测试和使用计数分别反映学习表现及使用情况。[偶遇研究的测试限制](https://doi.org/10.1017/S0261444822000507) · [语块提取与迁移实验](https://doi.org/10.1017/S0272263122000225)
