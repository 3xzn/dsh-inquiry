# Changelog

All notable changes to this plugin. One section per release, newest first; published sections are not edited.

## [2.0.3] — 2026-12-30

- 桌面学习视图可打开当前页的 Atlas、调取原文、刷新和返回列表。离线导出在同一只读快照中完成。第二读者适配层在提交反馈前重新核对读解版本和授权。
- Open Atlas from the desktop learning view, check original messages and refresh the filtered page. Offline exports use one read snapshot. The Second Reader adapter rechecks edition access before submitting feedback.

- 修复从标准模式切入求索后缺少反馈按钮、回复绑定和轮末反思的问题。宿主提供当前预设时以它为准，切回标准模式或卸载后旧工具不能写入。兼容范围下限调整至 DSH 0.4.0-alpha.1。数据库仍为 v7，记录协议仍为 0.6。
- Restore reply feedback and reflection after switching from Standard to Inquiry. Recheck the current host preset before writes and reject stale tools after unload. Support DSH starting at 0.4.0-alpha.1. No schema or protocol change.

## [2.0.2] — 2026-12-29

- 问学插件与随包 Inquiry Core 运行时改用 Apache-2.0。保留 `Copyright (c) 2026 3xzn`，并保留 DeepSeek Harness 预设与计划模式文本的 MIT 声明，见 `NOTICE` 与 `THIRD_PARTY_NOTICES.md`。数据库仍为 v7，记录协议仍为 0.6；2.0.0、2.0.1 的历史授权不变。
- The plugin and bundled Inquiry Core runtime now use [Apache-2.0](LICENSE). Attribution for DeepSeek Harness text is retained in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Schema 7 and protocol 0.6 are unchanged. Releases 2.0.0 (MIT) and 2.0.1 (MITNC-1.1) keep their original grants.

## [2.0.1] — 2026-12-29

- 问学插件和随包内核运行时改用 MITNC-1.1。数据库仍为 v7，记录协议仍为 0.6。
- Plugin and bundled Core runtime now use [MITNC-1.1](LICENSE). The original 2.0.0 distribution and original icon retain their [MIT notice](LICENSE-MIT).

## [2.0.0] — 2026-12-29

- 问学 2.0 换用新版内核 Inquiry Core，随包提供 MIT 运行时。新库默认使用 v7，既有 v6 库需先备份并离线迁移。记录协议仍为 0.6。
- New libraries use bundled Inquiry Core 0.6.0-dev.7 and SQLite schema 7. Protocol 0.6 stays unchanged. Existing libraries require explicit offline copy and review.
- Target DSH 0.4.0-rc.1 and Node 24+. Restore progress updates and top-level subagent tools, remove obsolete workflow packages, use ordinary web client loading and check npm and ASAR layouts.
- Preserve pending feedback across restarts, verify agent identity and owner access, include grounds on desktop and read current pin heads for notification delivery. See [acceptance and rollback](docs/CORE.md).

## [1.7.0-rc.1] — Superseded candidate

- Require a live owner principal on web reads and writes. Check authorization again after receiving a write request.
- Load the first native review from the authorized message on the isolated Core path. Reject aborted actions and stale controls.
- Read current judgments by message, keep cancelled notices out of the active queue and reuse the catalog connection. Preserve the original history and separate line understanding from reply endorsement.
- The standard bundle continues to use schema 6. Schema 7 requires explicit composition on a rehearsal copy. See [verification notes](docs/候选版验收.md).

## [1.6.2] — 2026-12-25

- When the first question has no recognized topic, recall only global portrait entries and language preferences. Manual browsing still includes all topics.
- On topic changes, bring in relevant portrait entries even without a teaching case or when resuming an earlier question.
- Share the portrait budget across categories, keep entries whole and return only the IDs of displayed entries. No database migration is required.

## [1.6.1] — 2026-12-23

- Review individual explanations and rate a saved reply in dsh-Go's native message menu or the Recent panel. Undo either choice independently. Stale taps cannot overwrite a newer selection.
- Offer a walkthrough once per library when a native session is active in Inquiry. The bilingual `inquiry_help` topic `go` and panel draft remain available on demand.
- Keep Web feedback in one compact button on phones and open the controls in a bottom sheet. No database migration is required.

## [1.6.0] — 2026-12-23

- The current DSH agent can curate a scoped Atlas, including titles, topics and explained connections across sessions. Use `inquiry_help` topic `atlas` for the installed script paths and workflow.
- Toggle the interpretation layer in the offline graph. Linked notes label agent interpretations separately. The original snapshot and library stay unchanged.
- The core now moves into maintenance. Further development focuses on compatibility and ecosystem projects.

## [1.5.2] — 2026-12-23

- Atlas uses object titles, offers finer subject groups and can show only grounds shared by distinct questions.
- Added optional, undirected hints for nearby questions in the selected portion of a session. Hints stay separate from stored relationships and Markdown backlinks.
- Small graphs compare several layouts for crossings, subject proximity and space. Enabling grounds uses the question map as a starting point.

## [1.5.1] — 2026-12-23

- Atlas now opens on a full offline graph. Explore groups, search explanations, trace a shortest connection, inspect a neighborhood or follow a ground back to each use.
- Added draggable nodes, pan and zoom, dark mode, local node links and a mobile detail panel. The tuning example now spans 21 questions across seven groups.
- Standalone exports embed the renderer and styles. Existing snapshots and the learning database stay unchanged.

## [1.5.0] — 2026-12-23

- Bundled Atlas, a working offline graph viewer with a synthetic tuning example, scoped graph exporter and linked Markdown notes.
- Added dsh-Go native contributions for compatible bridges, a read-only review panel, editable continuation drafts and touch-friendly web controls. Tested with a simulated bridge, pending physical device verification.
- Added bilingual question coaching and an editable Learning view draft for inferred questions. Only the learner can adopt a suggestion.
- Added `inquiry_review` across modes to organize question clusters, compare unresolved steps and trace shared or outdated grounds. No background task or schema change.

## [1.4.0] — 2026-12-23

- Introduce Inquiry through individual questions within one reply, shared grounds, and attempts before a hint. Updated both languages, the preset, plugin metadata and agent manual.
- Added `inquiry_batch` for atomic additions with positional ID references. The individual tools and database schema remain compatible.
- Reduced repeated prompt text, scoped reflection lookups and avoided resending reviewed reply indexes. Kept the default schedule, model, manual review and source checks.
- Documented how to diagnose missing local plugin archives during a desktop profile install.

## [1.3.2] — 2026-12-22

- Original AI replies opened from the learning view now render through DSH's shared Markdown renderer, so headings, lists, tables, fenced code and TeX math display as formatted content instead of raw source. The user's own message stays literal for exact reading.
- If an older host does not expose `MarkdownText`, the original view falls back to plain text. The browser regression checks the Markdown path, localized labels and literal user text; the nine unit suites remain at 740 checks.

## [1.3.1] — 2026-12-22

- Added a bilingual manual for DSH agents. The new `inquiry_help` tool looks up individual sections in any mode without opening a learning library.
- Documented how to teach, resume, check sources, correct records and export notes. The guide to ecosystem projects separates built-in experiences, a working export example and ideas for new viewers.
- Added tests that run examples from the manual against a temporary library, including tracing a shared ground back to multiple questions. The database schema and graph protocol are unchanged.

## [1.3.0] — 2026-12-22

- Added English to the sidebar, learning view, search, filters, feedback, original-message checks and folded maintenance turns. Switching the DSH interface language preserves the active search.
- Localized the teaching protocol, reflection and review, all 13 tools, both commands, library diagnostics and Markdown snapshots. The preset picker uses a shared bilingual name. Restart DSH to reload host language settings.
- Added English resume and fresh-start phrases, language preferences, interdisciplinary tag inference and case-insensitive English tag matching. Quotes and recorded tags remain unchanged. Schema 6 and graph API v1 are unchanged.
- Added an [English guide](docs/GUIDE.en.md), [API reference](docs/LIBRARY.en.md), [plugin details](docs/DETAIL.en.md) and synthetic English screenshot. The nine suites now run 725 checks. Browser and installed-host tests cover both languages separately.

## [1.2.4] — 2026-12-22

- Rewrote the installation steps in both READMEs and the Operations guide around two DSH-managed routes: a person uses **Plugins → Add plugin** with `github:3xzn/dsh-inquiry`, and an Agent uses `plugin_manager` `install_bundle` with the same target. Neither route needs a manual ZIP download; cloning and adding the local directory path remains for development and offline copies.
- Documented the post-install **Enable now** and restart prompts, and the uninstall-then-install update step. No runtime, protocol or schema changes; tests remain 687.

## [1.2.3] — 2026-12-22

- Added [a worked example](docs/EXAMPLE-graph.md) of a viewer built outside the plugin: the 2026-12-22 mathematics exploration, exported as 20 Obsidian-ready notes and a self-contained interactive graph with a grounds layer. The page records the data flow, view model, layout and interaction choices, and which parts were specific to that snapshot.
- Both READMEs now show the example under the section on making the collection your own or building another tool: the notes in Obsidian, the standalone graph, the detail panel after selecting a node, and the graph with its grounds layer open.
- Packaged the `docs/example-*.png` screenshots and gave them a 384 KiB ceiling in the pre-commit check. No runtime, read protocol or schema changes; tests remain 687.

## [1.2.2] — 2026-12-22

- Made 范围 and 标签 searchable in place. Scope searches session topics, times and ids; remaining options update as you type, with arrow keys, Enter and Escape supported.
- Tag filtering now accepts multiple tags as removable chips. The picker stays open while you add more, marks already selected tags, ignores duplicate additions, and sends the selection as repeated `domain` parameters.
- Multiple selected tags intersect: a record must contain every selected tag, and repeated tags are deduplicated in the view model and host route. Existing single-tag callers remain compatible.
- Added client, route, view-model and browser coverage for search, keyboard selection, repeated parameters and duplicate prevention. Refreshed the README screenshot. Database schema remains at version 6.

## [1.2.1] — 2026-12-22

- Rewrote both introductions around learner-directed study, the distinction between understanding a proof and discovering an idea, and the teaching choices that carry across sessions.
- Documented the learning workflow, all thirteen tools and both manual commands. Aligned the preset, plugin cards, implementation notes and contributor guidance with the project's purpose.
- Added a documentation check against registered tools and command names. Teaching behavior, the read protocol and database schema remain unchanged.

## [1.2.0] — 2026-12-22

- Fixed multiple map entries for a record with several subjects or spelling variants. All tags still work as filters.
- Renamed 主轴 to 分组. Map mode explains and disables equivalent choices. Other reading modes restore the previous grouping.
- Added 只看 to combine questions, grounds, connections and results with a subject, session, set or search. Selecting a map object opens its index.
- Refreshed the plugin icon and bilingual introductions. The browser test reproduces the cross-disciplinary example in both READMEs. Removed a private machine path from the earlier changelog.

## [1.1.0] — 2026-12-22

- Added the v1 graph read model for Node clients, DSH resources and the global `inquiry_graph` tool. Existing schema 6 libraries remain compatible.
- Added primary and related tags with separate recorded and inferred values, multi-term search, paging and a compact topic index.
- Added on-demand text lookup for each side of an exchange. Historic quote matches, tentative replies and saved excerpts carry distinct labels.
- Added coverage for read-only access, tag derivation, paging, session lookup, original messages and browser interactions.

## [1.0.1] — 2026-12-21

- Moved 学习视图 to the native DSH sidebar and main panel to prevent the composer from clipping the viewer.
- The page opens across sessions, offers a session selector and refresh, and responds to the width of its own panel. Conversation feedback and task folding remain in chat.
- Added tests for slot registration, scope switching, stale responses and scrolling under a constrained composer.

## [1.0.0] — 2026-12-21

- The learning protocol accepts open-ended objects and preserves unformed experiences, learner attempts and responses to hints. Trace can retrieve individual event kinds and search grounds and sources.
- Explicit return requests recall up to three prior questions with context. Review distinguishes unanswered questions, answers without a line, unconfirmed explanations, reported gaps and grounds requiring review.
- Individual feedback can be withdrawn and inspected. Message approval remains independent. Reflections can bind new records to recent replies without guessing across multiple turns.
- The responsive viewer supports pending and object filters, alternatives, ambiguous follow-ups and original evidence. Markdown exports record the view parameters and source identifiers.
- Schema v6 adds line feedback history. Existing versioned event libraries receive a verified pre-migration snapshot. The v5 upgrade preserves provenance and skips legacy reconstruction. Newer schemas are refused.
- Eight suites share a test harness and README count guard. Added installed-host and browser checks, a release guide and a 20 KB pre-commit check for new files. Earlier design plans remain in Git history.

## [0.7.3] — 2026-12-11

DSH 0.2.3 compatibility and the question layer: where a question came from, an explicit follow-up edge, saved question sets, and notes. Schema v5 (additive).

- **The preset could not mount on DSH 2.0.25.** The app ships dsh 0.2.3-alpha.4, where `@deepseek-ai/dsh-tool-office` became `@deepseek-ai/dsh-tool-document` and `tool-cordis` joined the standard list. The preset still declared the old package, so `mountPreset` threw `ModuleNotFoundError` and the whole 求索模式 failed to activate. The list now mirrors `standard.patch.yml` of 0.2.3. `test/standard-drift.mjs` now also checks every plugin package against the installed `node_modules` — the old comparison only matched ids, which is why the rename passed the test while the preset was dead.
- **A question is only offered for confirmation when he asked it.** `events.source_kind` is `he_asked` (he really asked), `reconstructed` (the model distilled it from a statement) or `unknown` (legacy). The reflection prompt now starts from "is he asking at all?" and the learning protocol states the rule; `inquiry_record` refuses a `question` without `sourceKind`. The action bar renders only `he_asked` lines; reconstructed and legacy questions stay in the library and in the view. Migration marks every existing question `unknown`; nothing is deleted.
- **Follow-up chains are explicit edges.** `events.follows` is valid on `question` only and must point at an existing `question` or `answer`. The reflection prompt tells the recorder to set it when a question continues the previous one, and not to infer it. The `followup` view axis now builds real chains: unanswered questions stay in the chain, chain entries carry their level, and a question without an edge is marked 未标追问 instead of being grouped by object.
- **Question sets (`PD-0155=D`).** `question_sets` and `question_set_items` store a named selection of question ids — an index, not a hierarchy. `inquiry_set` creates, adds, reads, lists and removes sets (removing a set keeps the questions); `inquiry_view` and `GET /api/dsh-inquiry/view` accept `set`; the viewer shows one chip per set and filters through the same view model.
- **Notes in `artifacts/` (`PD-0159=A`).** `inquiry_note` renders a view as Markdown, prepends generation time, axis, depth, scope and a rebuild line, appends the source line/question ids, and writes into `$DSH_HOME/storages/dsh-inquiry/artifacts/` with a timestamped, sanitized file name.
- **Schema v5 is additive.** Existing v4 libraries migrate after a `VACUUM INTO` backup with an `integrity_check`; `events` gains `follows` and `source_kind`, and the two set tables are created. The live library (149 events / 57 questions / 65 lines after migration) migrated with backup `learn.v4-backup-2026-12-11T16-01-18-630Z.db`; old questions have no `follows` edge and are marked `unknown`.
- Tests: `client-entry` 33, `contract` 26, `selfcheck` 150, `wirecheck` 128, `actions` 37, `views` 31, `migration-v4` 33; total 438. `standard-drift` is 7 when a DSH install is present.
- Browser check: the real client bundle with React 18 in a local fixture; 学习视图 opens, 问答 renders lines, 追问 renders a three-question chain (levels and 未答), 地图 renders domain groups (the map groups now carry `title`, which the viewer needed), and switching 地图 → 索引 does not crash. Screenshots: `dsh-inquiry-viewer-qa4.png`, `dsh-inquiry-viewer-chain.png`, `dsh-inquiry-viewer-map3.png`, `dsh-inquiry-viewer-index.png`.

## [0.7.2] — 2026-12-11

A crash in the viewer, found on the live build.

- **Switching back from 地图 crashed the panel.** `buildView` returns map groups without `entries`; the client switched the depth immediately but kept the previous model until the new request resolved, so rendering the new depth against the old model read `group.entries.length` on `undefined` and threw. The panel now shows 载入中… while the model's `depth` does not match the selected depth, and the entries loop tolerates a missing array.
- Regression: `client-entry` renders an index-depth view whose model is map-shaped and requires no throw plus 载入中; the same case against the 0.7.1 client throws the exact TypeError.
- Browser check: a local fixture mounting the real client bundle with real React 18 against the viewer, clicking 学习视图 → 地图 → 索引; the 0.7.1 client logs three TypeErrors, 0.7.2 passes. The fixture was a working check, not a shipped one.
- Tests: `client-entry` 29; total 412.

## [0.7.1] — 2026-12-11

The reference viewer over the 0.7.0 view model. No schema change.

- **A viewer in the composer dock.** `client.js` registers `dsh-inquiry-viewer` in `conversation.composer.dock` (session-scoped): it stays hidden until `GET /api/dsh-inquiry/view` confirms the session is an inquiry session (404 for any other preset), then shows a "学习视图 · N" pill. The panel switches the four axes (时间 / 问答 / 追问 / 主题), the four depths (地图 / 索引 / 论证 / 发生) and the scope (本会话 / 全部会话), and renders the groups and entries of the model. Escape closes it.
- **The viewer is the reference, not the only one.** The host route returns the same `buildView` model that `inquiry_view` renders as Markdown; another plugin can replace the panel and keep the model.
- **Same-session gate as the action bar.** A session the library does not know gets 404, so the pill never appears in standard sessions.
- **Not in this slice.** Question sets (`PD-0155=D`, needs schema v5) and artifacts note export (`PD-0159=A`) move to 0.7.2.
- Tests: `client-entry` (28, viewer gate and tabs) + `actions` (35, view route); total 411.

## [0.7.0] — 2026-12-10

The first slice of the use layer: a view model and one read-only view. No schema change, no client change.

- **`view.js` separates shape from rendering.** `memory.viewRows()` reads sessions, lines (with the question text), line grounds and line links once; `buildView(rows, options)` filters, groups and truncates; `renderView(view)` is the reference Markdown rendering. Another viewer replaces `renderView` and keeps the model.
- **Four axes (`PD-0157=C`).** `time` groups by day, newest first; `qa` groups by reply (several questions on one message stay together); `followup` groups by object in time order; `topic` groups by the first domain.
- **Four depths (`PD-0154=A`).** `map` is the domain/session map with counts; `index` adds question + one-line result; `argument` adds grounds, connection and open items; `genesis` adds quote, intent, object type, domains, line relations and ids (line / answer / message).
- **Counts and scope.** Sessions, lines, grounds, unconfirmed / confirmed / rejected lines, open items. `domain` and `sessionId` only filter; they are not a hierarchy. Superseded lines are left out of the view and stay readable through `inquiry_read`.
- **New host tool `inquiry_view`.** Read-only and global like the other five; `axis`, `depth`, `domain`, `sessionId`, `k`.
- **Not in this slice.** The interactive reference viewer (`PD-0153=C`), question sets (`PD-0155=D`), and note export to `artifacts/` (`PD-0159=A`). They need new UI and a schema v5, and are the 0.7.1 scope.
- Tests: `views` (26) + `wirecheck` (122, now six host tools); total 400.

## [0.6.4] — 2026-12-10

Defects found on the second real session, fixed.

- **The bar only appears in inquiry sessions.** 0.6.3 removed the "is this an inquiry session?" gate so the message-level pair could render before the line query; the client bundle is loaded for the whole profile, so standard sessions grew the same 认可 / 不认可 pair. The component now stays empty until the host route answers 200 (session confirmed), hides on 404 (another preset), and stays unknown — retrying on `dsh-inquiry:refresh` — when the route is temporarily unavailable.
- **Writes stopped failing with 没有保存.** The host's resource routes admit GET/HEAD only: `serveResource` answers every other method with 405 before the handler is called, so the three POSTs never ran and the client showed its failure label. Reads keep the resource route (`GET /api/dsh-inquiry/action`); writes now use exact node handler routes (`POST /api/dsh-inquiry/line`, `POST /api/dsh-inquiry/message`). The write handler checks POST, same-origin `Origin`/`Host`, JSON body size, and returns 404 for a session the library does not know.
- **理解了 renamed 理解与否.** The line-list button now reads 理解与否; 已理解 / 理解 n/m still summarize partial confirmation.
- Tests: `client-entry` 22 (three-way gate, label) + `actions` 30 (handler-route writes, cross-origin refusal) + the existing suites; total 373.
- Confirmed on the live build: the 【本轮契约】 digest is injected before every real user turn.

## [0.6.3] — 2026-12-10

Defects found on the first real session, fixed.

- **The action route waits for `webServer`.** The desktop composition mounts its web server after startup, so a one-shot `ctx.get('webServer')` during `apply` returned nothing and the route was never registered — the client fetched, got 404, and rendered nothing. The host half now uses `ctx.inject(['webServer'], …)`, logs the registration, and keeps the one-shot probe only as an offline-test fallback.
- **The message-level pair always renders.** The bar no longer waits for the line query: 认可 / 不认可 appear as soon as the message is finalized, and 「理解了」 is added when the lines arrive. A failed write shows "没有保存" instead of silently keeping the old state.
- **Chinese session names.** The host's first-prompt title provider returned an English title for a Chinese session ("Android system architecture overview"). The preset now renames such a session from its first question's object — only when the title came from the provider and contains no CJK, and never when the user renamed it.
- **Soft `search_first` check.** A reply that names a URL, a version number (`API 34`, `Android 15`) or a year ≥ 2025 while the turn made no search tool call records one fact with `contract_kind = 'norm'`; the next turn shows it in the same 【契约检查】 line. The learning protocol now states the norm explicitly instead of assuming it.
- **The action bar no longer crashes its slot.** The component was defined outside the module factory and referenced a global `React`, which does not exist in a client bundle; the host logged `slot.crashed` and the bar never appeared even after the route fix. The factory now hands its React to the component, and the client-entry test renders it with a stub React.
- **Plugin task turns are classified by source, not by text.** meow-memory's reflection task arrives as a user message with `source.kind = "plugin:meow-memory"`; the old code counted it as a real user turn, checked its reply and overwrote `lastAssistantMessageId`, so the real reply's failures were never injected. A real user turn now requires at least one non-plugin user message.
- **A contract digest on every real user turn.** The 0.6.1 design injected a failure line only after a failing reply; the failure then depended on the next pre-step finding it. The digest now goes in front of every real user message: the active language contract (if any), the standing "search before external claims" rule, and — only when the last reply failed — the specific failures. This is what the v4 plan described; 0.6.1 had shipped a weaker version.
- Tests: `client-entry` 16 + `wirecheck` 120 (route-inject path, search check, title hint, plugin-turn classification, per-turn digest); total 360.

## [0.6.2] — 2026-12-10

- **Action bar.** One `conversation.chat.assistant-actions` entry per finalized assistant message. It shows "理解了" only when the message has understanding lines (a click opens the line list for per-line 理解 / 不理解), and a message-level 认可 / 不认可 pair. Clicking the selected verdict again returns it to neutral. There is no "confirm all" and no default confirmation.
- **User-only wiring.** The client calls a same-origin resource route registered by the host half (`/api/dsh-inquiry`), not an agent tool. The route accepts only `peer.principal.kind === 'owner'`; line confirmation writes `understandings.status`, approval writes `message_feedback`. The agent can record lines but cannot confirm them.
- **Message binding.** When a real user turn commits its final assistant message, the host binds the answer events written during that turn to that message id (`events.message_id`). A reflection/consolidation task turn inherits the last real reply's message id for answers it creates. The action bar maps message → answer event → lines; no new table and no schema change.
- **Client refresh.** The client fold dispatches `dsh-inquiry:refresh` when a task turn appears, so an action bar for the lesson reply refetches after reflection has written its lines.
- **Neutral by default.** No feedback row means neutral; a line stays `proposed`/`open` until the learner confirms it. A fresh message with no lines and no feedback renders no action, so task summaries and ordinary replies do not grow an extra pair of buttons. (Superseded in 0.6.3: the message-level pair always renders, because the line query is asynchronous.)
- Tests: `client-entry` (14) + `contract` (26) + `selfcheck` (137) + `wirecheck` (112) + `actions` (24) + `migration-v4` (31) + `standard-drift` (6) = 350 checks.

## [0.6.1] — 2026-12-10

- **Soft language contract.** Active `language` portraits are assembled into a dynamic `【语言契约】` prompt section, so the contract is present on every step and disappears on the next step after the portrait is archived or deleted. It is not a per-turn chat notice: the contract section is prompt-side, so it does not add a visible row every turn. This follows `PD-0160=B` (fact only, no gate).
- **`contract_checks` is wired.** The host gives `agent/pre-step` only the user messages claimed by that step, so the old plan's "check the previous reply at the next pre-step" could never see the reply. The check now runs on the `session/event` feed for `assistant/message`: text-only final replies on real user turns are checked; tool-call steps and plugin task turns (this plugin's reflection/consolidation, meow-memory's reflection) are skipped by tracking who started the turn. Three rules are recorded: `heading_latin` (a Chinese-only heading is a fact), `terms_ascii` (identifier-like inline code containing CJK), and `english_repeat` (a long English sentence copied from the previous reply). The body CJK ratio is deliberately not checked, because technical answers would produce false positives.
- **One factual line, no scolding.** If the last assistant message has failures, the next `pre-step` injects one `[语言检查]` notice with the exact heading / code span / sentence and the words "只报事实". It is shown once per assistant message; there is no `3/5` escalation and no compliance rate.
- **Reflection every N turns.** Automatic reflection is no longer started after every substantive turn. The default is every 2 substantive turns (`reflectEveryTurns`), with the existing cooldown as a floor; a failed start keeps the count for the next turn. `reflect=false` still disables the whole path.
- **User-invoked reflection and consolidation.** `/inquiry-reflect` and `/inquiry-dream` are registered through the host command service (namespaced so they do not collide with meow-memory's `/dream`). They enqueue the same task turn as the automatic path, accept an optional focus line, and refuse while a turn is running or a task is already in flight. Commands only enqueue; they never write the library directly.
- **No schema change.** `PRAGMA user_version` stays 4; `contract_checks` and `message_feedback` were already created in 0.6.0. 0.6.2 still adds no table.
- Tests: `contract` (26) + `selfcheck` (137) + `wirecheck` (108) + `migration-v4` (31) + `client-entry` (8) + `standard-drift` (6) = 316 checks.

## [0.6.0] — 2026-12-09

- **Data layer.** Schema v4 adds `understandings` (question → grounds → connection → result), `grounds`, `understanding_grounds` and `line_links`. `events` gains `intent`, `source_event`, `quote_start/end`, `needs_split`, `needs_review`, `supersedes` and `message_id`; `sessions` gains `last_assistant_message_id`; `portrait` gains `status`. `contract_checks` and `message_feedback` are created but not wired yet, so 0.6.1 and 0.6.2 add no tables.
- **Migration v3 → v4.** A `VACUUM INTO` backup is verified before any change. `sessions` is not renamed; v1's rename is limited to `userVersion < 3`. The migration writes 27 legacy lines for old answers and marks multi-question / same-as-quote questions. Old `grounds` text stays on the event: no legacy ground rows are created, so the first ground set is not filled with opaque paragraphs.
- **Tools.** New `inquiry_ground` (one reusable ground; `supersedes` for reflection) and `inquiry_line` (`add` / `link` / `revise`). `inquiry_record` no longer requires `answerTo`, accepts free-text `objectType` + `intent`, and stores a question's quote/span through an utterance. `inquiry_open` returns four groups; `inquiry_trace` covers lines and grounds; `inquiry_read` accepts `line` and `ground`; `inquiry_forget` accepts both, refuses rows with live replacement relations, and `all` clears every table.
- **Not in this release.** No client change, no language check / `contract_checks` writes, no action bar / `message_id` derivation, no `inquiry_view` or viewer. Those remain 0.6.1, 0.6.2 and 0.7.0.
- Tests: `migration-v4` (31 checks) plus the existing `client-entry` (8) / `selfcheck` (125) / `wirecheck` (78) / `standard-drift` (6) suites; the migration was dry-run on a copy of the live v3 library (83 events, 7 sessions, 27 legacy lines, 0 legacy grounds).

## [0.5.9] — 2026-12-05

- **The client half is actually served now.** The host turns a Loader row into a client bundle only when the row's name is exactly the package name; subpath rows such as `dsh-inquiry/host` and `dsh-inquiry/preset` are skipped, so `dsh.client` is never read and `client.js` never reaches the browser. The fold has shipped since 0.5.0 and had never run. The bundle patch now mounts the bare package name, resolved to the host half (`exports["."]` and `main` are `host.js`); `./preset` stays a separate export. New `test/client-entry.mjs` pins the wiring.
- **Two-session demo.** `docs/DEMO.md` is a desensitized transcript of the 2026-12-05 session pair: the three portraits written in the first session, the injection at the second session's first turn, and the two places where the answer's opening and structure followed that injection (no discipline intro; the counterexample / half-approacher / gap form taken from a case).
- Host behaviour is unchanged: same tools, same preset, same library, same fold code.
- Tests: 86 + 62 + 6 + 8; the browser fixture is 23 checks.

## [0.5.8] — 2026-12-05

- **Public-docs cleanup.** Shipped docs no longer contain machine paths, session ids or internal decision numbers. The provenance note says the internal decision log lives outside this repository; it is not needed to read the argument.
- **The blueprint is self-contained and genetic.** `docs/INTENT.md` now states its own thesis, argument chain and quoted words instead of relying on file line numbers or record coordinates. The account of understanding follows the author's own order — object → question → grounds/connection → answer — and derives the knowledge point/idea split from the different questions and the different activity each requires, not from two levels of one object. `docs/DESIGN.md` gains a one-page summary of the design so the implementation note can be read on its own.
- **Privacy wording corrected.** The READMEs now say the library stores the learner's exact words, is not encrypted, and that deletion is irreversible. They also separate the local library from the conversation, which still goes to the configured model provider; the plugin itself makes no network calls.
- **Contributor and security files.** Added `CONTRIBUTING.md` and `SECURITY.md`; `package.json` ships the changelog and both new files.
- **Install instructions.** `plugin_manager` is labelled as an agent tool, with the desktop plugin-market path and the agent-run commands separated from shell commands.
- No runtime code changes. Tests: 86 + 62 + 6; the browser fixture is 23 checks.

## [0.5.7] — 2026-12-05

- **The client fold now runs on the host's real flow container.** 0.5.6 looked for `[data-slot="conversation.chat.flow"]`; the host renders `div[data-chat-flow]` inside `[data-conversation-scroll]`, so `flowOf()` returned `null` and the fold never fired. The 0.5.6 fixture used the same wrong selector, which is why its checks passed. The fixture now uses the real markup; this is the regression the fold needed.
- **Nested process-group rows are scanned too.** A task turn's assistant reply can sit inside a `turn-process` group whose body is a nested `div[data-chat-flow]` (`ChatGroupSeat.tsx:203`). 0.5.6 only looked at the flow's direct children, so the trigger row was found but the reply was not. `rowsOf()` now scans descendants; the fixture puts the reflection reply inside a nested group.
- **Inquiry-specific task replies.** The reflection prompt now ends with `问学反思：已补记 N 条` / `问学反思：无需记忆`; the consolidation prompt with `问学整理：…` / `问学整理：无需整理`. The client recognises those prefixes and skips a `turn-trigger` whose only reply is a meow-memory `无需记忆`. Replies from 0.5.6 and earlier (`已补记` / `整理：`) still fold for continuity; the shared no-op strings `无需记忆` / `无需整理` do not.
- **Language portraits are global.** `portraitView({topic})` always includes `language` entries, with their topic label; `boundary`, `goal`, `state`, `self` and `observation` keep the topic filter. A language preference recorded in a philosophy session is no longer dropped from the next one.
- **Docs for the two public decisions.** The READMEs state the Chinese-first scope of the preset itself (the English locale covers the plugin card only) and record that the icon is a tracing of the author's own reference image (MIT). Both decisions are recorded in the author's internal decision log, outside this repository.
- Tests: selfcheck 86, wirecheck 62, standard-drift 6; the browser fixture is 23 checks and now fails if the flow selector regresses to `data-slot`.

## [0.5.6] — 2026-12-05

- **Client fold fixed for the real host.** A `followup` task turn is rendered as `turn-trigger`, not `context`; `data-context-summary` only exists on `context` rows, so the 0.5.0 match never fired. The fold now recognises a task turn by its `turn-trigger` row plus the assistant's fixed one-line reply (`已补记` / `无需记忆` / `整理：` / `无需整理`), and skips turns with user/steering rows or other plugins' triggers. The browser fixture now uses the real markup.
- **Consolidation no longer re-arms forever.** A `dreamDirty` flag is set by a substantive user turn and cleared when a dream starts; `armDream` does nothing when it is false. A real user turn clears the pending idle timer, so a dream cannot fire mid-turn. Peak-hour delay is computed to the end of the window instead of adding another three hours.
- **Short real messages are no longer skipped.** `isTrivial` drops the `< 8` length rule; a seven-character question still gets a reflection. A per-turn `turnSubstantive` flag replaces the last-message check, so a trivial steer no longer cancels a substantive turn. Subagent sessions are excluded from the idle scheduler.
- **Data integrity.** `answer` events must carry `answerTo` pointing at an existing `question`; only `answer` events may carry `answerTo`; `supersedes` and `methodRef` must point at existing rows. `inquiry_open` only counts `kind='answer'` as closing a question and also lists the `open` text of events. Deleting a correction is refused (it would revive the statement it superseded); deleting a superseded row clears the pointer.
- **Topic-scoped portraits.** The portrait view labels every entry with its topic and excludes entries from a different topic when a topic is known, so a semiotics boundary is not injected unlabelled into a maths session.
- **Release engineering.** `engines.node` is `>=22.13.0` (`node:sqlite` is unflagged from 22.13); `peerDependencies` is no longer marked optional; `files` ships the tests; the drift check takes `DSH_INSTALL_DIR` instead of a hard-coded machine path.
- Tests: 80 + 62 + 6.

## [0.5.5] — 2026-12-05

- **Restored the project name to 问学.** 0.5.4 renamed the Agent preset's display name to 求索模式, but the same string was also applied to the READMEs, docs, locale titles, the protocol header, task summaries, logs and package metadata, which changed the project's Chinese name. 0.5.5 keeps 求索模式 only as the preset display name.
- The project, package, preset id, tool prefix and storage are 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. The preset picker and the README install line still say 求索模式.
- The positive introduction and the openness/compatibility framing from 0.5.4 are unchanged.
- Tests: 66 + 58 + 6.

## [0.5.4] — 2026-12-05

- **The preset is named 求索模式** instead of 问学 (`cordis.patch.yml`, `locale/*.json`). Preset id `inquiry`, package `dsh-inquiry`, tool prefix `inquiry_*` and the storage path are unchanged, so existing libraries keep working. A session still cannot move across preset ids.
- **The introduction no longer defines the mode by absence.** The preset description says what it does and names courses, levels, progress and exams as forms the learner can choose. The "no courses, no levels, no progress" clause is gone.
- **Openness replaces prohibition in the protocol and the docs.** The protocol now asks the agent to take up a course, a level, a progress view or exam preparation when the learner wants one, and to work alongside other learning plugins that provide them. The failure INTENT §7 guards against is stated as closure (one form becoming the only way), not as courses being wrong. The anti-closure decision is kept and read through the 2026-12-05 16:08 instruction, recorded verbatim in `docs/INTENT.md`.
- **A compatibility section** in both READMEs, `docs/DESIGN.md` and `docs/DETAIL.md`: other learning plugins keep their own state; this library does not copy it; installing or removing plugins inside the preset still goes back to Standard mode.
- **Docs edited for plain prose**: the humanizer-zh pass removed filler, redundant bold and catchphrase constructions while keeping every claim, source and quoted line.
- The client fold recognises the same summaries with the new name; the marker strings and the fold regex are unchanged.
- Tests updated for the new protocol wording, plus guards that the preset is named 求索模式 and that the old blanket prohibitions are gone: 66 + 58 + 6.

## [0.5.3] — 2026-12-05

- **The icon is now a tracing of the author's reference image**, not another interpretation. He supplied a 1024² image — white 「门」 and question mark on a dark plate with a rim — and asked for an exact copy with colour as the only freedom. Geometry was measured from it (bright mask, connected components, row/column runs) and rebuilt as flat paths: field, plate, rim, 竖, 横折钩, 点, question mark, dot.
- **Checked numerically**: at 512 px the icon's white mask against the reference's gives IoU 0.936, bounding boxes within 0.07 unit. The missing 6 % is the reference's bevel and drop shadow, which a flat icon does not carry.
- The icon carries its own dark field (`#0C0C0C`) because the reference does; that breaks the "transparent field, no tile" rule on purpose, since the author's explicit instruction outranks it. One removed `<rect>` restores a bare mark.
- `docs/DESIGN.md` §8 rewritten around the reference and its numbers; the earlier rules (weight contrast, tucked dot, warm frame / cool mark) are marked superseded so they do not come back.
- Sizes checked at 20 / 24 / 36 / 48 / 96 px on light and dark backgrounds.

## [0.5.2] — 2026-12-05

- **Icon redrawn from the character instead of from memory.** 门 is three disconnected strokes — 点, 竖, 横折钩 — with the gaps the typeface actually has, measured from Microsoft YaHei UI: the 竖→横折钩 gap is 0.265 of the ink width, the 点 is 0.23 × 0.20 of it. The previous version had welded the dot into the corner; the author read that as connecting strokes the character keeps apart.
- **Uniform stroke weight**, 2.0 units inside a 19.6 × 22.8 ink box. The old thin-left / heavy-right contrast reads as a picture frame at row size.
- **The question mark follows a spec** instead of a hand-drawn arc: width 0.505 H, stroke 0.12 H, elliptical bowl with ry/rx = 1.1, flat-cut terminal and stem, dot 0.15 H with a 0.13 H gap. The previous shape was called distorted, and it was: a circular bowl with a short tail is not a question mark.
- **Warm frame, cool mark.** 朱 `#E8551F` for 门 and Klein blue `#002FA7` for the question, the safety-orange / IKB pair of the Swiss palette. The old cold frame with an amber mark had the two colours fighting.
- `docs/DESIGN.md` §8 now carries the spec and the reasons; the numbers there are what the icon is generated from.
- Checked at 20 / 24 / 36 / 48 / 96 / 160 px in a browser, on light and dark, next to installed plugin icons.

## [0.5.1] — 2026-12-05

- **Thesis wording.** The one-sentence thesis now reads 「探索新时代的开放、个性化、多学科与领域自由交叉的人机交互学习范式」 — the leading 「自由、」 was dropped by the author. Updated in `docs/INTENT.md`, both READMEs and the package description.
- **New icon.** A blue 「门」 frame (left stroke, top-turning-hook, and 门's own dot) with one amber question mark inside, its dot round again: 门 + ? reads as 问. Frame strokes carry a calligraphic weight contrast — thin left and top, heavier right-with-hook — and the question mark keeps at least a unit of air from the frame; the first pass read as a picture frame with a sticker. Drawn at 36×36 on a transparent field, flat colours, legible at row size; the old book-with-ribbon icon said "reading", not "asking".
- **README opening.** Icon, title, the one-sentence thesis, a prominent 简体中文 / English switch and a row of badges (license, version, DSH, Node, tests) come first, so the two language files share one entry point. The English README carries the thesis in English only — a Chinese quotation would leave non-Chinese readers without the sentence that matters most.

## [0.5.0] — 2026-12-05

- **Blueprint written down.** `docs/INTENT.md` now holds the project's thesis, what it refuses, and what has no single criterion, with its argument and the author's quoted words. README and `docs/DESIGN.md` were rewritten around it; the four tables are presented as supporting structure, not as the point.
- **Client half.** `client.js` folds the reflection and consolidation task turns into one status row in the chat flow, collapsed by default. It recognises a task turn by its rendered summary (`问学 · 学习反思（轮末）` / `问学 · 学习记忆整理（闲置）`), groups rows by `data-chat-turn`, and hides them with one attribute selector. Fails closed: no match, no change. `dsh.client` added to the manifest.
- **`inquiry_forget`.** Delete one event/portrait/method/material by id, or empty the whole library when `confirm` is literally `DELETE-ALL`. Scoped to the preset; the host half stays read-only. Reported ids make deletion verifiable.
- **Standard-drift self-check.** `test/standard-drift.mjs` compares the preset's child list with the installed `standard.patch.yml` (read straight out of `app.asar`, no Electron needed). Whitelisted: `tool-plugin-manager`, `tool-plugin-market`. SKIPs with exit 0 when no DSH is found.
- The reflection prompt now judges by object and intent instead of a rubric, and names method cases as its main product (the object/intent decision and the anti-closure decision).
- Tests: 66 + 56 + 5 (drift), plus a browser fixture (`test/fold-fixture.html`).

## [0.4.0] — 2026-12-05

- **End-of-turn reflection.** When a real turn ends and the agent goes idle, the preset queues one task turn (`[dsh-inquiry-reflect]`) that reviews the turn and records what the teaching turn missed. Skipped for subagents, trivial replies, and within 60 s of the previous reflection. It never rewrites events; only portraits and method cases may be added or superseded.
- **Idle consolidation (dream).** Three hours after the last activity, one task turn (`[dsh-inquiry-dream]`) promotes repeated forms into method cases and supersedes contradicted portraits. Peak hours 9–12 and 14–18 are skipped.
- Both task turns are plugin-sourced `notice` messages; no client half yet, so they show as a compact context row plus one short reply line.
- Config: `reflect`, `dream`, `reflectCooldownMs`, `dreamIdleMs`, `avoidPeakHours`.
- Tests: 60 + 48.

## [0.3.2] — 2026-12-05

- **Tools renamed** `learn_*` → `inquiry_*` (`inquiry_record`, `inquiry_portrait`, `inquiry_methods`, `inquiry_open`, `inquiry_trace`, `inquiry_read`). The host tools are global, and a generic `learn_` prefix would collide with other learning plugins' tools; the prefix now names this plugin and nothing else. The verbs of the data stay the same.
- Planned gap view renamed `inquiry_gaps`.

## [0.3.1] — 2026-12-05

- **Renamed again**, to `dsh-inquiry` / 问学. The previous name described the storage; this one states the stance: learning starts from the learner's question, not the teacher's syllabus. Package `dsh-inquiry`, preset id `inquiry`, storage `$DSH_HOME/storages/dsh-inquiry/`.
- Tools keep the `learn_*` names: they are the verbs of learning, not the mode's brand.
- No compatibility shim: sessions created under preset id `learn` or `teach` cannot be resumed after upgrading.

## [0.3.0] — 2026-12-05

- **Renamed** from `dsh-teach` / 教学模式 to `dsh-learning-memory` / 学习模式, at the author's request: the mode should emphasise the learner's autonomy, not the teacher's authority. No compatibility shim — a session created under preset id `teach` cannot be resumed after upgrading.
- Preset id is now `learn`; package is `dsh-learning-memory`; storage moved to `$DSH_HOME/storages/dsh-learning-memory/` (`learn.db`).
- Tools renamed `teach_*` → `learn_*`. Vocabulary: 教学画像 → 学习者画像, 教法案例 → 形式案例; the protocol now opens from the learner's side ("你陪一个具体的人学").
- Added English README, `docs/DESIGN.md`, `docs/ROADMAP.md`, CI workflow, LICENSE (MIT), `engines` (node ≥ 22.5, dsh ≥ 0.2.2-rc.5).
- Tests unchanged in scope: `npm test` runs 60 + 37 checks, no dependencies.

## [0.2.0] — 2026-12-04

- v3 rewrite: four tables (`events` / `portrait` / `methods` / `materials`) plus a `sessions` bookkeeping table, `user_version = 3`.
- Split into a host half (five read-only tools, visible in every mode, library opened lazily) and a preset half (protocol section, `teach_record`, `agent/pre-step` injection).
- First-turn injection of the portrait plus 3–5 matching method cases; one more case block on a topic shift; same message deduplicated; subagents skipped.
- Added `test/selfcheck.mjs` (memory layer) and `test/wirecheck.mjs` (preset half against a stubbed host).

## [0.1.0] — 2026-12-04

- First working preset: seven-layer ledger, five memory tools, first-turn snapshot and per-message hits. Superseded by 0.2.0; never verified end to end.
