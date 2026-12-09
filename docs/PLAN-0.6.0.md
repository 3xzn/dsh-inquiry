# 问学 0.6.0 施工方案（数据层）

> 日期：2026-12-09。基线：0.5.9 / schema v3 / `main=62424dc`（施工前）。实施后：0.6.0 / schema v4；测试 `client-entry` 8、`selfcheck` 125、`wirecheck` 78、`migration-v4` 31、`standard-drift` 6。
> 依据：v4 方案的施工评审，以及作者 2026-12-09 对对象类型、根据、确认、迁移与版本顺序的答复。
> 本文是施工方案与落地记录。0.6.0 已按此实施（2026-12-09）；发布记录见 `CHANGELOG.md`。

## 0. 一句话

0.6.0 只做数据层：把 v3 的事件表扩成能记录「疑问 → 根据 → 连接 → 结果」的理解线，完成 v3→v4 迁移，并给写入与只读工具加线、根据、链接。**不改客户端、不做语言检查、不做动作栏、不做查看器。** 0.6.0 是唯一一次 schema 迁移；0.6.1 与 0.6.2 不再加表。

## 1. 已定决策（本方案必须遵守）

- **`object_type` 自由文本 + `intent`**。不设 knowledge/idea 两值枚举，也不扩成四值分类。
- **不按对象类型做 schema 特化**。理解的要求由具体疑问决定；工具只保证疑问被准确记录（原话、自足疑问、多问拆分、对象、意向），不替 idea 预设四问字段，不加 `dimension`/`process`。
- **根据是一张可寻址的表**：每条根据一行，含内容、类型、出处、被哪些线用过、状态、反思；可单独反思。
- **旧根据不批量迁**（我的判读）：51 条旧 `grounds` 是整段文字，不是可逐条引用的原子根据；你的答复是「最好迁过来的都是重构好的，不然会污染数据库，极端情况可以不迁」。0.6.0 只把 27 条旧回答迁成 legacy 线，**不建 legacy 根据行**；旧根据仍留在 `events.grounds`，按事件可读。以后要迁，先出逐条 dry-run 报告并逐条审，不在本版做。
- **确认分两维**：理解是线级（理解 / 不理解），认可是消息级（认可 / 不认可）；两维默认都是中性，不预设「认可」或「不认可」。0.6.0 只建 `message_feedback` 表与线的 `confirmed/rejected` 状态，UI 在 0.6.2。
- **语言检查只做软检查 / 只报事实**：0.6.1 才做；`contract_checks` 表在 0.6.0 先建但不用，避免 0.6.1 再加表。
- **版本顺序**：0.6.0 数据层 → 0.6.1 契约层 → 0.6.2 动作栏 → 0.7.0 使用层。使用层第一刀不并进 0.6.0；0.7.0 再按真实问题域重审。

## 2. Schema v4

### 2.1 `events` 新增列

```sql
ALTER TABLE events ADD COLUMN intent TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN source_event TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN quote_start INTEGER NOT NULL DEFAULT -1;
ALTER TABLE events ADD COLUMN quote_end INTEGER NOT NULL DEFAULT -1;
ALTER TABLE events ADD COLUMN needs_split INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN supersedes TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN message_id TEXT NOT NULL DEFAULT '';
```

- `intent`：事件级自由文本，一句话写「这次想从这个对象那里得到什么」。主要用于 question；不设枚举，不按对象类型分支。
- `source_event`：仅 question；指向承载原话的 `utterance` 事件。
- `quote_start` / `quote_end`：仅 question；疑问在原话里的 span，单位是 **Unicode code point**，不是 UTF-16 code unit；`-1` 表示没有 span。
- `needs_split`：写入或迁移时计算；question 里 `?`/`？` 达到 2 个及以上置 1。只标记，不自动拆。
- `needs_review`：迁移标记；条件见第 3 节，避免把「单问原话」全标成问题。
- `supersedes`：仅 question；新疑问取代旧疑问时指向旧条，旧条不改。
- `message_id`：仅 answer；durable assistant message id，0.6.2 动作栏用。0.6.0 只存显式传入的值，不自动从 pre-step 推导。
- `EVENT_KINDS` 增加 `utterance`。`source` 仍是「出处」，`totalization` 仍是总括，三者不混用。

### 2.2 `portrait` 与 `sessions`

```sql
ALTER TABLE portrait ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE sessions ADD COLUMN last_assistant_message_id TEXT NOT NULL DEFAULT '';
```

- `portrait.status`：`active|archived`。0.6.0 只加列、过滤 archived；语言画像的停用由 0.6.1 接（删或标 archived），本版不写 archived。
- `sessions.last_assistant_message_id`：0.6.2 动作栏用；0.6.0 只加列、`sessionState`/`saveSession` 能带，不主动写。

### 2.3 `understandings`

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
  status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed','open','confirmed','rejected','superseded')),
  supersedes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'agent',
  legacy INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_under_question ON understandings(question_id);
CREATE INDEX IF NOT EXISTS idx_under_answer ON understandings(answer_event_id);
CREATE INDEX IF NOT EXISTS idx_under_status ON understandings(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_under_legacy
  ON understandings(answer_event_id, question_id) WHERE legacy = 1;
```

- `question_id` 必须指向 `kind='question'` 的事件。
- `answer_event_id` 可指向 `answer`/`utterance`/`totalization`；legacy 线允许空。
- `span_start`/`span_end` 是这条线在 answer 事件文本里的 span（code point），可空；question 在原话里的 span 在 `events.quote_start/end`，两处不混。
- `status`：工具只写 `proposed|open`；`confirmed|rejected` 只由 UI/命令写（0.6.2）；`superseded` 由 `revise` 写。
- `connection`/`result` 在 `open` 时可为空；`proposed` 至少要有一个非空（迁移时 27 条旧回答都有，实测 0 条空）。
- `supersedes` 指向另一条线，不自指；`revise` 时旧线标 `superseded`，内容不改。
- `legacy=1`：迁移生成的粗线；不假装已按问题拆开。`source='legacy'`。
- `note`：这条线的说明；0.6.0 不拿它当第二套正文。

### 2.4 `grounds`

```sql
CREATE TABLE IF NOT EXISTS grounds (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','refuted','superseded')),
  supersedes TEXT NOT NULL DEFAULT '',
  legacy INTEGER NOT NULL DEFAULT 0,
  addressable INTEGER NOT NULL DEFAULT 1,
  source_event TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_grounds_kind ON grounds(kind);
CREATE INDEX IF NOT EXISTS idx_grounds_status ON grounds(status);
```

- `kind` 自由文本，推荐 `definition|premise|derivation|evidence|example|other`，不设固定分类表。
- `content` 必填；一条根据只写一个可引用的句子，不把多段塞进来。
- `source`：文本位置、URL 或一句出处；不复制原文。
- `status`：`active|refuted|superseded`。反思一条根据＝新增一条并把旧条标 `superseded`，旧条不改内容；旧条仍可读。
- `supersedes`：指向被替代的旧根据；不允许自指。
- `legacy=1, addressable=0`：为以后的旧根据迁移保留的形态；**0.6.0 不产生这种行**。
- `source_event`：这条根据来自哪个事件；新写的根据可空，旧根据若以后迁移则指向原事件。

### 2.5 `understanding_grounds`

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

- 一条线可挂多条根据；一条根据可挂多条线。
- `role` 推荐 `premise|definition|derivation|evidence|example|other`；自由文本。
- `note` 记「这条根据在这条线里怎么用」，不是另一条根据。

### 2.6 `line_links`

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

- `kind` 自由文本，推荐 `depends_on|contrasts_with|refines|subsumes|other`。
- `contrasts_with` 只存一条；写入前查双向，反向视为同一条。
- 不硬拒环；`depends_on`/`subsumes` 的环留给 0.7.0 查看器警告。
- `supersedes` 是替换（旧线失效），`subsumes` 是收编（旧线仍有效）；两者不混。

### 2.7 为 0.6.1 / 0.6.2 先建、本版不用的表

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

CREATE TABLE IF NOT EXISTS message_feedback (
  message_id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  verdict TEXT NOT NULL CHECK (verdict IN ('accepted','rejected')),
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_mf_at ON message_feedback(at);
```

- `contract_checks`：0.6.1 软检查用。只存事实（哪条标题、哪句英文、哪个比例），不做遵守率、不做 `3/5` 训话。
- `message_feedback`：0.6.2 的「认可 / 不认可」用；没有行＝中性。理解维度的「理解 / 不理解」写 `understandings.status`（`confirmed`/`rejected`），两维不压成一件。
- 这两张表现在建，是为了兑现「0.6.0 只破一次库」。

### 2.8 不变量

1. 发言的 `quote` 逐字；疑问的 `question` 自足；疑问的 `quote` 只是源 span。
2. 一条疑问一行；多问号发言先拆，不把整句塞进 `question`。
3. answer 事件是源；`answer_to` 可有可无；线才是理解。
4. 每条线的 `question_id` 必须指向真疑问；`answer_event_id` 必须指向真源；`connection`/`result` 与 `status` 一致。
5. 根据行可复用；线的根据通过 join 表；不把多段根据塞进一个字段。
6. 链接两端都存在；不自指；同向同 kind 不重复；`shared_ground` 不写成链接。
7. 确认只由用户触发；agent 只能建 `proposed`/`open` 线，不能写 `confirmed`/`rejected`。
8. 没有分数、等级、进度、掌握度字段；`object_type` 与 `intent` 不是分类器。
9. 不按对象类型加专用列；对象差异由疑问的具体内容承载。

## 3. 迁移 v3 → v4

### 3.1 备份

- 迁移前用 `VACUUM INTO` 生成自洽快照；不要只拷 `learn.db`（WAL 会丢）。
- 备份名：`learn.v3-backup-<UTC 时间戳>.db`，放库同目录；重名加 `-1`、`-2`。
- 备份后独立打开，跑 `PRAGMA integrity_check`；不是 `ok` 就中止，不做任何 ALTER。
- 新建空库（`user_version=0` 且没有 `events`）不备份，直接建 v4。

### 3.2 关键修复：`sessions` 不能改名

现有 `openMemory` 的迁移分支是 `if (userVersion < SCHEMA_VERSION)` 就把 `entries` 与 `sessions` 改名成 `*_v1`。`SCHEMA_VERSION` 提到 4 后，v3 库会被误改名，丢 `topic`/`first_injected_at`/`last_message_key`。

改成：

- `userVersion < 3`：保留原来的 v1 清理（`entries`/`sessions` → `*_v1`，空表 DROP）。
- `userVersion === 3`：**不改名**，只 `ALTER TABLE sessions ADD COLUMN last_assistant_message_id`。
- 迁移后 `sessions` 行数、`topic`、`first_injected_at`、`last_message_key` 必须与迁移前一致。

### 3.3 事务与步骤

1. 读 `PRAGMA user_version`。
2. 若 `3 < 4` 且已有 `events`：备份 + 校验。
3. `BEGIN IMMEDIATE`。
4. 若 `userVersion < 3`：执行 v1 清理；否则跳过。
5. `db.exec(SCHEMA)`：新库建全 v4；旧库只建缺失的新表。
6. 给旧表补列（用 `PRAGMA table_info` 判存在）：`events` 8 列、`portrait.status`、`sessions.last_assistant_message_id`。
7. 回填标记：
   - question 的 `?`/`？` ≥ 2 → `needs_split=1`；
   - question 满足 `question == quote` 且问号 ≥ 2 → `needs_review=1`（**不要**把 10 条 `q == quote` 全标；实测只有 4 条同时满足）；
   - answer 的 `answer_to == ''` → `needs_review=1`；
   - answer 的 `answer_to` 指向不存在/非 question → `needs_review=1`。
8. 回填 legacy 线：
   - 只处理 `kind='answer'` 且 `answer_to` 指向真 question 的事件；
   - 每条建一条 `understandings`：`question_id=answer_to`、`answer_event_id=answer.id`、`connection=answer.connection`、`result=answer.result`、`status='proposed'`、`source='legacy'`、`legacy=1`、`note='旧回答；旧根据仍在该 answer 事件的 grounds 文本里，未拆'`；
   - 若 `connection` 与 `result` 都空，不建线，标 `needs_review=1`；
   - 若已有同 `(answer_event_id, question_id)` 的 legacy 线，跳过（幂等）。
9. **不建 legacy 根据行**。51 条旧 `grounds` 原样留在 `events.grounds`，不拆、不改、不复制进 `grounds` 表。这是**我的判读**，不是遗漏。
10. `PRAGMA user_version = 4`；`COMMIT`。
11. 任一步失败：`ROLLBACK`；库仍是 v3；错误信息带备份路径。

### 3.4 迁移返回值

`openMemory` 返回对象增加 `migration`（已是最新则为 `null`）：

```js
{
  from: 3,
  to: 4,
  backupPath: '...learn.v3-backup-2026-12-09T13-10-00-000Z.db',
  legacyLines: 27,
  legacyQuestions: 26,
  skippedAnswers: 0,
  needsSplit: 8,
  needsReview: 5,
  legacyGrounds: 0
}
```

`host.js` / `preset.js` 在首次打开库时 `logger.info` 一行；测试直接读这个对象。

### 3.5 回滚

- 迁移前备份是唯一回滚点；回滚＝停插件、用备份覆盖 `learn.db`、删 `-wal`/`-shm`（**只在停库后**）、重启。
- 迁移失败不会留下半套表（事务），但备份文件会留下，可手动清理。
- 不做自动降级；0.6.0 之后写出的 v4 库不能被 0.5.9 打开（v3 代码不认新表/新列），这是单向迁移。

## 4. 工具与协议

### 4.1 `inquiry_record`

- `eventKind` 增加 `utterance`；`question/answer/observation/totalization/source` 不变。
- `objectType` 去掉 `enum: ['knowledge','idea']`，改自由文本；描述给例子「知识点、idea、数学能力、考试」但不做枚举校验。长度上限 80。
- 新增 `intent`：事件级自由文本，一句话；不设枚举。
- 新增 `sourceEvent`：仅 question；指向 utterance。省略且给了 `quote` 时，工具先建一条 `utterance`，再建 question，返回 `sourceEvent`。
- 新增 `quoteStart` / `quoteEnd`：仅 question；code point 偏移；两个都给才生效；`question.quote` 取 span 文本，`utterance.quote` 保留完整原话。
- `answer` 不再要求 `answerTo`；给了就校验。新增 `messageId`；省略存空，不自动推导。
- `answer` 的 `grounds`/`connection`/`result` 只作源文本/legacy；结构化内容走 `inquiry_ground` + `inquiry_line`。
- 写入时计算 `needs_split` / `needs_review`（仅 question），不拒绝多问句，只标记。
- 返回增加 `sourceEvent`、`messageId`。

### 4.2 `inquiry_ground`（新，预设作用域）

参数：`kind`、`content`、`source`、`note`。返回 `{ ok, id }`。

- 一条根据一行；`content` 必填；`kind` 自由文本，默认 `other`。
- 同一根据要复用时把 id 传给多条线；不要为每条线复制一段。
- 反思一条根据：新增一条，`supersedes` 指向旧条；旧条标 `superseded`，内容不改。
- 旧 `events.grounds` 不通过这个工具重写。

### 4.3 `inquiry_line`（新，预设作用域）

一个工具，三个动作：

**`action=add`**
- `questionId`（必填，question 事件）
- `answerEventId`（必填，answer/utterance/totalization 事件）
- `connection`、`result`、`open`
- `spanStart`、`spanEnd`（可空）
- `grounds`：`[{ id, role?, note? }]`，id 来自 `inquiry_ground`
- `links`：`[{ toLineId, kind, note? }]`，目标线必须已存在
- `note`、`status`（只允许 `proposed` 或 `open`）
- 返回 `{ ok, id, line }`。

**`action=link`**
- `fromLine`、`toLine`、`kind`、`note`
- 校验两端存在、不相等、同向同 kind 不重复；`contrasts_with` 反向也视为重复。

**`action=revise`**
- `lineId`（旧线）+ 新线的字段
- 新建一条线，`supersedes` 指向旧线；旧线标 `superseded`；旧线内容不改。
- 新线复制旧线的 `understanding_grounds`；链接也复制，端点若指向旧线则改指新线，旧链接保留作历史。
- `refines` 与 `revise` 不同：`refines` 是新线用链接补细节，旧线仍有效；`revise` 是替换。

工具不提供 `confirmed`/`rejected`；这两个状态只由 UI/命令写入。

### 4.4 `inquiry_forget`

- `kind` 增加 `line`、`ground`。
- 删线：清 `understanding_grounds` 与两端 `line_links`；若这条线是某条新线的 `supersedes` 目标，或它自己 `supersedes` 旧线，先拒绝（删掉会让替代关系悬空），要求先处理另一端。
- 删根据：清 `understanding_grounds` 引用；若它被新根据 `supersedes`，或它自己 `supersedes` 旧根据，先拒绝；返回清理数。
- 删疑问：有任一线时拒绝（包括 superseded）；没有线时才删。
- 删回答：有任一线时拒绝（包括 superseded）。
- 删发言：有疑问指向它时拒绝。
- `all`：清空所有表（含新表），返回每表计数与总数；不再只清新表。
- 不做级联删除；每次返回删掉的 id 与清理的引用数。

### 4.5 只读工具

- `inquiry_open`：分成四组，带标题与计数：
  1. **未答**：没有线，也没有 answer 事件指向的 question（当前 3 条）。
  2. **旧回答 · 未确认**：只有 legacy 线、没有任何非 legacy 线的 question（迁移后 26 个疑问，27 条线）。
  3. **新线 · 未确认**：`legacy=0` 且 `status IN ('proposed','open')` 或 `open` 非空的线。
  4. **旧未决文本**：非 question 事件里 `open` 非空的旧文本（当前 54 条）；只读、标 legacy，不参与「未答」计数。
- `inquiry_trace`：事件行 + 线行；`link` 覆盖 `answer_to`、`method_ref`、`links`、`portrait_refs`、`source_event`、`question_id`、`answer_event_id`、`from_line`、`to_line`、`ground_id`。
- `inquiry_read`：`kind` 增加 `line`、`ground`；线描述带 question、answer、grounds（新行 + 旧事件文本）、links、status；根据描述带被哪些线用过。
- 不新增 `inquiry_view`。

### 4.6 协议文本

新增/改写 `protocolText` 段落（通用，不按对象类型特化）：

1. 发言、疑问、理解线三件事分开：原话是源，疑问是读出来的对象，线是「根据 → 连接 → 结果」的单元。
2. 一条发言有多个疑问，拆成多条 question；不要用一整句原话当 question；`question` 要自足，`quote` 只放原话。
3. 一段回答回答多个疑问，就建多条线；每条线有自己的根据、连接、结果。不要用一段散文代替三条线。
4. 根据用 `inquiry_ground` 逐条记；复用就传 id；不要把多段根据塞进一个 `grounds` 字段。
5. 线之间的关系用 `inquiry_line action=link` 记：依赖、对照、细化、收编；`supersedes` 与 `subsumes` 不是一回事。
6. 对象类型与意向写 `objectType` / `intent`，自由文本；不要为了分类而分类，也不要替对象预设理解维度。
7. `answer` 事件的 `grounds`/`connection`/`result` 只是源文本；结构化内容走 `inquiry_ground` + `inquiry_line`。
8. 线可以多条、可以开、可以对照；没有「理解到几成」。

## 5. 测试

### 5.1 新增 `test/migration-v4.mjs`

用临时目录造一个 v3 库，至少包含：

- 2 条 `sessions`（带 `topic`/`last_message_key`）；
- 1 条 question（`question == quote` 且 2 个问号）；
- 1 条 question（普通）；
- 1 条 answer 指向第一条 question（有 `grounds`/`connection`/`result`）；
- 1 条 answer 无 `answer_to`（有 `grounds`）；
- 1 条 observation（有 `grounds`）；
- 1 条未答 question；
- 1 条 language 画像。

迁移后断言：

1. `PRAGMA user_version = 4`。
2. `sessions` 行数 2；`sqlite_master` 无 `sessions_v1`；`last_message_key` 原值不变。
3. 新表全部存在：`understandings`/`grounds`/`understanding_grounds`/`line_links`/`contract_checks`/`message_feedback`。
4. 只有 1 条 legacy 线（指向第一条 question 的 answer）；无目标 answer 不建线。
5. `grounds` 行数 0；`events.grounds` 原文逐字未变。
6. `needs_split=1` 只在多问号 question；`needs_review` 只在 `q == quote 且 ≥2 问号` 与无目标 answer。
7. 备份文件存在，独立打开 `PRAGMA integrity_check = ok`。
8. 第二次 `openMemory` 不再迁移、legacy 线不重复。
9. `migration.legacyLines=1`、`legacyGrounds=0`、`sessions` 计数正确。

### 5.2 扩展 `test/selfcheck.mjs`

- `objectType` 写 `数学能力` 不报错；`intent` 可写可读。
- `utterance` + question + `quoteStart/End`：span 文本正确（用中文与 emoji 各测一次，验 code point）。
- `inquiry_ground`：写两条、复用一条、`supersedes` 反思一条；`activeRows` 隐藏 superseded。
- `inquiry_line add`：一条线挂两条根据；`link` 建 `depends_on` 与 `contrasts_with`（反向重复被拒）；`revise` 复制根据与链接、旧线 superseded。
- `inquiry_read line/ground`：能读到 question/answer/grounds/links/status。
- `inquiry_open`：造 3 条未答、2 个 legacy 疑问、1 条 open 线、1 条旧 open 文本，断言四组计数与分组标题。
- `inquiry_forget line/ground`：清 join 与链接；修订线拒绝删除。
- `inquiry_forget all`：返回每表计数，所有表清零。
- `stats`：版本 4，新表计数在列。

### 5.3 扩展 `test/wirecheck.mjs`

- 预设注册的工具数从 2 变 4（`inquiry_record`/`inquiry_ground`/`inquiry_line`/`inquiry_forget`）。
- `inquiry_record` 的 schema 含 `intent`/`sourceEvent`/`quoteStart`/`quoteEnd`/`messageId`；`objectType` 无 enum。
- `inquiry_forget` 的 enum 含 `line`/`ground`。
- 预设半边的 `protocolText` 含「发言、疑问、理解线」与「objectType / intent」。
- 现有 pre-step 注入位置与去重断言仍过。

### 5.4 验收命令

```sh
cd <package-root>
npm test
```

`npm test` 必须全过；新增测试的条数写进 CHANGELOG。

## 6. 真实库验收

### 6.1 先在副本上跑

1. 复制 `learn.db` + `learn.db-wal` + `learn.db-shm` 到临时目录（**不要单拷 db**）。
2. 在副本上跑迁移；打印 `migration` 与以下计数：
   - events 83、question 29、answer 28、observation 26、sessions 7；
   - legacy 线 27、落在 26 个 question；
   - `grounds` 0；
   - `needs_split` 8、`needs_review` 5（4 条多问句原话 + 1 条无目标 answer）；
   - 未答 question 3。
3. 在副本上跑 `inquiry_open`：未答 3，旧回答 26，新线 0，旧未决文本 54（或按实际）。
4. 副本验收通过后，才让插件在 live 库上首次打开触发迁移。

### 6.2 live 迁移后

1. 备份文件存在，`integrity_check=ok`。
2. `sessions` 仍 7，`events` 仍 83，旧 `grounds` 原文仍在。
3. 旧 `answer_to` 仍在；27 条 legacy 线的 `connection`/`result` 与旧 answer 逐字一致。
4. `inquiry_open` 不再把 26 个旧疑问算成「未答」。
5. 一次真实两会话试用：教学轮有多疑问 → 反思轮建多条 question + 多条线；`inquiry_read line` 能读；`inquiry_open` 能看到新线未确认。
6. 迁移后不再有 schema 变更（0.6.1/0.6.2 不加表）。

## 7. 文档与版本

- `package.json`：`0.6.0`。
- `CHANGELOG.md`：0.6.0 条目，写清 schema v4、迁移、legacy 策略、工具变化、未做的部分。
- `docs/PLAN-0.6.0.md`：本方案入库版（去掉本机路径与会话 id；保留 schema、迁移、验收）。
- `docs/PLAN-v4.md`：顶部加一行「0.6.0 数据层以 `docs/PLAN-0.6.0.md` 为准；本文件保留 v4 提案与论证」，并修正其中「pre-step 找 assistant」「包内 host.call」「迁移会把 sessions 改名」三处描述。
- `docs/DETAIL.md`：表从「四张」改为「九张 + 两张预留」；写 `understandings`/`grounds`/`understanding_grounds`/`line_links` 的字段与不变量；写 legacy 策略。
- `docs/INTENT.md`：§3 在「理解源于通过根据与结果的连接解答疑问」后补一句「记录的单元是这条连接（理解线），不是一次发言或一段回答」；不改对象类型段（保持开放）。
- `docs/ROADMAP.md`：0.6.0 数据层、0.6.1 契约层、0.6.2 动作栏、0.7.0 使用层；`Not planned` 里的 viewer/Markdown export 改为「0.7.0 候选，需新决定」。
- `README.md` / `README.zh-CN.md`：工具表加 `inquiry_ground`/`inquiry_line`；`inquiry_read` 的 kind 加 line/ground；隐私与删除口径不变。
- `docs/DEMO.md`：加一段「一条发言 → 两问 → 两线」的脱敏 demo；不引用本机路径。
- `test/standard-drift.mjs` 的白名单若因文档改动需要更新，按现有规则最小改，不放松检查。

## 8. 不做（0.6.0 边界）

- 不改 `client.js`；不注册 `conversation.chat.assistant-actions`；不碰 `host.call`。
- 不做语言契约的逐轮注入与 `contract_checks` 写入；0.6.1 按 B 做软检查。
- 不做动作栏、不做 `message_id` 自动推导、不写 `sessions.last_assistant_message_id`；0.6.2 做。
- 不做 `inquiry_view`、不做查看器、不做问题集/路径/主题视图；0.7.0 做。
- 不迁 51 条旧根据；不自动拆旧 question；不改旧 `quote`/`question`。
- 不为 idea 加四问字段、不加 `dimension`/`process`；对象差异由疑问承载。
- 不建 `answer_questions` 表；线本身就是 answer×question 的来源关系。
- 不做自动备份清理；备份文件保留，用户自己删。

## 9. 风险与应对

- **备份失败**：`VACUUM INTO` 受磁盘/权限影响。失败即中止，不 ALTER；错误信息给路径与原因。
- **迁移时间长**：live 库 262 KB、83 事件，实际毫秒级；`VACUUM INTO` 也是秒级。若库变大，首次打开会慢一次，之后不再迁移。
- **legacy 线被当成「未答」**：`inquiry_open` 分四组，旧回答单独一组；验收明确断言未答仍是 3。
- **旧根据看不到**：`inquiry_read event` 与 legacy 线的描述会带 `events.grounds` 原文；不是丢失。若用户要「根据集合」里看到旧根据，需要逐条重构后用 `inquiry_ground` 写入，另开决定。
- **`grounds` 表第一版为空**：这是质量门禁的结果，不是 bug；测试与文档都写明「0.6.0 不迁旧根据」。
- **`revise` 的链接复制**：端点重定向容易写错；用测试固定「旧链接保留、新线拿到指向新 id 的副本」。
- **v4 库不能回 0.5.9**：单向迁移；回滚只能靠备份。文档写明。

## 10. 验收清单（第三方可照做）

- [ ] `npm test` 全过；新增 `migration-v4` 与 selfcheck/wirecheck 的断言数写进 CHANGELOG。
- [ ] `test/migration-v4.mjs` 的 9 条断言全过。
- [ ] live 副本迁移计数：events 83、sessions 7、legacy 线 27、legacy 疑问 26、grounds 0、needs_split 8、needs_review 5、未答 3。
- [ ] live 迁移后 `PRAGMA integrity_check=ok`，备份存在，`user_version=4`。
- [ ] `inquiry_open` 四组计数正确；旧回答不进入「未答」。
- [ ] 真实两会话试用：多疑问 → 多线；`inquiry_read line` 可读；无 schema 变更。
- [ ] `git diff --stat` 不出现 `client.js`；不出现 `host.call`。
- [ ] 文档更新，版本 0.6.0。
