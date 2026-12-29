# 问学只读协议 v1

[English](LIBRARY.en.md)

问学 1.1.0 提供三种读取方式，共用同一份 SQLite 学习库和 JSON 数据模型。第三方可以只取一个主题、一个时间段或某个节点周围的关系，再自行选择 HTML、网络图或模型输入。协议版本与数据库内部版本分开。本地只读模块支持 schema v6 和正式 v7。DSH 正式写入入口使用 v7，旧库需先离线迁移副本。

## 三种入口

在 DSH 可调用工具的模式中，向 `inquiry_graph` 传入下列参数。工具返回 `text` 字段，内容为 JSON 字符串。

```json
{"kind":"question","domain":"数学","query":"复杂度","limit":20}
```

在同源 DSH 插件页面中，可按需加载相邻节点。下面的例子先取一组记录，再读取其中一条记录的邻居。

```js
async function graph(params) {
  const r = await fetch('/api/dsh-inquiry/v1/graph?' + new URLSearchParams(params),
    { credentials: 'same-origin', cache: 'no-store' })
  const data = await r.json()
  if (!r.ok || data.version !== 1) throw Error(data.error || '无法读取 v1 数据')
  return data
}
const first = await graph({ domain: '哲学', kind: 'question', limit: 20 })
if (first.nodes.length) {
  const nearby = await graph({ neighborOf: first.nodes[0].id })
  console.log(nearby.nodes.length)
}
```

可信本机程序可以使用 Node 24+，从已安装包中导入只读模块。调用方提供已有的 `learn.db` 路径。示例收齐分页结果，合并重复的边，绘制时只保留两端都在范围内的关系。

跨页导出可指定 `snapshot: true`，让所有查询读取打开时的同一份数据。收齐后立即关闭，再渲染或等待用户输入，避免长时间占用读事务影响 WAL 回收。刷新时重新打开。默认每次查询读取最新已提交内容。

```js
import { openLibrary } from 'dsh-inquiry/library'
const library = openLibrary(process.argv[2], { locale: 'zh', snapshot: true })
const nodes = new Map(), edges = new Map()
try {
  let offset = 0
  do {
    let edgeOffset = 0, page
    do {
      page = library.graph({ domain: '数学', limit: 100, offset, edgeOffset })
      for (const node of page.nodes) nodes.set(node.id, node)
      for (const edge of page.edges) {
        edges.set(JSON.stringify([edge.from,edge.to,edge.kind,edge.ref]),edge)
      }
      edgeOffset = page.nextEdgeOffset
    } while (edgeOffset !== null)
    offset = page.nextOffset
  } while (offset !== null)
} finally {
  library.close()
}
const links = [...edges.values()].filter(e => nodes.has(e.from) && nodes.has(e.to))
console.log(nodes.size, links.length)
```

## 查询和返回值

| 参数 | 语义 |
| --- | --- |
| `id` / `neighborOf` | 查指定节点，或查与指定节点直接相连的节点，双向查找 |
| `kind` | `question`、`answer`、`utterance`、`observation`、`totalization`、`source`、`line`、`ground`、`set`、`material` |
| `sessionId`、`object`、`setId` | 精确会话、精确对象、问题集成员。理解线沿用回答会话。无会话的根据等可按相邻关系取回 |
| `domain` / `primaryDomain` | 按完整标签名匹配任意标签或仅匹配主标签，英文字母忽略大小写 |
| `query` | 在单个节点的索引字段和标签中做子串检索。空格分隔的词需同时命中，最多 16 词。英文字母忽略大小写 |
| `from` / `to` | 毫秒时间戳，含起点，排除终点 |
| `detail` | 默认 `summary`，`full` 附加库内详细字段 `data`，使用数据库字段名 |
| `limit` / `offset` | 默认 25 个节点，范围 1 至 100。偏移从 0 开始 |
| `edgeOffset` | 当前节点页的相邻边偏移，默认 0，每次至多 500 条边 |

参数共同收窄结果，字符串最多 500 字符。HTTP 仅接收 GET，错误时检查 HTTP 状态及 `error`。节点按 `at` 降序、`id` 升序。返回 `{version:1,nodes,edges,nextOffset,nextEdgeOffset}`。下一偏移为 `null` 表示读完。切换节点页时重置边偏移。默认一次请求使用同一读事务，持续写入时不同请求可能看到不同快照，建议按编号去重并定期刷新。

节点提供 `id, kind, at, sessionId, object, status, label, domains, primaryDomain, recordedDomains, inferredDomains`。`label` 最长 180 字符。`recordedDomains` 保留原标签，`inferredDomains` 是按分支、别名和语境动态补出的标签。`domains` 合并两者，第一项用于归组。优先采用明确记录的主学科，其次按已知分支推导。例如代数复杂度可以从数学、计算机科学和计算复杂度查到。符号学可以独立出现，也可以在哲学语境中同时标记哲学。标签规则会随版本修订，稳定引用请使用节点编号。

边提供 `from, to, kind, note, ref`。`quoted_from` 指向原话，`follows` 指向被追问的记录，`answers` 指向问题，`explains` 和 `draws_from` 从理解线指向问题和回答，`uses` 指向根据，`cites` 指向来源，`supersedes` 指向旧版，`contains` 从问题集指向成员。线间关系沿用库中记录的类型。`ref` 可为线间关系编号、根据角色、集合位置或空串。边可以指向当前范围外的节点。按 `id` 另取另一端，遇到缺失或已删除的节点跳过。图保留修订历史，展示当前内容时可依据修订边和状态过滤。

## 原文与隐私

`GET /api/dsh-inquiry/v1/source?id=…` 接受理解线或事件编号。用理解线可同时定位双方。返回 `user`、`assistant`，各为 `null` 或含 `id, sessionId, text, match` 的对象。`id` 表示消息编号命中，`quote` 为会话内唯一引文，`paired` 为引文与回复编号共同命中，`candidate` 为同轮唯一候选。候选需要核对。顶层 `quote` 与 `summary` 提供库内摘录和摘要。原文依赖宿主保留会话和提供读取服务。只返回可见文本，排除工具调用和推理块。没有复制整段聊天或附件。

图读取接口没有任意 SQL、画像或文件路径字段，仍含个人学习内容。仅供可信本地客户端使用。资源路由沿用 DSH 宿主的访问控制，有身份信息时只允许 owner。其他同源插件可能读取这些数据。对外传输或交给外部模型前应先取得用户同意，渲染到网页时使用文本节点。

## 学习视图

`GET /api/dsh-inquiry/view?sessions=1&axis=topic&depth=index&compact=1` 提供页面数据，顶层 `domains` 列出可选标签。`query` 同时检索原话摘录、会话主题、对象、理解线、回答摘要、根据和关系备注，最多 300 字符。可加 `domain`、`k` 和 `offset`。`domain` 可重复传入多个标签，记录须同时包含全部所选标签，重复标签会去重；`view.scope.domains` 保留去重后的列表，`view.scope.domain` 仍提供合并后的展示字符串。先过滤再分页，`compact=1` 在主题索引里按问题编号折叠解释。地图固定返回 `axis=topic`，按主标签计数，每条理解线、未答或已答未建线的疑问只计一次。领域筛选仍匹配全部标签。检索不遍历完整 DSH 会话。视图目前仍会读取库内全部相关行，大库需要单独评估性能。

`parts=question,ground,connection,result` 供学习页面组合摘选，可取上述值的任意非空子集。服务端复用 `argument` 读法，在分页前排除不含任何所选内容的条目，按分组和疑问编号收拢附线，返回 `scope.parts`。客户端从条目及 `alternatives` 中显示所选字段。这个参数用于呈现，返回值仍可能包含其他字段。

## 实际例子

2026-12-22 的数学探索试跑把问学记录整理成 Obsidian 笔记，并另做了一个离线交互图谱：数据流、视图模型、布局与交互设计见 [EXAMPLE-graph.md](EXAMPLE-graph.md)，README 的「整理成自己的东西，或交给别的工具」一节有截图。那次试跑直接读取只读快照，没有经过本页的 HTTP 或 Node 模块；做可移植的工具时应从上面的入口取数。
