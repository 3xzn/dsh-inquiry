# DRAFT · Viewer redesign

> 状态：**草案（draft）**。未拍板。0.7.3 只落了 §4 的那条追问边（`events.follows`）、问题集与笔记；页面层与 spec 读法仍是草案，不进 README，不改代码。
> 日期：2026-12-11（系统时间）。
> 依据：2026-12-11 的讨论与用户四条决定。与本草案冲突时以 `INTENT.md` 为准；本草案只动使用层，不动数据层的库结构（除一条追问边）。

## 0 一句话

把「学习视图」从一组预设档位（四轴×四档）改成**由 spec 驱动的读取面**：数据层只存事实，方向与规模由读法参数决定，成果与引信是同一批数据的两种过滤。

## 1 定位

它属于**使用层**，是数据层的一个读取面，不是学习发生的地方。

- 数据层：`events`、`understandings`、`grounds`、`portrait`、`methods`。视图只读。
- 协议层：学习协议、注入、反思轮、记录工具。视图不参与。
- 使用层：`buildView` 视图模型、`inquiry_view/trace/open` 只读工具。**本草案只改这一层。**
- 承载：全屏面板（用户已定），不是对话内的小浮层。

按 `PD-0153=C`：核心只定数据形状，界面可替换；`ROADMAP.md` 的 Not planned 仍然有效——核心不拥有呈现。

## 2 现状与问题

用户 2026-12-11 的原话：现视图「相当累赘」，选项「不能改变太多信息的呈现」，「只是一些排列组合」，「本轮会话基本用不上，全部会话又会被信息塞爆」。

拆开是四个结构原因：

1. **单元单一**：四轴（时间/问答/追问/主题）只换分组键，四档（地图/索引/论证/发生）只换字段子集；信息单元始终是线，信息量不变。
2. **默认藏根据**：`client.js` 默认 `qa/index/session`，index 档每条只显示问、果、对象·状态；根据与连接要切到 argument 才出现。理解的定义要求三项同时在场。
3. **追问轴名不副实**：现按 `object` 聚合，不是追问链；schema 里也没有追问边（`question.sourceEvent` 只允许指向 utterance，link 没有追问种）。
4. **范围只有两档**：本会话太小、全部会话太大；没有「当前对象」这种中间范围，也没有聚合与下钻。

另外两处：视图滤掉 superseded，subsumes 的收编关系只在 genesis 档露出；`counts.openQuestions` 算出来但没有呈现。

## 3 目标

1. 两种读法共用数据层：**成果**（已形成的线）与**引信**（结构缺口、追问断点）都是过滤，不是两种存储。取用完全由上层决定。
2. 方向与规模可自由组合：方向＝从哪个单元出发；规模＝聚合到哪一层、给多少条、展开几层。
3. 默认范围用**当前对象**（最近一条疑问的 object），不用当前会话，也不用全库。
4. 结果先给聚合层，点开下钻；「全部会话」不会直接列出所有线。

## 4 数据层的最小改动

只加一条边（0.7.3 已落）：

- `events.follows TEXT`，只对 `question` 有效，指向上一问或上一答。
- **只由记录者显式标**（用户 2026-12-11 决定：不给界面手动连）。老数据没有边时标「未标追问」，不自动推断——库里实测过七次衔接五次分岔，猜路径会错。
- 迁移：schema v5（已随 0.7.3 上线）。老数据 `follows` 为空，不加密、不改写；老疑问另标 `source_kind = 'unknown'`。

其余「受阻」全部由现有字段组合：无根据（grounds 为空）、无连接（connection 空）、无结果（result 空）、未确认（status=proposed）、open 非空。不新增状态字段。

## 5 读法层

`spec` 四件套：

```text
spec = {
  unit:      question | line | ground | object | domain | session,
  aggregate: none | domain | object,
  filter:    { gap, domain, session, window, object },
  budget:    { limit, depth: summary | argument | genesis, expand: 0..2 }
}
```

- `buildView(rows, spec)` 仍是纯函数；换查看器只换 render，不动 buildView。
- 预设读法只是起点，不是唯一入口：

| 读法 | unit | filter | aggregate |
|---|---|---|---|
| 引信 | question | gap | object |
| 成果 | line | 已确认/有结果 | object 或 domain |
| 追问链 | question | 沿 follows | none（链本身是结构） |
| 根据台账 | ground | 无 | object |
| 领域地图 | domain | 无 | domain → object（图形，不用列表） |
| 会话 | session | 无 | none |

- 预算：默认 `limit=20`、`depth=summary`、`expand=0`；展开一层加一次请求，不一次拉全库。
- 规模控制不是「k 放大」，而是「先聚合、再下钻」。

## 6 页面层

- 全屏面板（用户已定）。三栏：左＝读法/范围/预算，中＝结果（按 aggregate 换形态），右＝选中项的根据与连接。
- 入口只保留一个按钮；打开全屏，关闭返回对话。
- 硬约束：DSH 插件页面必须是 slot 里的 React 组件；host 返回 HTML 塞 iframe 会丢主题、深浅与 locale。具体 slot 需实测（当前会话没有 `cordis_inspect_query`，未验证）。
- 主题用 `--dsw-alias-*`，不写死颜色；文案走 client locale。

## 7 与现有文档的关系

- `INTENT.md` 不改：本草案不碰「自由的学习是主」「无统一判据」「防封闭」三条。
- `DESIGN.md` §8（客户端 DOM 折叠）不受影响；本草案不新增折叠。
- `ROADMAP.md` 的 Not planned 仍成立：核心不拥有呈现；页面是替换面。
- 版本：候选 0.8；是否并入 0.7.3（问题集 + artifacts）待定。

## 8 阶段表

不排时间；每阶段只写前置、做什么、验收。

| 阶段 | 前置 | 做什么 | 验收（可观察） |
|---|---|---|---|
| 1 定 spec | 本草案通过 | 写类型与文档，不碰 UI | 同一批真实 rows 用六个读法跑出预期条目数 |
| 2 加追问边 | 定 follows 的指向规则 | schema v5 迁移＋兼容 | 老库迁移后 follows 为空；新记录能沿链走三层 |
| 3 改读法层 | spec 定稿 | `buildView` 改 spec 驱动 | 「全部会话」先聚合到 domain，条目数不超预算 |
| 4 全屏页面 | 实测可用 slot | slot 内页面＋下钻＋主题 | 真机打开、切读法、下钻一层、深浅两色正常 |
| 5 接 agent | 读法稳定 | `inquiry_view` 接 spec，返回摘要 | 一次教学轮里 agent 用摘要＋下钻，不塞全库 |

0.7.3 已落：阶段 2（追问边，`events.follows`，含未答疑问的链）、`setId` 这一种过滤参数、问题集与笔记导出。阶段 3 的 spec 四件套、阶段 4 的全屏页面、阶段 5 的摘要式下钻都还没做。

## 9 未定项

- 「受阻」三类（无根据、未确认、open 非空）合并成一种引信，还是分三类各排各的。
- ~~追问边进 0.7.3 还是单独 0.8。~~ 已定：进了 0.7.3。
- 默认范围用「当前对象」是否成立（需要一个「当前对象」的取法：最近一条疑问的 object）。
- 页面用哪个 slot（全屏 overlay vs 侧栏面板）——需实测。

## 10 开工前置

1. 用户拍板本草案（或指出要改的节）。
2. 一次真机 slot 实测，确认全屏承载可用。
3. schema v5 的迁移计划与回滚（备份 `learn.db`，先 dry-run）。已随 0.7.3 完成：`VACUUM INTO` 备份＋`integrity_check`，线上 v4 库已迁移。
4. ~~0.7.3 的范围重新排一次：三者只能挑两个。~~ 用户 2026-12-11 决定三者同版；已全部落在 0.7.3。
