# PLAN 0.6.2 — 动作栏

> 2026-12-10。0.6.2 只做动作栏：消息 → 理解线、逐线确认、消息级认可。不加表，schema 仍 v4。
> 前置：0.6.0 数据层、0.6.1 契约层已落地；`message_feedback` 与 `understandings.status` 在 0.6.0 已建好。

## 1 范围

做：

- 客户端注册 `conversation.chat.assistant-actions`，每条最终助手消息一个条目。
- 有理解线时显示「理解了」：点开这条回复的线，逐条「理解 / 不理解」。
- 消息级「认可 / 不认可」：没有行＝中性，再点已选的那项回中性。
- 宿主同源路由 `/api/dsh-inquiry`，只由当前用户调用；agent 没有确认工具。
- 真实用户轮结束时把本轮 `answer` 事件绑到最终 assistant message id；反思/整理轮继承上一条真实回答。
- 折叠在任务轮出现时派发 `dsh-inquiry:refresh`，让上一轮回答的动作栏重新取线。

不做：

- 不做一键全确认、不默认已理解、不做遵守率。
- 不做查看器、不做导出、不做 `inquiry_view`（0.7.0）。
- 不改 schema、不加表、不改 0.6.0/0.6.1 的数据形状。

## 2 宿主事实（2026-12-10 现测）

- Slot：`conversation.chat.assistant-actions`，`kind: list`，`scope: session`；ownerProps 是 `{ messageId }`；standardProps 含 `sessionId`。现有条目 order 10（feedback）、20（context-jump）。
- 客户端 bundle 有 `fetch`；包里也有 `host.call` 这个 builtin，但本版不用它：路由由宿主半边注册，路径只注册一次。
- 宿主半边（包根 `host.js`）是全局装配的；预设半边可能在每个会话各装一次。`webServer.register` 对重复 `(kind, path)` 直接抛错，所以路由放在宿主半边，不能放在预设半边。
- `webServer` 的 `WebResourceRoute` 是 `{ kind, path, resource: (Request, PeerScope) => Promise<Response> }`；`peer.principal.kind === 'owner'` 可用于只允许当前用户。
- `agent/pre-step` 的 `decision.messages` 只有本步 claim 的用户消息，拿不到最终 assistant message id；绑定必须在 `session/event` 的 `assistant/message` 上做。

## 3 绑定

### 3.1 真实用户轮

- `agent/pre-step` 看到新的真实用户消息时，记 `turnEventFloor = mem.maxEventRowId(sid)`。
- `session/event` 收到有文本、无 tool-call 的最终 assistant 消息时：
  1. `mem.bindAnswerEventsToMessage(sid, messageId, floor)`：把 `rowid > floor` 且 `message_id = ''` 的 `answer` 事件更新为这条消息 id。
  2. `state.lastAssistantMessageId = messageId`；`turnEventFloor = 0`；再走语言检查。
- 绑定先于语言检查；没有契约也绑定。

### 3.2 插件任务轮

- 反思/整理轮没有新的真实用户消息；`turnOrigin = 'plugin'`。
- `inquiry_record` 写 `answer` 且没有显式 `messageId` 时，默认取 `state.lastAssistantMessageId`（内存没有就取 `sessions.last_assistant_message_id`）。
- 这样反思补写的线落在上一轮真实回答上，动作栏能取到。

### 3.3 线 → 消息

`understandings.answer_event_id` 指向 `events.id`；查询：

```sql
JOIN events a ON a.id = u.answer_event_id
WHERE a.session_id = ? AND a.message_id = ?
```

不需要给 `understandings` 加 `message_id` 列，也不加映射表。

已知限制：一次反思覆盖两轮时，它写的 answer 都归到最后一条真实回答；更早那条回答的动作栏不会出现这些线。0.6.2 接受这个限制，0.7.0 的查看器再按真实问题域处理。

## 4 路由

`actions.js`：

```text
GET  /api/dsh-inquiry/action?sessionId=..&messageId=..  → { ok, lines, feedback }
POST /api/dsh-inquiry/line     { sessionId, messageId, lineId, status }
POST /api/dsh-inquiry/message  { sessionId, messageId, verdict }
```

- 只允许 owner；其他 peer 返回 403。
- `sessionState(sessionId) === null` 返回 404（不是问学会话；客户端不渲染）。
- 线级更新校验线属于该消息、且不是 `superseded`；只接受 `confirmed` / `rejected`。
- 消息级 `verdict` 只接受 `accepted` / `rejected` / 空；空＝删除回中性。
- 请求体上限 16 KiB；JSON 解析失败/字段为空返回 400。
- 失败不改状态；客户端只在 `{ok:true}` 后更新本地视图。

## 5 客户端

- `client.js` 在现有折叠之外注册 slot；组件拿 `{ messageId, sessionId }`。
- 挂载时 GET `action`；404/失败就渲染 null，所以标准模式不会出现按钮。
- 有可确认的线才显示「理解了」；有认可行时即使线被删也显示认可对。
- 面板用 fixed 定位，键盘 Escape 关闭，点外部关闭；按钮有 `aria-expanded` / `aria-pressed`。
- 折叠检测到任务轮时派发 `dsh-inquiry:refresh`；动作栏监听后重新 GET。只按任务轮集合变化派发，不跟每次 DOM 变动。
- 折叠加动作栏各用一份样式，前缀 `dsh-inquiry-`。

## 6 测试

- `test/actions.mjs`（24）：绑定、线查询、线级确认、消息级认可、跨会话拒绝、owner/非 owner、404/400/405、惰性 open。
- `test/wirecheck.mjs`（112）：路由注册在 host 半边；真实用户轮提交时 answer 绑到消息；反思轮继承上一条真实回答。
- `test/client-entry.mjs`（14）：客户端注册 slot、调用 `/api/dsh-inquiry/action`、`actions.js` 在发布文件里；VM 里跑一遍 `apply`，确认两个 slot 都注册。
- 全量：client-entry 14 + contract 26 + selfcheck 137 + wirecheck 112 + actions 24 + migration-v4 31 + standard-drift 6 = **350**。

## 7 真机验收（重启后）

1. 完全退出并重启 DSH（宿主半边与客户端 bundle 都要重新加载）。
2. 在求索模式里问一个会建理解线的问题；等回答与反思轮结束。
3. 回答下方的动作栏出现「理解了」：点开，逐条点「理解」；再点「不认可」/「认可」，确认再点一次回中性。
4. 刷新页面：线状态与认可仍在；旧消息的动作栏仍可读。
5. 标准模式下不应出现这组按钮；`GET /api/dsh-inquiry/action` 对非问学会话返回 404。
6. 同时验证 0.6.1 的 `turnOrigin` 修正：meow 反思摘要不再产生 `[语言检查]`。

## 8 回滚

- 代码回滚到 0.6.1 提交即可；0.6.2 没有 schema 迁移，库仍是 v4，`message_feedback` 可以留空。
- 已写的 `message_feedback` 与线状态不回滚也不影响旧版：旧版不读这两处。
