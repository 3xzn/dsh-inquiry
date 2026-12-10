# 0.6.1 施工计划 · 契约层

日期：2026-12-10。状态：已落地（代码与脱机测试）；真机重启后的命令可见性与检查行待用户复核。

## 1 目标

这一版只做三件事，不加表、不改 schema：

1. **语言契约**：把库里 active 的 `language` 画像做成逐轮可见的契约，并检查助手上一轮的回复，把偏差记成事实。
2. **`contract_checks` 接线**：0.6.0 预建的表在这一版开始写；只存事实，不做通过率、不做 `3/5` 训话。
3. **反思频率与手动命令**（`PD-0152=B`）：自动反思从「每个非琐碎轮」改成「每 N 个非琐碎轮」，默认 N=2；另提供 `/inquiry-reflect` 与 `/inquiry-dream`，让用户自己叫一次反思或整理。

数据层不变：`understandings` / `grounds` / `understanding_grounds` / `line_links` 一行不改；`contract_checks` 与 `message_feedback` 仍是 0.6.0 建好的那两张表。

## 2 已定的口径

- **`PD-0160=B`**：软检查，只报事实。标题含拉丁字母即过，全中文只记事实、不阻断；行内代码只查看起来像标识符的，不查中文术语；英文句只在明显复述上一轮时记；不做 `3/5` 训话。
- **`PD-0152=B`**：自动反思每 N 轮一次（默认 N=2），并给用户可自触发的反思/整理命令，像 meow-memory 的 `/dream`。
- **0.6.0 的质量门禁继续有效**：旧 `grounds` 文本不批量重写；本版不碰旧事件。

## 3 宿主契约（先实测，再设计）

### 3.1 为什么不在 `agent/pre-step` 检查上一轮

0.6.0 的方案写「在下一轮 `pre-step` 检查上一轮回复」，但宿主实际给 `agent/pre-step` 的 `decision.messages` 只含本步 claim 的 `UserMessage`，没有 assistant 消息。`agent/pre-step` 的 payload 也没有回复文本。照原方案写，检查永远拿不到被检查的文本。

本版改用 **`session/event`**：这是提交后的 append feed，`assistant/message` 事件带着完整的 `message`（含 `id` 与 `content`）。在这里检查，同一轮就能把 `contract_checks` 写下来；下一轮 `pre-step` 只负责把失败事实注入一次。这份契约已用 Inspect 的 Event 目录核对过。

### 3.2 语言契约放哪

原方案把它做成 `pre-step` 的逐轮 notice。这样每轮都会在会话流里多一条插件通知，用户看到的是持续刷新的小条；契约本身又几乎不变。

本版把它做成 **动态 system prompt section**：`systemPrompt.section` 的 `text` 可以是函数，每次装配时读一次 `language` 画像。契约在时每轮都在；契约撤掉（画像删除/归档）时下一轮就不再出现；不在会话流里留通知条。`contract_checks` 的检查行仍只在有失败时经 `pre-step` 注入一次，避免噪音。

这是对 `PLAN-v4.md` §5.2 的偏离，理由是可见噪音与「契约可撤」这两条；检查的落点（产物而不是「我已经注意了」）不变。

### 3.3 手动命令

`ctx.get('commands')` 提供 `register(definition)`；命令 handler 拿到 `invocation.agent`，运行时对象上有 `followup`（meow-memory 的 `/dream` 也这么用）。命令按预设作用域注册；服务在 `apply` 时还没就绪就每秒重试，最多 20 次，拿不到就只记日志，不影响自动反思/整理。

## 4 语言契约

### 4.1 契约来源

- 只取 `portrait` 里 `kind='language'`、未被 supersede、未 archived 的 active 行。
- 按 `at` 升序拼接，一行一条；最新一条在最后。
- 没有 `language` 画像就不启用：section 返回空串，检查不跑。
- 契约内容不写死在代码里；代码只提供检查谓词与提示格式。

### 4.2 检查对象

- 只检查助手自己的输出（`assistant/message`），不检查用户输入。
- 只检查**有文本、且没有 tool-call 块**的助手消息。工具调用中间的文本不检查；只认用户起的轮，插件任务轮（本插件反思/整理、meow-memory 反思）不检查。
- 只检查当前会话；`session.header.origin === 'subagent'` 跳过；`agentPreset` 明确不是 `inquiry` 的跳过。
- 检查结果写 `contract_checks`：`session_id`、`message_id`、`turn`、`contract_kind='language'`、`rule`、`pass`、`detail`。

### 4.3 三条规则（0.6.1）

1. `heading_latin`：ATX 标题（`#` 到 `######`）去掉行内代码后，若含 CJK 且不含拉丁字母，记 `pass=0`，`detail` 是标题原文；否则记 `pass=1`。只在该回复有标题时写行。
2. `terms_ascii`：行内代码里「看起来像标识符」的片段，若含 CJK，记 `pass=0`；纯中文术语（如 `` `根据` ``）不查。像标识符的判据：含拉丁字母，或含数字且带 `_` / `.` / `/` / `:`，且不含空白。只在该回复有这类片段时写行。
3. `english_repeat`：正文里连续 ≥8 个拉丁词、且该句没有 CJK 的句子，若与上一轮助手文本里的同一句（规范化空白后）逐字相同，记 `pass=0`；有长英文句但未复述的记 `pass=1`。没有上一轮文本时不检查。

**不做** `body_language` 的 CJK 比例。技术回答里英文术语、代码、书名很多，比例阈值误报率高；软检查先不做，等真实使用出问题再补。

### 4.4 检查行

- 下一轮 `pre-step` 若 `sessions.last_assistant_message_id` 对应的检查里有 `pass=0`，注入一行：
  `[语言检查] 上一轮 2 处（只报事实）：标题「…」没有拉丁字母；行内代码 `foo_中文` 含中文。`
- 每条助手消息的检查行只注入一次（`state.lastCheckShownFor`）。
- 没有失败就不注入。不写「你应该」「请改正」，不累计，不做 `3/5`。
- 检查行是 notice，不是助手回复；不进入 `contract_checks` 的通过率。

## 5 反思与整理的调度

### 5.1 自动反思

- 计数：非琐碎用户轮结束时 `turnsSinceReflect += 1`；琐碎轮（`好`/`继续`/`谢谢`）不计。
- 达到 `reflectEveryTurns`（默认 2）且距上次反思超过 `reflectCooldownMs`（默认 60s）才起反思轮；起成就清零，起不成保留计数下次再试。
- 反思轮本身不计入用户轮；反思失败/超时仍按原 `TASK_RELEASE_MS` 释放。
- `reflect=false` 时整条关掉。

### 5.2 手动命令

- `/inquiry-reflect`：立即排一轮反思；`rawInput` 非空时作为这次的重点附在 prompt 后；当前轮没结束或已在反思/整理中则返回错误。
- `/inquiry-dream`：立即排一轮整理；同样可带重点；只整理画像与形式案例，不改事件与线。
- 命令只排一轮，不绕过 `followup` 的会话轮机制；不会在命令里直接写库。

### 5.3 整理

自动整理（闲置三小时、避开峰时、`dreamDirty`）不变；手动整理不受峰时与闲置限制，但仍要求 agent 空闲。

## 6 改动面

| 文件 | 改动 |
|---|---|
| `contract.js`（新） | 纯函数 `checkReply(text, { previousText })`；三条规则；不 import DSH |
| `memory.js` | `languageContract()`、`recordContractChecks()`、`latestContractFailures()`；`sessions.last_assistant_message_id` 写入已有接口 |
| `preset.js` | 语言契约 section；`session/event` 检查；反思计数；`/inquiry-reflect`、`/inquiry-dream`；`startTask` 返回是否排入 |
| `package.json` | 版本 0.6.1；`files` 加 `contract.js`；test 脚本加 `contract.mjs` |
| `test/contract.mjs`（新） | 纯检查规则的表格测试 |
| `test/selfcheck.mjs` | 契约读取、检查写入/读取、`last_assistant_message_id` |
| `test/wirecheck.mjs` | section 注册、检查行注入、N=2、手动命令 |
| `test/migration-v4.mjs` | 不需要改；表未变 |
| `docs/*` / `README*` / `CHANGELOG` | 0.6.1 说明、命令、测试数 |
| `AGENTS.md`（工作区） | 0.6.1 状态；0.6.2 未开工 |

## 7 验收

1. 全量测试通过：`client-entry`、`selfcheck`、`wirecheck`、`migration-v4`、`standard-drift`、`contract`。
2. 空库没有 `language` 画像：契约 section 为空，不写 `contract_checks`，不注入检查行。
3. 有契约：一个中文标题的回复写入 `pass=0`；下一轮注入一次检查行；再下一轮不重复。
4. 反思：N=2 时第一轮不反思、第二轮反思一次；N=1 时保持每轮；`/inquiry-reflect` 在空闲时排入一轮，在运行中返回错误。
5. 手动整理：空闲时排入一轮；反思/整理进行中返回错误；不破坏闲置计时。
6. 真机重启后，求索模式的会话里能看到 `/inquiry-reflect` 与 `/inquiry-dream`；语言契约 section 在每个 step 装配时存在（可在日志或一次真实回复的检查行里核）。
7. 数据库：`PRAGMA user_version` 仍是 4；`contract_checks` 有行；`stats` 仍是 11 张表。

## 8 不做

- 不加表、不改 schema、不做 0.6.2 的动作栏/逐线确认。
- 不做 `inquiry_view`、查看器、Markdown 导出（0.7.0）。
- 不做 `body_language` 比例、不做 `3/5` 升级、不做遵守率。
- 不批量重写旧 `grounds`，不迁移旧事件。
- 不把命令做成 agent 工具：命令是用户动作，模型不能替用户触发。

## 9 施工结果（2026-12-10）

- 已落地：`contract.js`（三条纯检查规则）；`memory.js` 的 `languageContract` / `recordContractChecks` / `latestContractFailures`；`preset.js` 的动态契约 section、`session/event` 检查、每 N 轮反思、两个手动命令；`package.json` 版本 0.6.1。
- 脱机测试：`client-entry` 8 + `contract` 26 + `selfcheck` 137 + `wirecheck` 108 + `migration-v4` 31 + `standard-drift` 6 = **316**，全过。真机复测发现 meow-memory 反思轮的「## 记忆反思完成」被误判为中文标题；已加 `turnOrigin`（真实用户轮 / 插件任务轮），检查只覆盖前者，并补 3 项回归。
- 真机重启后已核：日志有 `/inquiry-reflect` 与 `/inquiry-dream` 注册成功；`contract_checks` 写入 6 行（turn 1/2/3/6），`sessions.last_assistant_message_id` 有值；失败行确实在下一轮 `pre-step` 注入。发现并修正一处：meow-memory 反思轮的「## 记忆反思完成」被误判为中文标题并注入检查行；现在按 `turnOrigin` 只查用户起的轮，修正后待再重启复测。

