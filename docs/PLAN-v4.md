# 问学 v4 方案：发言、疑问、理解线与契约

> 状态：提案（proposed）；0.6.0 的数据层已按 `docs/PLAN-0.6.0.md` 实施，本文保留论证与后续阶段的设计来源。
> 日期：2026-12-09。
> 这份文件是自足的：它先给实证问题，再给模型、schema、工具、协议、迁移、测试与验收。
> 读它不需要任何会话记录、台账编号或本机路径。
>
> **实施修正（2026-12-09，评估后；0.6.2 再核）**：① `agent/pre-step` 的 `messages` 只有 user 消息，没有 assistant 消息；`message_id` 改在 `session/event` 的 `assistant/message` 提交时按本轮 `answer` 绑定，插件任务轮继承上一条真实回答。② 现版客户端 bundle 有 `host.call` builtin，但动作栏仍用宿主半边的同源 resource 路由：宿主半边全局装配一次，预设可能按会话装配，`webServer` 的重复 `(kind, path)` 会抛错。③ v3→v4 不能复用 v1 的 `sessions` rename；只 `ALTER`，不改名。以上以 `docs/PLAN-0.6.0.md`、`PLAN-0.6.1.md`、`PLAN-0.6.2.md` 为准。

## 0 范围

这份方案要解决三件事，它们看起来分开，结构上是同一件事：

1. **疑问被存成原话。** 一条发言里有三个疑问，`question` 却存整句；三个疑问共用一格，没有各自的根据。
2. **回答被存成理解。** 一段回答里写了“问题一/二/三”，数据库里却只有一条 `answer_to`；理解的多条线没有行可指，线与线的关系也没有行可指。
3. **约定只有首轮载体。** 语言约定是库里的一条 `language` 画像，只在第一轮注入；对话一长就淡出。

本方案把记录的单元往下压一层：发言是源，疑问是对象，**理解线**是理解的单元，**链接**是线之间的关系。v4 的数据层、协议层、语言契约与动作栏都按这一个模型改。

不在本方案内：查看器的完整 UI（第二阶段，只定义 `inquiry_view` 接口）、问题集/追问链/主题路径（后续）、`artifacts` 的 Markdown 笔记（后续）、通用契约表（先用 `language` 画像）。

## 1 为什么改：三个实证问题

### 1.1 疑问字段把原话当成了问题

v3 的 `events` 有 `question`、`quote` 两个字段，但写入说明是“疑问，尽量用他的原话”。模型照做了：它把整句原话放进 `question`，`quote` 再放一遍。库里的证据：

- 29 条 `question` 事件里，10 条的 `question` 与 `quote` 完全相同；
- 8 条含两个以上问号；
- 三问样本 `question` 与 `quote` 只差 `1. 2. 3.` 的编号，`grounds` 为空。

这不是模型偷懒，是字段说明让它把“原话”和“问题”当成一件事。原话是源，问题是读出来的对象；两者必须分开。

### 1.2 回答字段把一段文本当成了理解

同一段三问样本的回答，有一条 `answer_to`，但它的 `connection` 写成“问题一：……问题二：……问题三：……”，`grounds` 是一段 138 字的文本，`result` 是一段合并的结论。库里的证据：

- 28 条 `answer` 事件里，27 条有 `answer_to`，1 条没有目标；
- 3 条疑问未答；1 条疑问挂了 2 个回答；
- 51 条事件有非空 `grounds`，75 条有非空 `open`。

即使给回答加一张 `answer_questions` 链接表，也只能回答“这段回答提到了哪些问题”。它不能回答“每个问题的根据与结果怎么连接”，也不能回答“这些连接之间是什么关系”。理解是后者；回答文本只是承载它的场合。

### 1.3 语言约定只有首轮载体

库里有一条 `language` 画像，原话是：

> 标题与术语给英文即可，正文全中文；不要用英文句子复述已经说过的话，英文句子在他看来「很不伦不类」。

`buildInjection` 只在第一轮注入画像与形式案例；之后只在话题切换时补一次形式案例，其余时候返回 `null`。协议文本没有提这条语言约定。于是它只有第一轮这一个载体：开头在，越往后越淡。这不是“模型忘了”，是约定在生成点缺席。

全局指令里另有一套英文骨架/中文兜底的规则，但它和这条画像不完全相同：画像明确说“不要用英文句子复述”，而全局规则要求英文结论句。求索模式里画像更具体，**语言契约以画像为准**，不能把英文结论句当默认。

### 1.4 动作栏还没有写库的路

客户端有 `conversation.chat.assistant-actions` 这个 slot，ownerProps 是 `{ messageId }`；客户端也有包内 `host.call`。但 `host.js` 没有给客户端留方法，`answer` 事件也没有存 `message_id`。所以“理解了”按钮现在能挂上去，却找不到要确认的线。

### 1.5 文档与测试还钉在旧模型上

`ROADMAP.md` 还写着 viewer / Markdown export “Not planned”；`DETAIL.md` 与 `INTENT.md` 还写“四张表”；测试钉着 v3、五张表、两个预设工具。这些都要跟 v4 一起改。

## 2 模型：源、对象、线、根据、关系

### 2.1 五个词

- **发言（utterance）**：一次说话，一个时间点，一段逐字文本。用户的话、助手的回复、一次观察，都可以是发言。它是**源**，不可改。
- **疑问（question）**：从发言里读出来的、自足的一个问题。它是**对象**，可以被单独回答、单独确认、单独挂线。
- **理解线（understanding line）**：对一个疑问的一次“根据 → 连接 → 结果”的结构。它是**理解**，不是等级、不是进度、不是“理解到几成”。
- **根据（ground）**：支持一条线的一段理由、定义、前提、推导、证据或例子。它是独立行，可以复用。
- **链接（line link）**：两条理解线之间的关系。它是**关系**，不是文本里的一句“问题一/二/三”。

### 2.2 一次发言可以承载多个对象，一段回答可以承载多条线

- 一条发言 → N 条疑问；
- 一条发言/回答 → N 条理解线；
- 一个疑问 → N 条理解线（不同读法、不同尝试、不同方面）；
- 一条根据 → N 条理解线（他明确允许“一个根据可以用来解答多个问题”）；
- 一条线 → N 条链接。

回答文本是场合，理解线是对象。把回答当成理解的单位，和把发言当成问题的单位，是同一个错位。

### 2.3 一条线的最小结构

```text
question ──┬── ground 1 ─┐
           ├── ground 2 ─┼── connection ── result
           └── ground 3 ─┘
```

- `question_id`：它回答哪个疑问；
- `answer_event_id` + `span_start/end`：这条连接是从哪段回答读出来的；
- `connection`：根据与结果怎么接上；
- `result`：这个问题要的兑现（机制、证明、读法……）；
- `open`：这条线还开着什么；
- `status`：`proposed / open / confirmed / rejected / superseded`；
- `supersedes`：它替换了哪条旧线；
- `source`：`agent / user / legacy`。

一条线不是“层级”。同一个疑问可以有多条线；它们不是“理解程度”的不同档，而是不同的连接。线可以并存、可以对照、可以被更高的线收编。

### 2.4 线之间的五种关系

`line_links.kind` 是自由文本，推荐值只有五个：

- `depends_on`：B 的连接要用 A 的结果；A 是 B 的条件。
- `contrasts_with`：A 与 B 是互相竞争的读法；对称；不强制二选一，允许两边都开着。
- `refines`：B 给 A 加细节；A 仍有效。
- `subsumes`：B 把 A 收进一个更高阶的结果；A 作为环节被保留。这是总体化关系，不是层级。
- `other`：开放词，用 `note` 说清。

两个区分要写死：

- `supersedes`（线字段）是替换：旧线失效；
- `subsumes`（链接）是收编：旧线仍有效，只是被纳入更高阶的结果。

`shared ground` 不是一种链接。两条线共用一条根据，由 `understanding_grounds` 的 join 查出；不要再写一条重复的 `shared_ground` 行。已经存在的事实不复制。

### 2.5 状态与确认

- 线是确认的单位。用户点“理解了”，确认的是一条线，不是一条消息。
- 一条回答有三条线时，消息级按钮只是入口；点开要能逐线确认。默认不确认，一键全确认会制造假确认。
- 疑问的状态由线派生：有 active 的 `confirmed` 线才算“已确认”；只有 `proposed`/`open` 线仍是未决；没有线是未答。
- 没有分数、没有等级、没有“理解到几成”。`confirmed` 是一个事实，不是评分。

## 3 Schema v4

### 3.1 兼容策略

- 保留 v3 的 `events`、`portrait`、`methods`、`materials`、`sessions`。
- `events` 加列；新增 `understandings`、`grounds`、`understanding_grounds`、`line_links`、`contract_checks`。
- **不建 `answer_questions` 表。** 线的 `(answer_event_id, question_id)` 就是来源关系；链接表只存线之间的关系。
- `events.answer_to` 保留为 legacy 字段，不再作为新写入的必填项；新数据以线为准。
- v3 的旧 `grounds` 文本不拆；迁移只为“有 `answer_to` 且 `grounds` 非空”的 answer 建一条 legacy 根据行，挂到它的 legacy 线。旧 question/observation 的 `grounds` 文本留在事件里，标 legacy、不可寻址。

### 3.2 `events` 新增列

```sql
ALTER TABLE events ADD COLUMN source_event TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN quote_start INTEGER NOT NULL DEFAULT -1;
ALTER TABLE events ADD COLUMN quote_end INTEGER NOT NULL DEFAULT -1;
ALTER TABLE events ADD COLUMN needs_split INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN supersedes TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN message_id TEXT NOT NULL DEFAULT '';
```

- `source_event`：仅 `question` 用；指向承载原话的 `utterance` 事件。
- `quote_start/end`：仅 `question` 用；疑问在原话里的 span；`-1` 表示没有 span。
- `needs_split`：迁移标记；多问号疑问置 1，不自动拆。
- `needs_review`：迁移标记；`question == quote`、无目标回答等置 1。
- `supersedes`：仅 `question` 用；新疑问取代旧疑问时指向旧条；旧条不改。
- `message_id`：仅 `answer` 用；durable assistant message id，供动作栏定位。

`EVENT_KINDS` 增加 `utterance`；`source` 仍是“出处”，`totalization` 仍是总括，两者不混用。

### 3.3 `understandings`

```sql
CREATE TABLE IF NOT EXISTS understandings (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  answer_event_id TEXT NOT NULL DEFAULT '',
  span_start INTEGER NOT NULL DEFAULT -1,
  span_end INTEGER NOT NULL DEFAULT -1,
  connection TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  open TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'proposed',
  supersedes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'agent',
  legacy INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_under_question ON understandings(question_id);
CREATE INDEX IF NOT EXISTS idx_under_answer ON understandings(answer_event_id);
CREATE INDEX IF NOT EXISTS idx_under_status ON understandings(status);
```

- `question_id` 必须指向 `kind='question'` 的事件。
- `answer_event_id` 可指向 `kind` 为 `answer`、`utterance`、`totalization` 的事件；legacy 线允许空。
- `status` 只接受 `proposed|open|confirmed|rejected|superseded`。
- `connection`/`result` 在 `status=open` 时可以为空；其他状态至少一个非空。
- `supersedes` 指向另一条线；不允许自指；旧线在写入时标 `superseded`。
- `legacy=1`：迁移生成的粗线；不假装已按问题拆开。

### 3.4 `grounds`

```sql
CREATE TABLE IF NOT EXISTS grounds (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  legacy INTEGER NOT NULL DEFAULT 0,
  addressable INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_grounds_kind ON grounds(kind);
```

- `kind` 推荐：`definition|premise|derivation|evidence|example|other`；自由文本，不设固定分类表。
- `source`：文本位置、URL 或一句出处；不复制原文。
- `legacy=1, addressable=0`：旧事件里的整段根据文本；保留，不能被逐条指。

### 3.5 `understanding_grounds`

```sql
CREATE TABLE IF NOT EXISTS understanding_grounds (
  line_id TEXT NOT NULL,
  ground_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (line_id, ground_id)
);
CREATE INDEX IF NOT EXISTS idx_ug_ground ON understanding_grounds(ground_id);
```

- 一条线可以挂多条根据；一条根据可以挂多条线。
- `role` 推荐：`premise|definition|derivation|evidence|example|other`；自由文本。
- `note` 记录“这条根据在这条线里怎么用”，不是另一条根据。

### 3.6 `line_links`

```sql
CREATE TABLE IF NOT EXISTS line_links (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  from_line TEXT NOT NULL,
  to_line TEXT NOT NULL,
  kind TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'agent',
  UNIQUE (from_line, to_line, kind)
);
CREATE INDEX IF NOT EXISTS idx_ll_from ON line_links(from_line);
CREATE INDEX IF NOT EXISTS idx_ll_to ON line_links(to_line);
```

- `from_line`/`to_line` 必须存在且不相等。
- `kind` 自由文本，推荐五个值；不设固定 enum。
- `contrasts_with` 只存一条，查询时双向匹配；写入前查双向，反向视为同一条，避免存两条。
- 不硬性拒绝环。`depends_on`/`subsumes` 的环在查看器里给警告，交给用户判断；不在写入时替他把辩证法裁掉。

### 3.7 `contract_checks`

```sql
CREATE TABLE IF NOT EXISTS contract_checks (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  message_id TEXT NOT NULL DEFAULT '',
  turn INTEGER NOT NULL DEFAULT 0,
  contract_kind TEXT NOT NULL DEFAULT 'language',
  rule TEXT NOT NULL,
  pass INTEGER NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_contract_session ON contract_checks(session_id, at);
```

- 每一行是一条规则的检查结果；`pass` 为 0/1。
- `detail` 是短的人类可读事实（哪一条标题、哪个比例、哪句英文），不是分数。
- 这张表用于反馈与排查，不做遵守率、不做仪表盘。

### 3.8 `sessions` 新增列

```sql
ALTER TABLE sessions ADD COLUMN last_assistant_message_id TEXT NOT NULL DEFAULT '';
```

- 动作栏需要把“这条消息”映射到“它的回答事件/线”；`pre-step` 记住最后一条 assistant 消息 id，`inquiry_record` 写 answer 时带上。

### 3.9 不变量

1. 发言的 `quote` 逐字；疑问的 `question` 自足；疑问的 `quote` 只是源 span。
2. 一条疑问一行；多问号发言先拆，不把整句塞进 `question`。
3. answer 事件是源；`answer_to` 可有可无；线才是理解。
4. 每条线的 `question_id` 必须指向真疑问；`answer_event_id` 必须指向真源；`connection`/`result` 与 `status` 一致。
5. 根据行可复用；线的根据通过 join 表；不把多段根据塞进一个字段。
6. 链接两端都存在；不自指；同向同 kind 不重复；`shared_ground` 不写成链接。
7. 确认只由用户触发；agent 只能建 `proposed`/`open` 线，不能写 `confirmed`/`rejected`。
8. 没有分数、等级、进度、掌握度字段。

## 4 工具与协议

### 4.1 `inquiry_record`

保留 `kind = event | portrait | method | material`；事件层变化：

- `eventKind` 增加 `utterance`；其余 `question / answer / observation / totalization / source` 不变。
- `question` 的说明改成：“仅 event 且 eventKind=question：**一个自足的疑问**。原话放 `quote`；一条发言有多个疑问时，每个疑问各记一条，不要用整句原话。”
- 新增 `sourceEvent`：这条疑问从哪条 `utterance` 读出。省略且给了 `quote` 时，工具先建一条 `utterance`，再建 `question`，返回 `sourceEvent`；给了 `sourceEvent` 时校验它存在且是 `utterance`。
- 新增 `quoteStart` / `quoteEnd`：疑问在原话里的 span；可省略。
- `answer` 不再要求 `answerTo`；`answerTo` 只用于兼容旧数据，给了就校验。
- 新增 `messageId`：仅 answer；省略时用本会话 `last_assistant_message_id`。
- `answer` 的 `grounds`/`connection`/`result` 只作源文本/legacy；结构化内容走 `inquiry_ground` + `inquiry_line`。

返回增加 `sourceEvent` 与 `messageId`，方便下一步接线。

### 4.2 `inquiry_ground`（新，预设作用域）

参数：`kind`、`content`、`source`。返回 `{ ok, id }`。

- 一条根据一行；`content` 必填；`source` 可空。
- 同一个根据要复用时，把返回的 id 传给多条线；不要为每条线复制一段。
- 旧 `grounds` 文本不通过这个工具重写；它们留在事件里，标 legacy。

### 4.3 `inquiry_line`（新，预设作用域）

一个工具，三个动作：

**`action = add`**

- `questionId`（必填，指向 question 事件）
- `answerEventId`（必填，指向 answer/utterance/totalization）
- `connection`、`result`、`open`
- `spanStart`、`spanEnd`（可空）
- `grounds`：数组，元素 `{ id, role?, note? }`；id 来自 `inquiry_ground`
- `links`：数组，元素 `{ toLineId, kind, note? }`；目标线必须已存在
- `note`、`status`（只允许 `proposed` 或 `open`）

**`action = link`**

- `fromLine`、`toLine`、`kind`、`note`
- 校验两端存在、不相等、同向同 kind 不重复；`contrasts_with` 反向也视为重复

**`action = revise`**

- `lineId`（旧线）+ 新线的字段
- 新建一条线，`supersedes` 指向旧线；旧线标 `superseded`；旧线不改内容
- `refines` 与 `revise` 不同：`refines` 是新线用链接补细节，旧线仍有效；`revise` 是替换

工具不提供 `confirmed`/`rejected`；这两个状态只由 UI/命令写入。

### 4.4 `inquiry_forget`

`kind` 增加 `line`、`ground`；`all` 清空新表。

- 删线：先清 `understanding_grounds` 与两端 `line_links`；若这条线是某条新线的 `supersedes` 目标，先拒绝（删掉会让新线的替代关系悬空），或先处理新线。
- 删根据：清 `understanding_grounds` 里的引用，返回清理数；线可以暂时没有根据，但 `connection`/`result` 还在。
- 删疑问：有任一线时拒绝（包括 superseded），要求先删线；没有线时才删。
- 删回答：有任一线时拒绝（包括 superseded）。
- 删发言：有疑问指向它时拒绝。
- 不做级联删除；每次返回删掉的 id 与清理的引用数。

### 4.5 只读工具

- `inquiry_open`：改成“看线”。返回：没有 active `confirmed` 线的疑问；`status=open` 或 `open` 非空的线；非 question 事件的 `open` 文本。旧的 `answer_to` 只作 fallback。
- `inquiry_trace`：事件行 + 线行；按 `link` 查时覆盖 `answer_to`、`method_ref`、`links`、`portrait_refs`、`question_id`、`answer_event_id`、`from_line`、`to_line`。
- `inquiry_read`：`kind` 增加 `line`；描述里带 question、answer、grounds、links、status。
- `inquiry_view`（第二阶段）：返回 view-model，供查看器/其他插件使用；只读。

### 4.6 协议文本

新增段落（实现时并入 `protocolText`）：

1. 发言、疑问、理解线三件事分开：原话是源，疑问是读出来的对象，线是“根据 → 连接 → 结果”的单元。
2. 一条发言有多个疑问，拆成多条 question；不要用一整句原话当 question。
3. 一段回答回答多个疑问，就建多条线；每条线有自己的根据、连接、结果。不要用一段散文代替三条线。
4. 根据用 `inquiry_ground` 逐条记；复用就传 id；不要把多段根据塞进一个 `grounds` 字段。
5. 线之间的关系用 `inquiry_line action=link` 记：依赖、对照、细化、收编；`supersedes` 与 `subsumes` 不是一回事。
6. 线可以多条、可以开、可以对照；没有“理解到几成”。
7. 每轮会收到语言契约与上一轮的检查结果；按契约写。

### 4.7 反思与整理

- 轮末反思：先补发言/疑问，再补回答，再为每个疑问建线，再建线之间的链接；不要只写一条 answer 事件。如果这一轮没有形成连接，就建 `open` 线，不编。
- 整理：只动画像与形式案例；不新建线、不改线、不改事件。缺少的线由反思轮补；整理轮不做解释性重建。

## 5 语言契约的载体

### 5.1 契约来源

- 契约是库里 active 的 `language` 画像。没有 `language` 画像就不启用。
- 画像原话优先；多条 `language` 画像按时间拼接，最新的放最后。
- 契约内容不写死在代码里；代码只提供检查谓词。

### 5.2 逐轮注入

> **0.6.1 实测后修订（2026-12-10）**：宿主 `agent/pre-step` 的 `decision.messages` 只有本步 claim 的 user 消息，拿不到上一轮回复；契约改为动态 system prompt section，检查改在 `session/event` 的 `assistant/message` 上。最终实现见 `PLAN-0.6.1.md` §3–§4。下面 §5.2–§5.4 保留为当时的方案记录，不再照此施工。

`agent/pre-step` 在最后一条用户消息之前插入一个 plugin notice：

```text
[语言契约] 标题与术语用英文，正文全中文；不要用英文句子复述。
[语言检查] 上一轮 heading_language 通过；no_english_sentence 未通过（1 处）。
```

- 契约行每轮都在；检查行只在有失败时出现，避免噪音。
- 检查行是事实，不是训话；不写“你应该”“请改正”。
- 首轮仍然注入完整画像；逐轮行是压缩版，不重复整份画像。

### 5.3 确定性检查

纯函数 `checkReply(text, contract)`，不调用 LLM：

- `heading_language`：Markdown 标题（ATX `#`）必须含拉丁字母；CJK 字符数为 0（允许标题里的行内代码/专名，先剥掉行内代码再判）。
- `body_language`：剥掉代码块、行内代码、标题、链接、引用块与用户原话后，正文的 CJK 字符占比不低于阈值（默认 0.5；可配置）。
- `no_english_sentence`：正文段落里连续拉丁词 ≥ 8 且该句无 CJK，判失败；报告最长的一段。这是启发式，不是语义判断。
- `terms_ascii`：行内代码里的标识符必须是 ASCII；含 CJK 判失败。

阈值与规则名写进契约对象；默认值可被配置覆盖。检查只报告事实：哪条标题、哪个比例、哪句英文；不评分、不给遵守率。

### 5.4 反馈与升级

- 第一次失败：下一轮注入一行检查结果。
- 同一会话五轮里三次失败：契约行前加 `[契约偏离 3/5]`，仍然只报事实。
- 检查结果写入 `contract_checks`，供排查；客户端不展示遵守率。
- 检查有**一轮延迟**：在下一轮 `pre-step` 检查上一轮回复。这是现有挂点能稳定拿到回复文本的位置；不为了“实时”去改宿主。

### 5.5 边界

- 只绑助手自己的输出；不绑用户的输入、语言、节奏、学习路径。
- 契约可撤：把 `language` 画像标 archived 或删除，下一轮就不再注入。
- 没有契约就不启用；不把任何一种格式当成默认的正确。
- 检查落在产物上，不落在“我已经注意了”这句话上。

## 6 动作栏与逐线确认

### 6.1 `message_id`

- `agent/pre-step` 从 `decision.messages` 找最后一条 assistant 消息，记下 durable message id，写入 `sessions.last_assistant_message_id`。
- `inquiry_record` 写 `answer` 时把它写进 `events.message_id`。
- 动作栏的 `messageId` 先找到 answer 事件，再找它的线。
- 旧消息没有 `message_id`：不显示按钮；查看器里仍可确认。

### 6.2 slot 与 host 方法

- 客户端注册 `conversation.chat.assistant-actions`，id 用 `dsh-inquiry-understood`，order 放在现有两项之后。
- 组件收到 `{ messageId }`；通过包内 `host.call` 调：
  - `linesForMessage(messageId)` → `{ lines: [{ id, question, status, connectionPreview }] }`
  - `confirmLine(lineId)` → `{ ok, line }`
- host 方法只由客户端调用，不注册成 agent 工具：确认是用户动作，agent 不能替他确认。
- 如果当前 DSH 的包内 RPC 注册方式不可用，退化为 session command `/understood <line-id>`，UI 与命令调用同一个 host 函数。
- host 方法校验：消息属于当前会话；线属于该消息的 answer 事件；线不是 `superseded`。

### 6.3 交互

- 一条线：按钮“理解了”，点击确认这一条。
- 多条线：按钮打开一个小列表，每条显示问题与连接摘要；逐条确认；默认不选。
- 已确认：按钮变“已理解”；再次点击不重复写。
- 没有线：不渲染按钮。
- 语言检查的失败提示不放在动作栏；它走逐轮注入，避免把确认按钮变成纠错按钮。

### 6.4 不自动确认

- 不做“一键全部理解”；不做“默认已理解”。
- 线仍是 `proposed`/`open` 时，疑问仍是未决；只有用户确认的线才算 `confirmed`。
- 这是 v3 “默认仍未理解”的延续。

## 7 迁移 v3 → v4

### 7.1 备份

- 用 SQLite 的 `VACUUM INTO` 生成自洽快照；不要只拷 `learn.db`（WAL 会丢数据）。
- 备份文件命名 `learn.v3-backup-<UTC 时间戳>.db`，放在库同目录或用户指定目录。
- 备份后 `PRAGMA integrity_check`；备份能独立打开。
- 迁移前确认 DSH 空闲或没有写入；备份文件只读校验。

### 7.2 dry-run

- 在临时目录用备份文件跑迁移；不要直接对 live 库跑。
- 迁移后跑全量校验（见 7.6）；再跑一遍三问样本的手工拆分（见 7.5）；把结果给作者看。
- dry-run 通过后，才对 live 库执行同一条迁移；执行前再备份一次。

### 7.3 回填

1. 建新表、加列；`PRAGMA user_version` 先不动。
2. 对每个 question 事件：
   - `question` 里 `？`/`?` ≥ 2 → `needs_split=1`；
   - `question == quote` → `needs_review=1`；
   - 不自动拆、不改 `question`、不改 `quote`。
3. 对每个 `answer` 且 `answer_to` 非空：
   - 建一条 legacy 线：`question_id=answer_to`、`answer_event_id=answer.id`、`connection=answer.connection`、`result=answer.result`、`status='proposed'`、`source='legacy'`、`legacy=1`；
   - 如果 answer 的 `grounds` 非空：建一条 legacy 根据（`legacy=1, addressable=0`），挂到这条线；
   - `answer_to` 保留，作为旧字段。
4. 无 `answer_to` 的 answer：`needs_review=1`，不建线。
5. 旧 question/observation 的 `grounds` 文本留在事件里；不建根据行，不假装可寻址。
6. 旧 `open` 文本留在事件里；legacy 线的 `open` 为空；`inquiry_open` 同时读事件 `open` 与线 `open`。
7. `PRAGMA user_version = 4`；提交事务。

### 7.4 标记清单

迁移输出一份可复盘的清单：

- `needs_split` 的 question id 与原文；
- `needs_review` 的 question id（`question==quote`）；
- 无 `answer_to` 的 answer id；
- 有 `answer_to` 但 `answer_to` 指向不存在的 question 的 answer（理论上不该有）；
- 旧 `grounds` 被提升为 legacy 根据的 answer id；
- 被保留为事件文本的旧 `grounds` 事件 id。

### 7.5 三问样本的手工拆分（只在 dry-run）

样本（库里的原话）：

- 原话：`1. “依赖关系只有量词能表达”又是为什么？2. “可反驳性由量词承载”又是为什么？3. 这些符号具体的阅读规则又是什么？`
- 回答：一条，`connection` 写成“问题一/二/三”，`grounds` 一段。

拆分步骤：

1. 建一条 `utterance`，`quote` 是原话。
2. 建三条 `question`：
   - Q1 `为什么说依赖关系只有量词能表达？`
   - Q2 `为什么说可反驳性由量词承载？`
   - Q3 `这些符号的阅读规则是什么？`
   每条 `source_event` 指 utterance，`quote_start/end` 指原话 span；原 question 标为被三条取代（`supersedes` 或迁移清单里注明）。
3. 建/复用三条根据：
   - G1 依赖＝能否写成函数；谓词说关系、量词说范围与依赖。
   - G2 否定＝逐层翻转量词＝构造反例。
   - G3 作用域读法：从左到右先量词后谓词，括号是作用域边界，否定从最外层翻。
4. 建三条线：
   - L1（Q1）：G1 → C1 → R1。
   - L2（Q2）：G1（共用）＋ G2 → C2 → R2。
   - L3（Q3）：G3 → C3 → R3。
   每条线的 `answer_event_id` 是原回答，`span` 指“问题一/二/三”对应段落。
5. 建链接：L2 `depends_on` L1；L3 `depends_on` L1、L2。
6. 原粗线保留为 legacy，三条新线用 `refines` 指向它；如果原线被判定为错，用 `supersedes`。
7. G1 被 L1/L2 共用，由 `understanding_grounds` 查出；不写 `shared_ground` 链接。

这不是自动迁移；它是 dry-run 的验收样本。live 迁移只打标，不拆。

### 7.6 验证

- `PRAGMA integrity_check` = ok；`user_version = 4`。
- 事件数、疑问数、回答数、画像数、形式案例数、资料数、会话数：迁移前后一致。
- 新线数 = 有 `answer_to` 的 answer 数（legacy 粗线）；无目标 answer 不建线。
- 新根据数 = 有 `answer_to` 且 `grounds` 非空的 answer 数；其余旧 `grounds` 仍在事件里。
- 无悬挂：`understandings.question_id`、`answer_event_id`、`line_links.from/to`、`understanding_grounds.line/ground` 全部能查到。
- legacy 线 `legacy=1`；legacy 根据 `addressable=0`；没有把旧粗线伪装成已拆。
- 备份文件存在、能独立打开；dry-run 目录可删除。

### 7.7 回滚

- 停 DSH（或确保没有连接）。
- 把当前 `learn.db`、`learn.db-wal`、`learn.db-shm` 移到 `failed-v4-<时间戳>/`。
- 把迁移前的 `VACUUM INTO` 备份复制为 `learn.db`（备份是自洽的，不带 WAL）。
- 启动，`PRAGMA integrity_check`；确认 `user_version=3`、旧数据可读。
- 不删失败目录；保留给复盘。

## 8 测试

### 8.1 `test/selfcheck.mjs`

- 版本 4；表数更新（events/portrait/methods/materials/sessions/understandings/grounds/understanding_grounds/line_links/contract_checks）。
- 一条 utterance + 三条 question：三条 `source_event` 指向同一条；`question` 各自自足；原话只在 utterance。
- 一条 answer + 三条线：每条线自己的 `connection`/`result`/`grounds`；G1 被两条线共用；`line_links` 两条 `depends_on`；确认 L1 后 L2/L3 仍未确认。
- `openQuestions`：没有 confirmed 线的疑问在列；`status=open` 的线在列；已答但仍有 open 的 question 不再被漏。
- 删除：删线清 join/links；删根据清 join；删有线的疑问/回答被拒；`all` 清空新表。
- 迁移：v3 fixture → v4；计数、legacy 标记、无悬挂；`user_version=4`。
- 旧 `answer_to` 回填一条 legacy 线；没有 `answer_questions` 表。

### 8.2 `test/wirecheck.mjs`

- 预设工具数从 2 变 4（record/forget/ground/line）；schema 形态。
- `inquiry_record` 的 `eventKind` 含 `utterance`；`question` 说明含“一个自足的疑问”；`answer` 不再要求 `answerTo`。
- `inquiry_line` 的三种 action；agent 不能写 `confirmed`。
- 协议文本含“发言/疑问/理解线”“一条发言多个疑问要拆”“回答多个疑问建多条线”“依据逐条记”。
- `pre-step` 注入：首轮画像 + 每轮语言契约；检查失败行只在失败时出现。
- 轮末反思提示含建线/建链接；整理提示不建线。

### 8.3 `test/contract-check.mjs`（新）

- 纯函数；固定字符串：
  - 英文标题 + 中文正文 → `heading_language` pass、`body_language` pass。
  - 全中文标题 → `heading_language` fail。
  - 正文大段英文无 CJK，连续 ≥ 8 词 → `no_english_sentence` fail。
  - 行内代码含 CJK → `terms_ascii` fail。
  - 代码块/链接/引用不参与正文比例。
- 无 LLM 调用；同一输入稳定输出。
- 失败只报 `rule`/`pass`/`detail`，不含分数。

### 8.4 `test/migration-v4.mjs`（新）

- 造 v3 fixture：question（单问/多问/`question==quote`）、answer（有/无 `answer_to`）、grounds、open、portrait、method、material、session。
- 迁移后：计数、legacy 线/根据、标记清单、无悬挂、`integrity_check`。
- 三问样本 dry-run：三条 question、三条线、G1 共用、L1/L2 依赖、`refines`/`supersedes` 的选择。
- 回滚：备份替换后 `user_version=3`，旧数据可读。

### 8.5 客户端

- `client-entry`：包名行、bundle 入口、fold 仍工作。
- 动作栏 fixture：stub `host.call`，一条线/多条线/无线/已确认/旧消息无 `messageId` 五种状态；点击只确认目标线；不自动全确认。
- fold fixture：原有 23 条断言不回归。

## 9 文档更新

### 9.1 `docs/INTENT.md`

- §3 理解链保留原顺序；在“理解源于通过根据与结果的连接解答疑问”之后补一句：**记录的单元是这条连接（理解线），不是一次发言或一段回答**。
- §6 的“四张表”改为“源、对象、线、根据、关系”的说明；四张主表仍在，但不再是全部：
  - 发言/事件：源；
  - 疑问：对象；
  - 理解线：根据 → 连接 → 结果；
  - 根据：可复用；
  - 线链接：依赖/对照/细化/收编；
  - 画像、形式案例、资料仍按原义。
- §7 防封闭：补“多条线并存、没有主线、没有理解程度”；`subsumes` 是收编，不是等级。
- 作者原话（理解、知识点/idea、开放性）保留；不替作者补全。

### 9.2 `docs/DESIGN.md`

- §2 从“events 的单元是一个被回答的问题”改成“events 是源；理解线是单元；answer 是源不是理解”。
- §3 portrait 不变。
- §4 methods 不变。
- §5 注入：首轮画像 + 形式案例不变；新增每轮语言契约与检查结果。
- §6 反思：先发言/疑问，再回答，再线，再链接；整理只动画像/形式案例。
- §7 客户端：fold 之外新增动作栏 slot 与逐线确认。
- §9 兼容性不变。

### 9.3 `docs/DETAIL.md`

- 表清单、工具清单、注入、迁移、删除规则、测试数全部更新。
- “四张表”改成“四张主表 + 线/根据/链接”；`answerTo` 标 legacy。
- 增加 v4 迁移与回滚一节。

### 9.4 `docs/ROADMAP.md`

- 删掉 `Not planned` 里的 viewer / Markdown export；改为第二阶段/第三阶段。
- 增加 0.6.0：schema v4、理解线、语言契约、动作栏。
- 0.6 候选保留 `object_type` 自由文本 + `intent`、每 N 轮反思 + 手动命令；与 v4 的关系写清。

### 9.5 `CHANGELOG.md` / README

- 0.6.0 条目在发布时写：schema v4 是 breaking change；迁移；新工具；语言契约；动作栏；测试。
- README 若出现“四张表”，改成“四张主表 + 理解线/根据/链接”；隐私与中文优先口径不变。
- `package.json` 版本 0.6.0；`files` 包含新测试与新文档；`scripts.test` 加新测试。

## 10 实施顺序

并行关系：

- **A 数据层**：schema v4 + 迁移 + `understandings`/`grounds`/`line_links` + `inquiry_ground`/`inquiry_line` + 测试。先做。
- **C 契约层**：语言契约载体 + 确定性检查 + `contract_checks` + 测试。与 A 并行；只依赖 A 的 `contract_checks` 表。
- **B 协议层**：`protocolText`、反思提示、线/链接的写入流程；依赖 A。
- **D 动作栏**：`message_id`、host 方法、客户端 slot、逐线确认；依赖 A + B。
- **E 查看器**：`inquiry_view` + 一个最小查看器；依赖 A/B；可放到下一版。
- **F 文档/发布**：INTENT/DESIGN/DETAIL/ROADMAP/CHANGELOG/README；0.6.0。

每一步都先 dry-run，再动 live 库；A 的 live 迁移前必须备份、验证、可回滚。

## 11 验收

可观察的证据：

1. **迁移**：v3 fixture → v4；`integrity_check` ok；`user_version=4`；计数一致；legacy 标记正确；备份可独立打开；回滚后 v3 可读。
2. **三问样本**：dry-run 后三条 question、三条线；G1 被 L1/L2 共用；L2/L3 的 `depends_on` 正确；确认 L1 不影响 L2/L3；没有 `answer_questions` 表。
3. **未决**：`inquiry_open` 返回没有 confirmed 线的疑问、`status=open` 的线、事件的 `open` 文本；已答但仍有 open 的 question 不再漏。
4. **契约**：20 轮模拟里每轮都有契约行；一条全中文标题的回复产生 `heading_language` fail；一条大段英文正文产生 `no_english_sentence` fail；检查无 LLM 调用；没有分数/遵守率。
5. **动作栏**：slot 注册；一条线点击确认；多条线逐条确认；默认不确认；旧消息无 `messageId` 不显示；host 方法不暴露给 agent。
6. **测试**：`npm test` 全过；`selfcheck`/`wirecheck`/`contract-check`/`migration-v4`/`client-entry`/`standard-drift` 均通过；fold fixture 不回归。
7. **文档**：`INTENT`/`DESIGN`/`DETAIL`/`ROADMAP`/`CHANGELOG`/README 不再把“四张表”当成全部，也不再写“viewer Not planned”；版本 0.6.0。

## 12 未决与后续

- 动作栏的包内 RPC 注册方式：需要确认当前 DSH 的客户端→宿主入口；若不可用，走 session command。UI 与命令共用 host 函数。
- `message_id` 的字段名：按当前宿主的消息类型确认；`pre-step` 与 `inquiry_record` 两处要一致。
- `no_english_sentence` 的阈值：先给启发式默认值，允许配置；不引入 LLM 判官。
- `contrasts_with` 是否只存一条：本方案只存一条、查询双向；若未来需要方向/强度，再加字段。
- `line_links` 的环：本方案不硬拒；查看器警告，用户判断。
- 总括线是否必须有 `question_id`：本方案要求有；若出现“没有明确问题”的总括，先建一个高阶疑问，不把线悬空。
- 通用契约表：v4 先用 `language` 画像；多种契约/版本化时再加 `contracts` 表。
- 问题集、追问链、主题路径、`artifacts` Markdown：后续阶段；本方案只留接口位。
- 查看器：核心不拥有它；`inquiry_view` 只给 view-model，其他插件可替换呈现。
- `answer_to` 的移除：至少保留一个版本；新写入不再依赖；移除要等旧库迁移完成并确认没有读路径。

## 附录 A：审计快照（2026-12-09）

只读快照，数字会随使用增长；迁移前要重新查。

- 事件 83：question 29、answer 28、observation 26。
- 其他：methods 41、portrait 15、materials 2、sessions 7。
- 29 条 question：8 条含两个以上问号；10 条 `question == quote`。
- 28 条 answer：27 条有 `answer_to`；1 条无目标；1 条疑问挂 2 个回答；3 条疑问未答。
- 51 条事件有非空 `grounds`；75 条有非空 `open`。
- 库已跨项目使用：最新事件是公报的 observation；会话主题含工程、哲学、符号学、语言、数学分析。迁移不能假设单一项目。

## 附录 B：三问样本

原话：

> 1. “依赖关系只有量词能表达”又是为什么？2. “可反驳性由量词承载”又是为什么？3. 这些符号具体的阅读规则又是什么？

回答的 `connection` 已经是“问题一/二/三”的人工分段，`grounds` 是一段 138 字的文本，`result` 是合并结论，只带一个 `answer_to`。它正好证明：问题要拆，回答要拆，线与线的关系要单独记。

拆分后的三条线：

- L1（Q1）：G1 依赖＝能否写成函数 → C1 → R1。
- L2（Q2）：G1（共用）＋ G2 否定翻转量词 → C2 → R2。
- L3（Q3）：G3 作用域读法 → C3 → R3。
- 链接：L2 `depends_on` L1；L3 `depends_on` L1、L2。
- 原粗线保留为 legacy；三条新线 `refines` 或 `supersedes`，由复核决定。

## 附录 C：与旧方案的差异

- 旧方案：`answer_questions` 链接表，回答仍是一段。
- 新方案：`understandings` 线表；回答是源；线是理解；`line_links` 是关系；`answer_questions` 不建。
- 旧方案：`grounds` 表只解决可寻址。
- 新方案：`grounds` + `understanding_grounds` 解决“一条根据支撑多条线”；共用根据由 join 查出，不另存链接。
- 旧方案：确认落到 question 或消息。
- 新方案：确认落到线；疑问状态由线派生；消息级按钮只是入口。
- 旧方案：语言约定靠首轮画像。
- 新方案：每轮契约行 + 确定性检查 + 失败痕迹；只绑助手输出。

## 附录 D：作者原话

- “理解意味着根据跟结果的连接。”
- “那么既然多问题需求了多根据（当然我们不排除一个根据可以用来解答多个问题的可能），那么自然也就衍生出了多线的理解。”
- “我们需要开放性，同时也要保证约定好的执行的强制性，而我们当前或许缺乏对应的手段。”
- “标题与术语给英文即可，正文全中文；不要用英文句子复述已经说过的话，英文句子在他看来「很不伦不类」。”
