<p align="center">
  <img src="icon.svg" width="88" height="88" alt="问学 (Inquiry) 图标">
</p>

<h1 align="center">问学 · Inquiry</h1>

<p align="center">
  <b>探索新时代的开放、个性化、多学科与领域自由交叉的人机交互学习范式</b><br>
  <sub>一个围绕「这个时代的人该怎么和 AI 一起学」做起的 DeepSeek Harness 学习模式</sub>
</p>

<p align="center">
  <a href="README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-README-2f6fb0?style=for-the-badge"></a>
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/English-README-8b98a5?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="许可证 MIT" src="https://img.shields.io/badge/license-MIT-2f6fb0">
<img alt="版本 0.7.3" src="https://img.shields.io/badge/version-0.7.3-2f6fb0">
  <img alt="DSH 0.2.2-rc.5 以上" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.2--rc.5-4a5568">
  <img alt="Node 22.13 以上" src="https://img.shields.io/badge/Node-%E2%89%A5%2022.13-4a5568">
<img alt="测试 438" src="https://img.shields.io/badge/tests-438-2f855a">
</p>

问学是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）上的一个 Agent 预设（显示名「求索模式」），加一个本地库。它记住这个人问过什么、怎么答的、还开着什么，让第二次会话能接续一段关系。课程、等级、进度、考试都可以是学习的一种形式，由他决定要不要；这个模式自己的库不复制这些状态。

## 为什么这样造

把教材搬进插件是省事的做法。教材的流程化、平均化，是印刷、课堂与考试这些现实条件下的权衡；知识与思想本身是网状关系，人的兴趣是在途中长出来的。问学不把教材当成默认的权威，也不拒绝教材：他要按一本书走，就可以按一本书走，只是这条路要由他选。

项目里有一句更直接的话：

> 在原先的教材时代我们确实都是一步一步学下来的，但是在如今还要在AI系统上复刻这一点那么这就是教学的不思进取！原先的教材的流程化、平均化的那些方面，是综合了各方面现实情况的设计。但是本身知识与知识、思想与思想间本身就是复杂、多元而开放的网状关系，而人们在学习的过程中同样也会自然地在路途中产生对各种不同方面的学习兴趣。AI时代的教学就是应当追求那种自由的让人们沉浸在各自的学识的旅途中，让他们自行地将学到的东西总体化下来并得到专属于他们自己的收获，而不是替他们去决定一个"教材"的权威——除非那是他们自己为了自己的旅途而向你要求的。

所以这个模式默认留下的是真正能把第二次会话接上的东西：这个人问过什么，哪些根据与连接把疑问答掉了，还开着什么，哪种形式在什么条件下有效。路线图、章节表、等级、进度条、考试，都可以由他带进来；模式不把它们设成默认，也不把它们挡在外面。

第二条线是对庸常理解的批评。多数系统把一切理解都当成概念理解，于是不得不再用定语去区分「理解的程度」「真正理解」。在这个项目看来，理解是「用根据与结果的连接解答疑问」这个发生过程；知识点与 idea 不是同一个对象的两个层级。对知识点的理解回答的是「它是什么、怎么证明、有哪些方法」；对 idea 的理解回答的是「它怎样生成、适用范围到哪里、为什么必要、能否推广」。后者不能靠接收结论得到：必须亲自生成过它、检索过它、在使用它时受阻过，并在受阻之后继续追问过它。把两者都说成「对知识点本身的理解」，才会产生那个虚假的层级。所以记疑问被解答的过程，不记刻度。

「学会了」没有统一判据。判据在对象内部：知识点用关于它的问题检验，idea 用发生、范围、必要性、能否推广能不能讲出来检验。对知识点，能回答关于它的问题就够了；对 idea，要看能不能讲出它的生成逻辑、适用范围、必要性、能否推广；对考试，要看这道题是不是与所学直接相关的真问题。模式化的训练题可以练，但不拿它当判据，也不套评分表。模式先判断这一轮的对象是什么、他要的是什么。

最该防的失败是封闭：某一种形式（课程、路线、等级）成了唯一的路，或者他没选过的形式变成了默认。防线在结构上：这个库没有路径、等级、进度这些字段，这类形式只能由他或另一个插件明确带进来；事件不可改写；协议要求提路线时标明它只是其中一条、可撤回。

完整蓝图在 [docs/INTENT.md](docs/INTENT.md)，它自己把论证与作者原话讲完；那份是正本，本文件是它的公开版。

## 记什么

一个本地 SQLite 库，内容表与理解线。它们是让上面那句话在工程上站得住的最小结构，不是项目的重心。

| 表 | 内容 |
|---|---|
| `events` | 一次教与学的统一：发言、疑问、回答、观察、总括、出处。回答是源，不是理解本身。 |
| `understandings` | 一条理解线：疑问 → 根据 → 连接 → 结果。一条发言多个疑问就多条线；线可以开、可以对照、可以被取代或被收编；确认只由用户触发。 |
| `grounds` | 一条根据一行，可复用；线通过 `understanding_grounds` 挂根据。反思一条根据＝新增一条并取代旧条，旧条不改。 |
| `line_links` | 线之间的关系：依赖、对照、细化、收编。两条线共用一条根据由 join 查出，不另存链接。 |
| `portrait` | 学习者画像，写成关系的具体规定而不是档案：`self`（他的原话）、`observation`（我的观察，带情境与证据）、`boundary`、`goal`、`state`、`language`。每条都必须能改变下一次怎么教。纠正时新增一条指向旧条，旧条不改。 |
| `methods` | 形式案例：内容、形式、条件、反应、结果。是案例，不是规则。 |
| `materials` | 资料在哪里、用途、可信度、坑。记忆优先，不预置书单。 |

`object_type` 与 `intent` 是自由文本；schema 不按知识点 / idea / 数学能力 / 考试分支。理解的要求由具体疑问承载。

## 怎么工作

**注入**：会话第一轮直接给画像（它是这段关系的背景），再给最多五条与当前话题匹配的形式案例（库小的时候更少；没有匹配时给一条说明），并标明它们是案例，先判断条件是否还成立。之后不再自动注入；话题切换时补一次案例。其他模式不注入，需要时自己调只读工具。

**语言契约**：库里 active 的 `language` 画像会拼成【语言契约】放进系统提示，每步都在；删掉或归档画像后，下一轮就不再出现。助手回复里若出现全中文标题、含中文的标识符，或与上一轮逐字重复的长英文句，检查会把事实写进 `contract_checks`，并在下一轮注入一行【契约检查】。它只报事实：不阻断、不累计、不评分；正文的英文比例不检查，避免技术回答误报。

**动作栏**：动作栏只出现在问学会话里（宿主路由对别的会话返回 404，客户端据此不渲染）。一条回复里有**他确实发问的那条线**（`source_kind = he_asked`）时，才多一个「理解与否」——点开是这条回复的线，逐条「理解 / 不理解」，不做一键全确认；从陈述里提炼的疑问（`reconstructed`）与老数据（`unknown`）留在库里、留在视图里，但不进动作栏。同一行还有消息级的「认可 / 不认可」，再点一次已选的那项回到中性。确认只由用户触发：客户端调用宿主半边的同源路由，agent 工具不能写 `confirmed` / `rejected`。读走 resource 路由（宿主只放行 GET/HEAD），写走 handler 路由（POST）——0.6.3 把写也挂在 resource 上，桌面宿主一律回 405，三个按钮就都显示「没有保存」。

**学习视图**：输入框下方有一个「学习视图 · N」按钮，只在问学会话出现（宿主对别的模式返回 404）。点开是这条会话的理解线：四轴（时间/问答/追问/主题）× 四档（地图/索引/论证/发生），可切「本会话 / 全部会话」，有问题集时多一行问题集标签。追问轴只读显式的 `follows` 边：一条疑问指向它接着的那一问或那一答，未答的疑问也留在链上；老数据没有边就标「未标追问」，不按对象猜。它和 `inquiry_view` 用同一套视图模型——换查看器不用改模型。
**反思**：默认每两个非琐碎真轮结束、Agent 转入闲置时，在同一会话排一轮任务，回顾这几轮，把教学轮漏记的疑问、根据与理解线补上（`reflectEveryTurns` 可改）。子代理、一字回复（「好」「继续」这类）、距上次反思不足 60 秒都跳过；七个字的真问题不算琐碎。它不改写事件。想要立刻反思，敲 `/inquiry-reflect`；它和自动反思走同一条任务轮，也可以带一句重点。

**整理**：闲置三小时、且自上次整理后有新活动，才排一轮；把重复出现且结果一致的形式提升为形式案例，把与新事件矛盾的画像用 `supersedes` 指向旧条。峰时（9–12、14–18）顺延到窗口结束，不再加一个完整的三小时。想要立刻整理，敲 `/inquiry-dream`；手动整理不受峰时与闲置限制。

**折叠**：客户端按 `turn-trigger` 行 + 助手固定的一行回复（`问学反思：…` / `问学整理：…`）认出任务轮，折成会话里的一条状态行，点开才看正文；0.5.6 及以前的 `已补记` / `整理：` 仍兼容，但单独的「无需记忆」/「无需整理」不再认——meow-memory 的无操作反思也说「无需记忆」。流容器用宿主真实的 `div[data-chat-flow]`（0.5.6 找的 `data-slot` 在真机上不存在，所以折叠从未运行）；宿主会把助手回复放进 `turn-process` 分组，分组正文是嵌套的 `div[data-chat-flow]`，0.5.7 连嵌套行一起扫。有 user/steering 行的轮、别的插件的 trigger 不折。模型侧收到的文本不变。

## 和别的学习插件一起用

课程、等级、进度、考试这类插件可以照常装、照常开。问学不接管它们的状态，也不要求关掉它们：它们管自己的课程、等级与成绩，这个模式管自己的学习事件。两边同时开着时，各记各的，互不复制。

有一条边界要说清：在问学里装卸插件要回标准模式，因为预设自己声明了一整套工具。这是工具集的边界，不是对别的插件的排斥。

## 工具

| 工具 | 作用域 | 用途 |
|---|---|---|
| `inquiry_record` | 仅本模式 | 写一条事件 / 画像 / 形式案例 / 资料；疑问要自足，原话放 `quote` |
| `inquiry_ground` | 仅本模式 | 写一条可复用的根据；反思时用 `supersedes` 取代旧根据 |
| `inquiry_line` | 仅本模式 | 建线、连线、或修订线（旧线保留） |
| `inquiry_forget` | 仅本模式 | 删一条记录（event / portrait / method / material / line / ground）；纠正条与被取代的条拒绝删除；引用会被清理 |
| `inquiry_set` | 仅本模式 | 问题集：建 / 加 / 读 / 列 / 删一组选中的疑问（只是索引，不是层级；删集合不删疑问） |
| `inquiry_note` | 仅本模式 | 把一份视图写成 `artifacts/` 里的 Markdown 笔记，带生成时间与来源 id；同一组参数可重建 |
| `inquiry_portrait` | 全局，只读 | 画像视图，可按主题；每条带主题标签 |
| `inquiry_methods` | 全局，只读 | 形式案例，按内容或领域 |
| `inquiry_open` | 全局，只读 | 四组：未答、旧回答未确认、新线未确认、旧未决文本 |
| `inquiry_view` | 全局，只读 | 视图模型：四轴（时间/问答/追问/主题）× 四档（地图/索引/论证/发生），可过滤领域、会话与问题集；参考渲染是 Markdown，可替换 |
| `inquiry_trace` | 全局，只读 | 按对象、领域、链接或关键词取事件与线；`link` 也认 ground / question / answer / line id |
| `inquiry_read` | 全局，只读 | 按 id 读一条完整记录（event / portrait / method / material / line / ground） |

只读工具在所有模式可见，别的会话不必切模式就能问「他是怎么学的」。写入只在预设作用域内。

## 语言

预设自己的界面——显示名、学习协议、反思与整理提示词、任务轮回复、工具描述——是**中文优先**。`locale/en.json` 只翻译插件卡片；英文 UI 不等于预设已经英文化。这是一个已知缺口，写在这里是为了不忘记：以后真要承诺英文产品面，改的是这一节，不只是 README 的译文。

## 安装

要求：DSH ≥ 0.2.3-alpha.4，Node ≥ 22.13（`node:sqlite` 从 22.13 起免 flag）。

`plugin_manager` 是给 agent 的工具，不是 shell 命令。桌面版从侧栏 **「插件」→「插件市场」** 安装；或者让 DSH 里的 agent 执行下面几条。下面写的是 agent 的工具调用，不是终端命令。

让 agent 执行：

```
plugin_manager install_bundle github:3xzn/dsh-inquiry
```

或指向本地目录：

```
plugin_manager install_bundle /绝对路径/dsh-inquiry
```

然后新建会话，选 **求索模式 / Inquiry**。没有额外依赖，记忆层只用 `node:sqlite`。

## 数据

- 库：`$DSH_HOME/storages/dsh-inquiry/learn.db`（SQLite、WAL、`user_version = 4`）。
- 产物：`$DSH_HOME/storages/dsh-inquiry/artifacts/`，模式被要求把值得长期留的东西写在这里。
- 库留在这台机器上，记的是他的原话与 agent 的回复。任何能访问这个目录的人都能读到它；它不加密。
- 插件本身不出网。会话仍会发给 DSH 配置的模型提供方，适用的是那家的保留政策。
- 删掉这个目录等于不可逆地清空学习记忆，下次使用时插件会重建一个空库；只删单条用 `inquiry_forget`，它会把删掉的 id 与被清理的引用数报出来。
- 库是 WAL 模式。备份要拷整个目录（含 `-wal`、`-shm`）；只拷 `learn.db` 可能丢掉最近的写入。

## 配置

两边都认 `homeDir`（默认 `$DSH_HOME/storages/dsh-inquiry`）。两行都设或都不设，它们各自打开同一个库。

预设这一半还认 `reflect`（默认开）、`reflectEveryTurns`（默认 2）、`dream`（默认开）、`reflectCooldownMs`（默认 60000）、`dreamIdleMs`（默认 10800000，三小时）、`avoidPeakHours`（默认开）。

## 手动命令

- `/inquiry-reflect`：立刻排一轮反思，补记这一轮与上次反思之间的缺口；可带一句重点。
- `/inquiry-dream`：立刻排一轮整理，只整理画像与形式案例；可带一句重点。

命令只在会话空闲时排入；已经在反思/整理中，或当前轮还没结束，会直接说排不进去。它们和自动反思/整理走同一条任务轮，不直接写库。

## 测试

```
npm test
```

不装依赖，纯 Node：`test/client-entry.mjs`（宿主到底会不会把客户端 bundle 发出来的接线：包名行、`./client` 导出、包根是宿主半边；动作栏与学习视图的会话闸门、只认 he_asked、追问链与问题集标签）、`test/contract.mjs`（语言检查的三条规则，纯函数）、`test/selfcheck.mjs`（记忆层，含契约读取、`contract_checks`、follows 边、问题集与笔记落盘）、`test/wirecheck.mjs`（预设半边对桩宿主，含语言检查、插件任务轮跳过、消息绑定、反思频率、疑问来源规则、问题集与笔记导出）、`test/actions.mjs`（动作栏路由：消息→线、线级确认、消息级认可、owner 校验、POST 写入的 handler 路由、视图数据入口与 set 过滤）、`test/views.mjs`（视图模型：四轴、四档、计数、过滤、截断、追问链与参考渲染）、`test/standard-drift.mjs`（预设的插件清单与每个插件包对照已装的 `standard.patch.yml` 与 `node_modules`；用 `DSH_INSTALL_DIR` 指向 DSH 安装目录或 `app.asar`，不设时打印 SKIP）。`test/fold-fixture.html` 用宿主的真实标记在浏览器里跑折叠逻辑：`div[data-chat-flow]`、`turn-trigger` 行、助手固定回复，并带一个 meow 无操作的反例。七个常跑套件全量 438 项（`node test/counts.mjs` 跑完并核对本页的徽章与这行数字，对不上就红；`test/standard-drift.mjs` 在本机装有 DSH 时另加 7 项）。

## 状态

0.7.3（2026-12-11）先对齐 DSH 0.2.3：`dsh-tool-office` 包改名为 `dsh-tool-document`，标准清单新增 `tool-cordis`；预设清单跟着改，漂移自检也从「比 id」升级为「比每个插件包存不存在」——0.7.2 只比 id，改名漏过去，整个求索模式在真机上起不来。再补疑问这一层：`source_kind` 让从陈述里提炼的疑问不进动作栏，`events.follows` 存显式追问边（不推断），问题集把一组疑问存成命名集合，`inquiry_note` 把视图写成 artifacts 里可重建的 Markdown 笔记。schema v5 是加列加表；线上 v4 库用 `VACUUM INTO` 备份后迁移，老疑问一律标 `unknown`。仓库仍是私有的，公开要等折叠与其余记忆功能再被用上几次之后。每个版本改了什么看 [CHANGELOG.md](CHANGELOG.md)，下一步看 [docs/ROADMAP.md](docs/ROADMAP.md)。

项目名改过三次：`dsh-teach`（教）→ `dsh-learning-memory`（学习记忆）→ `dsh-inquiry` / 问学。2026-12-05 只把 Agent 预设的显示名改成「求索模式」，项目名仍是问学。包名、预设 id、工具前缀与存储路径仍是 `dsh-inquiry` / `inquiry` / `inquiry_*`，没有跟着改；英文名仍是 Inquiry。没有兼容层，旧预设 id 下建立的会话升级后不能续用。

- [docs/INTENT.md](docs/INTENT.md) — 蓝图：主旨、取舍与没有统一判据的地方（正本）
- [docs/DESIGN.md](docs/DESIGN.md) — 内容表与理解线背后的实现取舍
- [docs/DETAIL.md](docs/DETAIL.md) — 数据模型、工具、排程、边界
- [docs/ROADMAP.md](docs/ROADMAP.md) — 下一步
- [docs/DEMO.md](docs/DEMO.md) — 脱敏的两会话演示：第二次首轮注入了什么、回答的起手式怎么变
- [CHANGELOG.md](CHANGELOG.md) — 每个版本改了什么
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)

## 参与

开 PR 前先读 [CONTRIBUTING.md](CONTRIBUTING.md)。蓝图是治理文件；bug、兼容性修复、测试与文档都欢迎。[SECURITY.md](SECURITY.md) 写本地库、删除与漏洞上报。

## 许可

MIT。图标是作者本人提供的参考图的 1:1 复刻（2026-12-05），随项目以同一许可授权。
