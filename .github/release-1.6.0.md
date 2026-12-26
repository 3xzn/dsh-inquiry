**v1.6.0 是问学近期最后一次功能更新。** 接下来我还有其他事情要忙，所以近期只做维护更新，主要是修复问题、保持现有功能可用。后续我想重点改善问学与其他项目的兼容性，发展生态项目。生态项目可以独立使用，也可以选择问学作为自己的学习内核。

从 v1.3.0 到 v1.6.0，问学逐渐能帮你追踪一件事：**当初那个说不清的疑问，后来在别的会话里变成了什么？** 你可以先保留感到不对劲的那句原话，回头比较几次解释各自依赖的根据，再把散落的追问连成一张可以走的地图。

可以在 DSH 里这样试：

> 把我学数学分析时的问题做成 Atlas。按我当时想弄清的事情分组。后来学一致连续时，我是不是又碰到了读量词时的那个困难？把两边的依据列出来，说清为什么连线。

## v1.3.0 至 v1.6.0 的重要更新

### v1.6.0 · 让当前 DSH Agent 整理 Atlas

- Agent 可以根据选定记录归纳主题、改写短标题，找出跨会话的联系，并说明依据和不确定之处。
- 点击青色连线的端点查看理由，关闭「Agent 编注」即可对照原记录。编注保存在新生成的离线图谱、JSON 和双链笔记里，原快照和学习库保持不变。
- 整理需要 Agent 能读写本地文件并运行 Node.js。读取摘要时，选定内容会进入当前会话和配置的模型服务。只想在本地导出，可以直接用脚本，跳过 Agent 编注。

### v1.5.2 · 看清主题和共用的根据

- 按理解对象命名节点，细分主题，也可以切回首个标签分组。小图会比较多种排布，尽量减少连线交叉。
- 同会话的候选线索可以单独关闭，与已登记的关系分开显示。根据层可以只看被多个疑问共同引用的前提。

### v1.5.1 · 从一个疑问走到另一个

- Atlas 默认打开全图。可以检索疑问和解释、显隐分组、切换局部图谱、寻找两点之间的最短连接，也能从一条根据反查每一处引用。
- 支持拖动固定、平移缩放、深色模式、本地节点链接和手机详情面板。导出的 HTML 可以单文件离线打开。

### v1.5.0 · 提问辅助、反思、Atlas 与 dsh-Go

- **提问辅助**保留学习者感到异常时的原话。Agent 试拟疑问，学习者可以在学习视图里修改，再决定是否采纳。
- **辅助反思**新增跨模式工具 `inquiry_review`，帮助整理问题群、比较未决步骤、追踪共用或已经失效的根据。
- **Atlas** 随插件提供。可按范围导出交互图谱、JSON 和双链 Markdown 笔记，也可直接打开虚构的调琴示例。
- **dsh-Go** 增加只读回顾面板、可编辑的续学草稿和触屏操作支持。发布时已通过模拟桥接测试，仍待真机验证。

### v1.4.0 · 减少重复调用和反思开销

- `inquiry_batch` 支持一次提交多条相互引用的记录，任何一条失败都会整批回滚。
- 精简重复提示，缩小反思检索范围，避免重复发送已复核的回答索引。保留原有反思频率、模型和来源核对。
- 改进 Agent 对问学用途的介绍，并补充 DSH 桌面端安装时缺少本地插件包的排障说明。

### v1.3.2 · 回看原回答时保留排版

学习视图使用 DSH 的 Markdown 渲染器显示 AI 原回答中的标题、列表、表格、代码和数学公式。用户原话按字面保留。旧宿主缺少渲染器时仍可阅读纯文本。

### v1.3.1 · 给 DSH Agent 的双语手册

新增 `inquiry_help`，在各模式中按章查询教学、续学、核对来源、修正记录、导出笔记和开发生态项目的方法。查手册无需打开个人学习库。

### v1.3.0 · 中英文适配

侧栏、学习视图、检索与筛选、反馈、原文核对、教学协议、反思、工具、命令和导出均支持英文。新增英文续学与重新开始的表达识别、跨学科标签推断和忽略大小写的英文标签匹配，保留原话与原标签。

[安装与使用](https://github.com/3xzn/dsh-inquiry/blob/main/README.zh-CN.md#安装) · [Atlas 示例与命令](https://github.com/3xzn/dsh-inquiry/blob/v1.6.0/examples/atlas/README.md) · [开发方向](https://github.com/3xzn/dsh-inquiry/blob/main/docs/ROADMAP.md)

---

## English · Highlights from v1.3.0 through v1.6.0

**v1.6.0 is the last feature update for a while.** I have other commitments, so I’ll be shipping maintenance updates only for the time being. When feature work resumes, I plan to focus on compatibility and ecosystem projects. These projects can run independently or use Inquiry as their learning engine.

Try asking DSH to map your analysis questions and explain whether the difficulty you had reading quantifiers resurfaced when you studied uniform continuity.

- **v1.6.0 · Agent-curated Atlas.** The current DSH agent can group questions by intent, shorten titles and explain connections across sessions. Select either end of a teal link to inspect the reasoning. Toggle **Agent interpretation** to compare with the original records. Edits live in a new graph, JSON file and linked notes. Curation requires file access and Node.js. Reading the brief shares selected material with the session’s model provider. The export script also works locally without curation.
- **v1.5.2 · Topics and evidence.** Atlas uses object titles, refines topic groups and compares layouts for small graphs. Toggle tentative session links separately or show only grounds shared by multiple questions.
- **v1.5.1 · Explore the whole graph.** Search explanations, filter groups, inspect a neighborhood, trace a shortest path or follow a premise back to each use. Drag and pin nodes, pan, zoom, switch themes, copy local links and inspect details on mobile. Exported HTML stands alone offline.
- **v1.5.0 · Asking, reflection and ecosystem projects.** Turn a felt mismatch into an editable question while keeping the original words. Only the learner adopts the draft. Use `inquiry_review` across modes to compare open issues and trace shared or outdated grounds. The bundled Atlas exports a scoped graph, JSON and linked Markdown notes. dsh-Go gained a read-only review panel, editable continuation drafts and touch controls. Bridge tests used a simulator. Physical device verification remains open.
- **v1.4.0 · Lower overhead.** `inquiry_batch` saves related records atomically. Reflection uses shorter prompts, narrower lookups and fewer repeated reply indexes while retaining the schedule, model and source checks. Agent introductions and installation troubleshooting also improved.
- **v1.3.2 · Original replies.** Learning view renders Markdown, tables, code and TeX in AI replies, preserves the learner’s literal wording and falls back to plain text on older hosts.
- **v1.3.1 · Bilingual agent manual.** `inquiry_help` provides guidance on teaching, resuming, checking sources, correcting records, exporting notes and building ecosystem projects without opening a personal library.
- **v1.3.0 · English support.** English coverage expanded across the interface, teaching protocol, reflection, tools, commands and exports. Inquiry recognizes English resume and fresh-start requests, infers interdisciplinary tags and matches English tags case-insensitively while preserving original quotes and tags.

[Installation and usage](https://github.com/3xzn/dsh-inquiry/blob/main/README.md#install) · [Atlas guide](https://github.com/3xzn/dsh-inquiry/blob/v1.6.0/examples/atlas/README.md) · [Roadmap](https://github.com/3xzn/dsh-inquiry/blob/main/docs/ROADMAP.md)

The attached npm package includes Atlas. Use `SHA256SUMS` to verify the download.
