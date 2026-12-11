# 问学（dsh-inquiry）· 数据与行为

在 DSH 里新增一个与标准、创造并列的 Agent 预设 **问学**（显示名「求索模式」）。它为什么存在、主张什么，见 `docs/INTENT.md`；这里只写它怎么装、记什么、什么时候动。

## 内容表与理解线

- **画像**不是「他是个什么样的人」，而是「跟他一起学的时候我该怎么做」。判据只有一条：每条画像都要能改变形式。每条带情境与证据，可被他纠正，不评分、不分级。
- **形式案例**是「这个内容 + 这个人 + 这种形式 + 效果如何 + 什么条件」的案例，判据是必须绑定内容与结果，否则只是刻板印象。
- **事件**是学习过程的痕迹：发言（utterance）、疑问、回答、观察、总括、出处。疑问把原话与疑问本身分开；回答是源，不是理解本身。
- **疑问的来源**（`events.source_kind`，0.7.3）只有两种记录者能标的取值：`he_asked` 他确实在发问，`reconstructed` 从陈述里提炼；老数据迁移为 `unknown`。动作栏只认 `he_asked`；不因为一句话里有问号就建疑问，判据是他有没有一个答不上来的问题。
- **追问边**（`events.follows`，0.7.3）只对 `question` 有效，指向它接着的上一条 question 或 answer；只由记录者显式标，不自动推断——老数据没有边就标「未标追问」。
- **理解线**（`understandings`）是「疑问 → 根据 → 连接 → 结果」的单元。一段回答回答多个疑问，就建多条线；线可以开、可以对照、可以被取代（`supersedes`）或被收编（`subsumes`）。确认只由用户触发；agent 只能写 `proposed` / `open`。
- **根据**（`grounds`）一条一行，可复用，可单独反思；线通过 `understanding_grounds` 挂根据，`note` 记「这条根据在这条线里怎么用」。
- **线关系**（`line_links`）只存线之间的依赖、对照、细化、收编；两条线共用一条根据由 join 查出，不另存 `shared_ground` 链接。
- **问题集**（`question_sets` + `question_set_items`，0.7.3）是「选中的一组疑问」：只存 question id 与顺序，是索引不是层级；删集合不影响疑问，也不改变视图的默认排序。
- **资料**是文本的位置与边界：在哪、干什么用、可信到什么程度、有什么坑。记忆优先，不预置书单。

对象类型（`object_type`）与意向（`intent`）是自由文本，不设分类器；理解的要求由具体疑问承载，不按知识点 / idea / 数学能力 / 考试各设一套 schema 字段。

## 工具

**预设作用域（只有问学能写）**

- `inquiry_record`：写一条事件、画像、形式案例或资料。一次只记一件事。`question` 要自足，原话放 `quote`；一条发言多个疑问各记一条。`question` 必须标 `sourceKind`：`he_asked`（他确实在发问）或 `reconstructed`（从陈述里提炼，不进动作栏）；接着上一问/上一答时用 `follows` 指向上一条 question 或 answer，不接着问就不填。
- `inquiry_ground`：记一条可引用的根据，返回 id；同一条根据可挂多条线，反思一条根据用 `supersedes` 指向旧条。
- `inquiry_line`：`add` 建一条理解线（questionId + answerEventId + connection/result/open + grounds/links）；`link` 连两条线；`revise` 新建一条线并取代旧线，旧线内容不改。
- `inquiry_forget`：删一条记录（event / portrait / method / material / line / ground）；`kind=all` 时清空整个学习库，必须把 `confirm` 逐字写成 `DELETE-ALL`。删除不可撤销，返回删掉的 id 与行数；有替代关系的线/根据会拒绝删除。
- `inquiry_set`：问题集（`PD-0155=D`）。`create` / `add` / `read` / `list` / `remove`；集合只存 question id，是索引不是层级，删集合不删疑问。
- `inquiry_note`：把一份视图写成 `artifacts/` 里的 Markdown 正本（`PD-0159=A`）：生成时间、读法、范围、来源 id 与重建参数都在文件里。

**宿主全局（所有模式可见，只读，不注入）**

- `inquiry_portrait`：画像视图（边界、目标、最近状态、语言、自我描述、最近观察），可按主题过滤。
- `inquiry_methods`：形式案例，按内容关键词或领域。
- `inquiry_open`：分成四组：未答、旧回答未确认、新线未确认、旧未决文本；旧回答不进入「未答」。
- `inquiry_view`：使用层的视图模型。`axis` 取 time / qa / followup / topic（时间踪迹、问答对、追问链、主题），`depth` 取 map / index / argument / genesis（地图、索引、论证、发生），可再按领域、会话或问题集过滤，`k` 截断。`followup` 只沿显式的 `events.follows` 边建链，含未答的疑问；没有边的老数据标「未标追问」。输出的 Markdown 只是参考渲染：换查看器只换 `renderView`，`buildView` 的形状不变（`PD-0153=C`、`PD-0154=A`、`PD-0157=C`）。
- `inquiry_trace`：按对象、领域、链接或关键词取事件与理解线；`link` 也认 `ground_id` / `question_id` / `answer_event_id` / `from_line` / `to_line`。
- `inquiry_read`：按 id 读一条完整记录，`kind` 包含 event / portrait / method / material / line / ground。

其他模式里能读不能写：了解他的学习情况够用，不会污染学习记忆。

## 自动注入

进入问学的第一轮，用户消息之前会多出两块：

1. **画像**，直接给。它是学习的背景，不是规则；末尾写明「这些是关系里的判断，不是他的属性；说不对就改」。
2. **形式案例**，最多 5 条与当前话题相关的（库小时更少；没有匹配时给一条说明），每条一行（内容、形式、条件、结果）。开头写明「这些是过去的尝试，先判断当前情境与条件是否相同；相同可参考，不同就换；用完记下这次的结果」。

为什么不对称：画像是这个人的具体规定，可以直接给；形式案例是过去某次「内容＋形式＋条件」的统一，不构成可套用的普遍规则，只能当比较的案例。写成规则会被归到旧形式下；完全不注入又不知道自己试过什么。

第一轮之后不再自动注入；话题换到一个已有记录的领域时，补一次形式案例。需要时 agent 自己调只读工具。

系统提示里另有一节【语言契约】，由库里 active 的 `language` 画像拼成，每一步装配时都在；删掉或归档画像后，下一轮就不再出现。它不是会话流里的通知，不占消息行。

## 语言检查

只检查助手自己的输出，不检查用户的输入。检查挂在 `session/event` 的 `assistant/message` 上，因为 `agent/pre-step` 的 `decision.messages` 只有本步 claim 的用户消息，拿不到上一轮回复。只检查有文本、没有 tool-call 的最终回复；只认用户起的轮，子代理与插件任务轮（本插件反思/整理、meow-memory 反思）不查。**真实用户轮的判据是来源**：至少一条 user 消息的 `source.kind` 不是 `plugin:*`——meow 的反思任务同样是一条 user 消息，按文本猜会把它当成他的轮，它的回复会覆盖 `lastAssistantMessageId`，真实回复的失败行就再也注入不了。

三条软规则：

- `heading_latin`：ATX 标题去掉行内代码后，若含中文且不含拉丁字母，记一条事实。
- `terms_ascii`：行内代码里看起来像标识符、又含中文的片段（如 `foo_中文`）；纯中文术语（如 `根据`）不查。
- `english_repeat`：正文里连续 ≥8 个拉丁词、且没有中文的句子，若与上一轮助手文本里的同一句逐字相同，记一条事实。

不做正文 CJK 比例：技术回答里英文术语、代码、书名很多，比例阈值误报率高。检查结果写 `contract_checks`（`session_id` / `message_id` / `turn` / `rule` / `pass` / `detail`）。**每个真实用户轮**的 `pre-step` 都在用户消息前插入一行【本轮契约】：当前语言契约（有则带）、常驻的「外部事实先检索再断言」、以及上一轮未过的具体条目（同一条回复只念一次）。这是 v4 的设计；0.6.1 只做了失败后补一行，把强制降成了事后提醒。不阻断、不累计、不做 `3/5`、不给遵守率。

同一张表还记一条外部事实的软检查（`contract_kind = 'norm'`）：

- `search_first`：回答里出现链接、版本号（`API 34`、`Android 15`）或 2025 以后的年份，而这一轮一次检索工具都没调，记一条事实。检索工具按名字认（`web_search` / `advance_fetch` / `*search*` / `*fetch*`），`inquiry_*` 与 `memory_*` 不算外部检索。触发条件窄，只覆盖「看起来在讲会过期的外部事实」的回答。

## 动作栏

`client.js` 在 `conversation.chat.assistant-actions` 注册一个条目，拿到宿主的 `{ messageId }` 与 `sessionId`。它通过同源 `fetch` 调用宿主半边的路由，不注册成 agent 工具：确认是用户动作，agent 不能替他确认。

- **读写成两种路由**（0.6.4）：宿主 web server 的 resource 路由只放行 GET/HEAD（`serveResource` 先判 method，POST 直接 405，请求到不了处理器），所以读取走 resource（`GET /api/dsh-inquiry/action`），写入走 node handler 路由（`POST /api/dsh-inquiry/line`、`/message`）。0.6.2/0.6.3 把写也挂在 resource 上，真机上三个按钮全部显示「没有保存」——实际是 405 被客户端显示成了失败。写入路由另做同源检查：带 `Origin` 时必须与 `Host` 一致（桌面端转发后 `Origin` 被改写成宿主 origin）。
- **渲染闸门**（0.6.4）：组件先保持空，GET 成功（宿主确认这是问学会话）才渲染；404 表示别的模式，保持空；路由暂时不可用时保持未知，等 `dsh-inquiry:refresh` 再试。0.6.3 为了让按钮先出来去掉了闸门，标准模式也长出了按钮。
- **消息 → 线**：宿主在真实用户轮结束时把这一轮新写的 `answer` 事件绑到最终 assistant message id（`events.message_id`）；反思/整理轮创建的 answer 继承上一条真实回答的 id。动作栏用 `answer_event_id` 找到 `understandings` 行。
- **理解是线级**：每条线单独「理解 / 不理解」，写 `understandings.status = confirmed/rejected`；不做一键全部，也不默认已理解。没有线就不显示「理解与否」。
- **只认他自己的发问**（0.7.3）：动作栏只渲染 `question.source_kind = 'he_asked'` 的线；`reconstructed`（从陈述里提炼）与 `unknown`（老数据）留在库里与视图里，但不出现「理解与否」。疑问的判据不是问号，而是他有没有一个答不上来的问题。
- **认可是消息级**：`message_feedback` 一行一条，`accepted/rejected`；没有行＝中性。再点已选的那项回到中性。会话确认后这一对先渲染，线数据异步回来再补「理解与否」。
- **权限**：resource 路由只接受 `peer.principal.kind === 'owner'`（`readResource` 带 peer；桌面 HTTP 不带 peer，由同源检查兜住）；会话不在学习库里时返回 404。路由等 `webServer` 服务出现后再注册：桌面版把它挂在启动之后，`apply` 时一次性 `ctx.get('webServer')` 拿不到，路由就永远不会注册。
- **刷新**：折叠逻辑在任务轮出现时派发 `dsh-inquiry:refresh`，动作栏重新取一次，这样反思补写的线能出现在上一轮回答的动作栏里。
- **不加表**：确认只用 0.6.0 已建的 `message_feedback` 与 `understandings` 的 `status` 列；0.7.3 只给 `events` 加 `source_kind` 与 `follows`，确认路径本身没有新表。

## 使用层视图（0.7.0）

视图模型是纯函数：`memory.viewRows()` 一次取齐会话、疑问、回答映射、线（带疑问原文）、线的根据与线间关系、问题集与集合项；`view.js` 的 `buildView(rows, { axis, depth, domain, sessionId, setId, k })` 只做过滤、分轴、分档与截断，`renderView(view)` 是参考渲染。

- **四轴**（`PD-0157=C`）：`time` 按天分组、组内按时间倒序；`qa` 按回复分组（同一 message 的多条疑问在一起）；`followup` 沿 `events.follows` 建链（0.7.3 起；旧版按对象聚合），链内按层级排、未答的疑问也在链上，没有边的疑问单独标「未标追问」；`topic` 按第一个领域分组。
- **四档**（`PD-0154=A`）：`map` 只给领域与会话计数；`index` 每条线给疑问＋一句结果；`argument` 再加根据、连接与未决；`genesis` 再加原话、意向、对象类型、领域、线间关系与 id（line / answer / message）。
- **计数**：会话、线、根据、待确认、已理解、不理解、未决项、疑问、未答；追问轴另给链数。被取代（`superseded`）的线不进入视图，历史仍可用 `inquiry_read` 读。
- **问题集**（`PD-0155=D`）：`domain` 只是过滤标签，不是层级；问题集是「选中的一组疑问」，`setId` 只过滤，不改疑问、不删疑问。
- **参考查看器（0.7.1，0.7.2 修崩，0.7.3 加链与集合）**：`client.js` 在 `conversation.composer.dock` 注册 `dsh-inquiry-viewer`（session 作用域）。它先请求 `GET /api/dsh-inquiry/view?sessionId=…&scope=…&axis=…&depth=…&set=…`，宿主对非问学会话返回 404，客户端据此不显示；200 才出现「学习视图 · N」按钮。面板里换四轴/四档/本会话与全部会话，有问题集时多一行集合标签，画的是 `buildView` 的同一份模型。换档时新请求还没回来，`view` 仍是上一档的形状（地图的组没有 `entries`），所以 `view.depth` 与所选档不一致时只显示「载入中…」，entries 循环也容忍缺失数组。
- **笔记化**（`PD-0159=A`）：`inquiry_note` 用同一组参数重建 Markdown 到 `artifacts/`，文件里有生成时间、读法、范围、来源 id 与重建命令行。

## 学习协议（常驻系统提示）

只做三件事：

1. 给基本任务提示：你陪一个具体的人学；形式要适合这个人和这件事；学完记事件，有新认识记画像或形式案例；他要求删记录时用 `inquiry_forget`。
2. 讲清开放：路线可以提，但要标明是其中一条、可撤回；课程、等级、进度、考试都可以是他选的形式，接住它们，但不设成默认；别的学习插件提供这些时照常配合。
3. 讲清理解的判法：按这一轮的对象与他的意向裁定，不换算成等级或百分比；模式化的训练题可以当练习，但不拿它当判据；画像随新情况改；用他的词。

## 轮末反思与闲置整理

- **轮末反思**：默认每两个非琐碎真轮后、agent 转 idle 时，排一轮看这几轮缺什么，用 `inquiry_record` / `inquiry_ground` / `inquiry_line` 补记（`reflectEveryTurns`，默认 2）。补记判据随对象与意向：先判断这一轮的对象与他当时想要什么，再把每个疑问拆成线，根据逐条写、挂到线；不套评分表。子代理、一字回复（「好」「继续」这类）、距上次反思不到 60 秒时跳过；七个字的真问题不算琐碎。它不改写事件。起轮失败保留计数，下一轮再试。
- **手动命令**：`/inquiry-reflect` 立刻排一轮反思，`/inquiry-dream` 立刻排一轮整理；都可带一句重点。命令只在会话空闲时排入，已经在反思/整理中或当前轮没结束会直接报错。它们和自动路径走同一条任务轮，不直接写库。
- **闲置整理**：最后一次活动满三小时、且自上次整理后有新活动，才排一轮整理：重复出现的形式提升为形式案例、被新事件推翻的画像用 `supersedes` 取代、长期未答的疑问保持开着。峰时（9–12、14–18）顺延到窗口结束，不再加一个完整的三小时；真实用户轮一开始会取消待发的整理计时器。手动 `/inquiry-dream` 不受峰时与闲置限制。
- 两者都是插件来源的 `notice` 消息，带 `[dsh-inquiry-reflect]` / `[dsh-inquiry-dream]` 标记，摘要写「问学 · 学习反思（轮末）」等，手动触发加「（手动）」。
- 失败一律 fail-open：任务轮起不来，对话照常。

## 客户端折叠

`client.js` 把这两类任务轮在会话里折成一条状态行：按 `data-chat-turn` 归组，用一个属性选择器隐藏，点开才看正文。默认收起，展开后按钮变成「收起」。模型侧收到的文本不受影响。

认轮是难点：`agent.followup` 的消息被宿主建成 `turn-trigger`，不是 `context`；`data-context-summary` 只在 `context` 行。所以折叠要求同一轮同时满足：有 `turn-trigger` 行、没有 user/steering 行、助手最后一行以 `问学反思：` / `问学整理：` 开头（0.5.6 及以前的 `已补记` / `整理：` 仍兼容；单独的 `无需记忆` / `无需整理` 不认，meow-memory 的无操作反思也回「无需记忆」）。别的插件的 `turn-trigger` 不折。0.5.6 用错的 `data-slot` 容器，0.5.7 改用真实的 `div[data-chat-flow]`。

它依赖宿主会话流的标记（`div[data-chat-flow]`，父级通常是 `[data-conversation-scroll]`；`data-chat-turn`、`data-chat-flow-kind`）。流里可能有嵌套的 `div[data-chat-flow]`：`turn-process` 分组把助手回复放在分组正文里，所以 `rowsOf()` 扫全部后代，不只扫直接子节点。宿主 UI 重构会打断它；认不出轮就不折，不会误折别的消息。`test/fold-fixture.html` 用宿主的真实标记（`[data-chat-flow]` + `turn-trigger` + 助手回复 + 一个嵌套分组）在浏览器里跑同一个引擎。

## 和课程、等级、进度、考试类插件一起用

各记各的。它们的状态在它们的库里，本模式的内容表不复制。它们在 profile 根上注册的工具在本模式可见；只挂在别的预设里的工具不可见。装/卸插件回标准模式。

## 数据位置与删除

- 默认库：`$DSH_HOME/storages/dsh-inquiry/learn.db`（WAL 模式，schema v5，`user_version = 5`）。
- 学习产物默认放 `$DSH_HOME/storages/dsh-inquiry/artifacts`（协议里会把绝对路径写给 agent）。
- 配置 `homeDir` 可改库与产物的根目录；宿主半边与预设半边要一起改。
- v3/v4→v5 首次打开会自动迁移：先 `VACUUM INTO` 备份成 `learn.v<旧版本>-backup-<UTC>.db` 并校验，再在事务里加表/加列/回填 legacy 线，并把老疑问标 `source_kind = 'unknown'`；`sessions` 不改名。迁移失败回滚，库保持旧版本。v5 库不能回旧插件；回滚只能靠备份（线上 0.7.3 的备份是 `learn.v4-backup-2026-12-11T16-01-18-630Z.db`）。
- 语言检查写 `contract_checks`（0.6.1 起写）；`sessions.last_assistant_message_id` 在每次有文本的最终助手消息上更新，供检查行与动作栏定位。0.6.2 的动作栏写 `message_feedback` 与线状态，不加表。
- 单条删除走 `inquiry_forget`，会报出 id 与被清理的引用数；整个目录删掉等于清空（下次使用重建空库）。库是 WAL 模式，备份要连 `-wal`/`-shm` 一起拷。
- `answer` 不再强制 `answerTo`；给了 `answerTo` 必须指向存在的 `question`，只有 `answer` 可以带它。`message_id` 由宿主在提交时自动绑定，也可以显式传入；0.6.2 起动作栏按它找线。
- 删“纠正”会被拒绝：被取代的旧条会重新生效。删被取代的旧条时，指向它的 `supersedes` 会被清掉；删疑问时，回答的 `answer_to` 会被清掉。有线的疑问/回答、被线引用的发言不能直接删；不做级联删除。

## 边界

- **预设的插件列表是完整声明，不继承 standard**：DSH 升级后如果 `standard.patch.yml` 变了，需要同步 `cordis.patch.yml` 的 child 列表。`test/standard-drift.mjs` 会把漂移查出来（白名单里的 `tool-plugin-manager`、`tool-plugin-market` 是故意没抄的：本模式不做插件装卸，回标准模式）；找不到已装 DSH 时它打印 SKIP 并退出 0。
- **问学与标准模式是两套工具集**：在问学里装/卸插件请回标准模式。
- **不做软删除、不做回收站、不做导出**：删除就是删除；导出另议。
