# 问学 · Atlas

**先试一次。** 在本地打开同目录的 [index.html](index.html)，保留旁边的 `viewer.js`。示例是七个虚构的调琴问题，离线可用。选“共用根据”，点“同一点的声压可以线性叠加”，查看哪些解释借用了它。返回同一问题，比较两种解释，看看第二种留下的缺口。“没有解释记录”也保留候选疑问。绿色是疑问，橙色是根据，编号可以回到问学查证。

**让 DSH Agent 做。** 可以直接说“请用问学自带的 examples/atlas，只导出我指定的问题集到新的本地文件夹。告诉我是否截断，保留旧版，不上传。”先确认范围和输出路径。在已安装的 dsh-inquiry 包目录运行以下命令，或者传入脚本的绝对路径。需要 Node ≥22.13，使用现有只读协议，无第三方依赖。

```sh
node examples/atlas/export.mjs --demo --out ./demo-01
node examples/atlas/export.mjs --db "/path/to/learn.db" --domain "声学" --out ./acoustics-01
node examples/atlas/export.mjs --db "/path/to/learn.db" --setId "SET_ID" --max 100 --out ./review-01
```

- 路径相对当前工作目录。用有写权限的父目录，输出文件夹必须尚不存在。重复生成换目录，保留批注。`--db` 指向已存在的 schema 6 库。不要把学习库或个人导出放进代码仓库。
- `--domain`、`--sessionId`、`--setId`、`--query` 共同限定疑问。省略则取最近问题，默认最多 60，`--max` 接受 1–300。截断时页面标“部分结果”。网页筛选只筛导航列表，图仍可探索整个导出。跨页时库可能变化，严格复现请用一致的备份副本。
- 只带所选疑问、相关理解线和引用的根据。包含摘录、来源、记录 ID 和关联说明，可能有敏感内容。共用回答或根据不会自动引入其他疑问。沿回答追问只标候选关联。库里存的原话可能涉及整条发言。分享前检查所有文件。
- `index.html` 可单独复制。`graph-data.json` 是示范项目的精简数据。`notes/Index.md` 和 `Q*.md` 可放入独立的 Obsidian 库。文件名只在这次导出内有效，跨快照以记录 ID 为准。手改笔记不回写问学。
- 开发者可替换 `export.mjs` 的 `collect(graph, scope, max)` 数据源或修改 `viewer.js` 的布局。`node test/library.mjs` 覆盖范围和隐私；`node test/atlas-browser.mjs` 需要与仓库浏览器测试相同的环境。

## English

Open the local `index.html` alongside `viewer.js`. The seven fictional tuning questions keep their original Chinese wording. Switch the interface to English, select **Shared grounds** and choose a premise. Inspect how different explanations use it, then revisit a question to compare the reasoning and open issues. Green cards are questions, amber cards are grounds.

Use Node 22.13+ from the plugin directory and the commands above. Append `--lang en` for English labels. Use `--demo` alone for synthetic input or point `--db` to an existing schema 6 database. Combine `--domain`, `--query`, `--sessionId` and `--setId` to select questions. Without filters you get the latest 60. Set `--max` from 1 to 300. A partial selection is marked. Use a consistent backup for reproducible paging.

Choose a new output folder under a writable parent for each run. The standalone HTML, compact JSON and Obsidian notes include excerpts, IDs, evidence, source references and relationship notes. Inspect before sharing. Other questions sharing an answer or ground are not pulled in. Following an answer can yield several candidate questions. Search filters the list only. No upload, original transcript lookup, annotation sync or write-back. Use a separate vault per snapshot and record IDs across exports.
