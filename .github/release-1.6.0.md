## 问学 · 让当前 DSH Agent 整理 Atlas

可以直接说「把我学数学分析时的问题做成 Atlas。按我想弄清的事情归组，找出不同会话里反复出现的前提，说清为什么连线。」

- 当前 Agent 可以在限定范围内整理主题、短标题和跨会话关联。点击青色连线的端点查看理由，关闭“Agent 编注”对照原记录。
- 编注单独保存在新快照的离线图谱、JSON 和双链笔记中。原快照和学习库保持不变。需要能读写文件并运行 Node 的 DSH Agent。让 Agent 读取摘要时，内容会进入当前会话和所配置的模型服务。
- 这是现阶段计划中的最后一次核心功能更新。维护与修复继续，后续重点是其他项目的兼容和独立外挂、插件的开发。

[中文说明](https://github.com/3xzn/dsh-inquiry/blob/v1.6.0/README.zh-CN.md) · [Atlas 使用说明](https://github.com/3xzn/dsh-inquiry/blob/v1.6.0/examples/atlas/README.md)

## Inquiry · Agent-curated maps

Ask the current DSH agent to group questions by intent and explain connections across sessions. Inspect interpretations at either endpoint or turn the layer off. The graph, JSON and linked notes keep edits separate from the original snapshot and library. The agent needs Node and file access. Reading the brief sends selected material to the configured session provider.

This is the last planned core feature release for this phase. Maintenance continues, with development shifting to compatibility and companion apps and plugins.

The attached npm package includes Atlas. Verify it with the attached SHA256SUMS. [Installation and usage](https://github.com/3xzn/dsh-inquiry/blob/v1.6.0/README.md#install)
