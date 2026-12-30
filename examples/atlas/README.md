# 问学 · Atlas

### 在 DSH 里看当前学习记录

从「学习视图」选择会话、标签或关键词，在索引、论证或发生等列表中点「Atlas」。图只画当前页匹配的疑问、理解线和它们的根据。同一疑问折叠的多条解释可以逐条核对。筛选外的解释和共用该根据的其他疑问不会自动加入。只有统计的地图页请先切回索引。

选中疑问后，在图下方点「查看双方原文」。同一疑问有多条解释时先选理解线。找不到会话原件时会标明「仅存摘录」或「未定位」。点「刷新」按原条件重新读取，点「返回列表」继续筛选。刷新不会写回记录，也不会沿用上次选中的原文。独立导出的离线文件不连接宿主。

打开同目录的 [index.html](index.html)，保留旁边的 `atlas.css`、`map.js`、`sidebar.js` 和 `viewer.js`。内置示例用 21 个虚构疑问追踪一个调琴时听见的现象。整张图离线运行。

![调琴示例的全图与七个分组](../../docs/example-atlas.png)

### 三条可以自己走的路

1. **从听觉走到数学。** 点“忽强忽弱的双弦”，比较两条解释。指针比喻解释了什么，又漏掉了什么？选“只看相邻节点”看其他追问。点根据可以反查引用它的理解线，点“返回”回到疑问。
2. **从一个问题走到另一个。** 回到“双弦”选“从这里找路径”，按 `/` 输入“补零 十秒”，回车。沿着数拍、频谱看这两个问题如何相连。按当前可见连线双向寻找一条最短路径，保留原箭头。对照、候选关联和共用根据都不能单独证明因果或推理成立。
3. **从旧判断走到反例。** 开启根据层，点红色菱形“先前的判据”。再进“等一秒够吗”，看 0.2 Hz 怎样挑战旧判据。也可筛“共用根据”，逐条核对每处引用。

![保留关系方向的三步寻路](../../docs/example-atlas-route.png)

### 请当前 DSH Agent 来整理

直接说「把我的数学分析问题集做成 Atlas。按我想弄清的事情归组，找出跨会话的联系。每条线都说明两边的依据，不确定的地方也写出来。」Agent 可用 `inquiry_help` 的 `atlas` 章找到本机脚本和库路径。需要能读写文件并运行 Node 的 DSH 会话。只要普通快照时可以说“仅原样导出”。

Agent 读取摘要时，选定内容会进入当前会话和配置的模型服务。命令本身只在本地运行。原始快照、计划和成品都可能包含私人内容。

1. 按下文导出原版到新目录，或选一份已有的未编注快照。运行 `node examples/atlas/curate.mjs ./demo-01` 获取摘要。Q001 与 `notes/Q001.md` 对应，S1 等只标识快照内的会话。摘要有截断，关键联系回看笔记。
2. Agent 根据摘要写 `plan.json`。下例用于调琴演示，把 `snapshot` 换成实际值。只列改动，若只整理主题则用 `"links":[]`。禁止自环、重复已有关系或使用范围外编号。
3. 运行 `node examples/atlas/curate.mjs ./demo-01 --apply ./plan.json --out ./demo-edited`。点击青色连线的任一端查看说明。关闭“Agent 编注”恢复自动分组和线索。笔记和 JSON 的 `editorial` 也保留编注来源。修订时修改计划，从同一原版输出到新目录。旧计划不能直接套用到别的快照。

```json
{
  "snapshot": "COPY_FROM_BRIEF",
  "topics": {"Q011":"有限时间里的测量", "Q013":"有限时间里的测量"},
  "titles": {"Q013":"补零会延长观测吗？"},
  "links": [{"from":"Q011","to":"Q013","note":"一秒可能听不到一轮慢拍。把这一秒补零也没有听到后续振动。两问都要区分观测时间和处理方式。"}]
}
```

### 如何读图

- 示例按首个标签着色。个人导出优先用原记录的具体标签，在部分数学分析和算法主题中按对象关键词自动细分。可切回首个标签。完整标签仍可检索。点分组显隐，搜索和筛选在整个快照里找，通过结果可重新显示相应分组。空格分词，所有词都要匹配。
- 圆点越大，直接相邻的节点越多。问号表示候选或暂无解释。实线指向前问，虚线标理解线间的关系或修订，点线表示沿回答推回的候选关系。菱形表示根据。重复引用可合为一条线，详情保留每次引用。若没有跨疑问的关系，存在根据时会自动显示根据层。
- 紫色无箭头点线是**候选线索**，可单独关闭。只在导出范围内看同一会话。两小时内若语境提到先前的对象，优先连接该对象。否则只看范围内前一条，两小时内有承接提示或半小时内有共同原始标签才连线。中间可能跳过未导出的记录。候选会参与寻路，保存在 JSON 的 `hints`，不写入 `relations`、笔记双链或原库。
- 根据层可切换“仅共用根据”，只显示被至少两个不同疑问引用的根据。详情仍可查看其他根据。
- 局部图保留直接邻居，打开根据层后也显示共用根据的疑问。悬停读全名或关系，点击看解释、出处编号和未决处。复制链接可在同一台电脑重开对应节点，链接含本地路径。
- 拖动节点固定，双击释放。拖空白平移，滚轮或双指缩放，`0` 适应，`Esc` 关闭。手机从左上角打开导航。重置会释放全部固定位置。布局调整不写回文件。

**让 DSH Agent 做。** 可以直接说“请用问学自带的 examples/atlas，只导出我指定的问题集到新的本地文件夹。告诉我是否截断，保留旧版，不上传。”先确认范围和输出路径。在已安装的 dsh-inquiry 包目录运行以下命令，或者传入脚本的绝对路径。需要 Node ≥22.13，使用现有只读协议，无第三方依赖。

```sh
node examples/atlas/export.mjs --demo --out ./demo-01
node examples/atlas/export.mjs --db "/path/to/learn.db" --domain "声学" --out ./acoustics-01
node examples/atlas/export.mjs --db "/path/to/learn.db" --setId "SET_ID" --max 100 --out ./review-01
```

- 路径相对当前工作目录。用有写权限的父目录，输出文件夹必须尚不存在。重复生成换目录，保留批注。`--db` 指向已有的 v6 或正式 v7 库。不要把学习库或个人导出放进代码仓库。
- `--domain`、`--sessionId`、`--setId`、`--query` 共同限定疑问。省略则取最近问题，默认最多 60，`--max` 接受 1–300。截断时页面标“部分结果”。一次导出中的所有分页共用只读快照，导出途中写入的内容留到下次读取。
- 只带所选疑问、相关理解线和引用的根据。包含摘录、来源、记录 ID 和关联说明，可能有敏感内容。共用回答或根据不会自动引入其他疑问。沿回答追问只标候选关联。回答明确指向某一问时，只连到该问。该问在筛选范围外时不画这条边。没有明确指向时，才从当前范围内仍有效的理解线查找候选。库里存的原话可能涉及整条发言。分享前检查所有文件。
- `index.html` 可单独复制。`graph-data.json` 是示范项目的精简数据。`notes/Index.md` 和 `Q*.md` 可放入独立的 Obsidian 库。文件名只在这次导出内有效，跨快照以记录 ID 为准。手改笔记不回写问学。
- 开发者可替换 `export.mjs` 的 `collect(graph, scope, max)` 数据源或修改 `map.js` 的布局和 `viewer.js` 的筛选。`node test/library.mjs` 覆盖范围和隐私；`node test/atlas-browser.mjs` 需要与仓库浏览器测试相同的环境。

## English

**Open the current page in DSH.** In Learning view, filter the list and choose Atlas. Only matching questions, lines and their grounds appear. Switch from the summary map to Index first. Select a question and choose a line to see its original exchange below the graph. A missing original is identified as an excerpt or an unresolved record. Refresh reads the same filters again and clears the previous selection. Back to list keeps your filters. Standalone files stay offline.

**Ask DSH to curate the graph.** “Build an Atlas of this question set. Group by what I was trying to understand. Explain the evidence for each cross-session connection.” Use `inquiry_help` topic `atlas` for the installed paths. The agent needs local file and Node access. Reading the brief shares selected content with the current session and configured model service. The scripts make no model calls. Ask for a raw snapshot to skip interpretation.

Run `node examples/atlas/curate.mjs ./demo-01` on an unedited export. Each Q number corresponds to a note. S numbers, when available, distinguish sessions within this export. Check clipped items against their notes. Write the JSON plan shown above with the actual snapshot key. Include only changed topics and titles and justified links, or an empty links array. Run `node examples/atlas/curate.mjs ./demo-01 --apply ./plan.json --out ./demo-edited --lang en`. Toggle **Agent interpretation** for the original grouping. Inspect a teal link at either endpoint. Interpretations also appear in Markdown and JSON, separately from recorded relations. Revise from the same original into another new folder.

Open `index.html` alongside `atlas.css`, `map.js`, `sidebar.js` and `viewer.js`. The sample keeps the original Chinese wording of 21 fictional questions. Switch to English with **EN**.

- Pick **忽强忽弱的双弦** to compare two explanations. Select **Trace from here**, press `/`, search for **补零 十秒** and press Enter. Inspect the three steps. A shortest path can traverse visible edges both ways. The arrows keep their original direction. A route can include provisional associations and does not establish a proof.
- Personal exports prefer specific recorded tags and refine some mathematical analysis and algorithm topics using object keywords. Switch back to first tags for the original grouping. The sample uses first tags.
- Purple dots without arrows are optional hints. Within the selected questions of a session, look for an object mentioned in context within two hours. Otherwise suggest the previous selected question given a continuation cue within two hours or a shared recorded tag within 30 minutes. These links can skip excluded questions. They participate in routes and are stored in JSON `hints`, separate from recorded edges and Markdown backlinks. Use **Shared grounds only** to focus on premises cited by two or more distinct questions.
- Search matches all terms across the snapshot, including secondary tags. Larger circles have more neighbors. A question mark indicates a candidate or a question with no explanation. Solid arrows point to prior questions, dashes show line links or revisions and dots indicate candidates via a reply. An explicit reply target takes precedence, even when several questions use that reply. If the target is outside the selection, the edge is omitted. Only replies without an explicit target use visible, active lines as candidates.
- Enable **Grounds** and select a diamond to trace its uses. Try the red **先前的判据** and check the counterexample. The neighborhood includes shared grounds when enabled. Repeated uses may share one arrow. Details preserve each use. A snapshot with grounds and no cross-question edges starts with grounds visible.
- Drag to pin, double-click to release, drag the canvas to pan, scroll or pinch to zoom. Press `0` to fit and `Esc` to close. On small screens open the menu at top left. Copied links include the local path and node ID. Layout changes last only until reload.

Use Node 24+ from the plugin directory and the commands above. Append `--lang en` for English labels. Use `--demo` alone for synthetic input or point `--db` to an existing v6 or live v7 database. Combine `--domain`, `--query`, `--sessionId` and `--setId` to select questions. Without filters you get the latest 60. Set `--max` from 1 to 300. A partial selection is marked. All pages in an export share one read snapshot. Later writes appear on the next export.

Choose a new output folder under a writable parent for each run. The standalone HTML, compact JSON and Obsidian notes include excerpts, IDs, evidence, source references and relationship notes. Inspect before sharing. Other questions sharing an answer or ground are not pulled in. Following an answer can yield several candidate questions. No upload, original transcript lookup, annotation sync or write-back. Use a separate vault per snapshot and record IDs across exports.
