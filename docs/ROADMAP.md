# Roadmap

## 0.5.9 — previous (2026-12-05)

The client half now actually reaches the browser. The host serves a client bundle only for a Loader row whose name is exactly the package name; subpath rows (`dsh-inquiry/host`, `dsh-inquiry/preset`) are skipped, so `dsh.client` was never read and `client.js` was never served — the fold had not run in any release since 0.5.0. The bundle patch mounts `dsh-inquiry` (resolved to the host half) and `./preset` stays a separate export. New `test/client-entry.mjs` pins the wiring; no host behaviour changes.

`docs/DEMO.md` adds the desensitized two-session demo: the portraits written in one session, the injection at the next session's first turn, and the answer openings that follow it.

## 0.5.8 — previous (2026-12-05)

A public-docs release. The blueprint is now self-contained: it states its argument and quotes without requiring session ids, ledger numbers or machine paths to read. Shipped docs no longer contain those internal coordinates; the provenance note says the internal decision log lives outside this repository. The READMEs say the library stores exact words, deletion is irreversible, and the conversation still goes to the configured model provider; CONTRIBUTING.md and SECURITY.md are added. No runtime changes.

## 0.5.7 — previous (2026-12-05)

The real-machine trial exposed that the 0.5.6 fold never ran: the host renders `div[data-chat-flow]`, not the `data-slot` container the client looked for, and a task turn's assistant reply can sit inside a nested `turn-process` flow. 0.5.7 fixes the selector and scans descendants, uses the real markup in the fixture, adds `问学反思：` / `问学整理：` prefixes so a meow-memory no-op is not folded (older `已补记` / `整理：` still fold), and makes `language` portraits global while other portrait kinds stay topic-scoped. The READMEs state the Chinese-first scope and the icon's provenance.

## 0.5.6 — previous (2026-12-05)

Fixed after the 0.5.5 evaluation: the fold matched `turn-trigger` + the assistant's fixed reply, not `context` + `data-context-summary`; consolidation gained a `dreamDirty` guard; a real user turn cancels the pending idle timer; peak-hour delay goes to the end of the window; short real questions are no longer trivial; `answerTo`/`supersedes` are validated; `inquiry_open` includes the `open` text; portraits are topic-scoped; the Node floor is 22.13; the drift check takes `DSH_INSTALL_DIR` instead of a hard-coded path.

## 0.5.5 — previous (2026-12-05)

The project name is 问学. The Agent preset's display name is 求索模式; the project, package, preset id, tools and storage keep 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. 0.5.5 restored the project name after 0.5.4 applied the rename to the docs as well.

The 0.5.4 openness pass stands: courses, levels, progress tracking and exams are forms the learner can choose, and the mode is meant to sit beside plugins that provide them. The 0.5.0 substance is still the base: the blueprint, the client half, the delete path and the drift guard.

## 0.6.0 — previous (2026-12-09)

The data layer. One schema migration, no client change, no language check, no action bar, no viewer.

- `understandings` (question → grounds → connection → result), `grounds`, `understanding_grounds`, `line_links`.
- `events` gains `intent`, `source_event`, `quote_start/end`, `needs_split`, `needs_review`, `supersedes`, `message_id`; `sessions` gains `last_assistant_message_id`; `portrait` gains `status`.
- `contract_checks` and `message_feedback` are created but not wired: 0.6.1 uses the first, 0.6.2 the second. 0.6.1 / 0.6.2 do not add tables.
- v3 → v4 migrates in place: backup first, leave `sessions` alone, add columns, write 27 legacy lines for old answers. Old `grounds` text stays on the event; no legacy ground rows (quality gate).
- New tools: `inquiry_ground`, `inquiry_line`; `inquiry_record` no longer requires `answerTo`; `inquiry_open` groups unanswered / legacy / new lines / old open text.
- Tests: `migration-v4` plus the existing selfcheck / wirecheck / client-entry / standard-drift.

## 0.6.1 — shipped (2026-12-10)

The contract layer. No new table, no schema change.

- The active `language` portraits assemble into a dynamic `【语言契约】` prompt section; it disappears on the next step after the portrait is archived or deleted.
- The check runs on `session/event` `assistant/message` rather than `agent/pre-step`: pre-step only receives the user messages claimed by that step, so it cannot see the previous reply. Text-only final replies on user-started turns are checked; tool-call steps and plugin task turns are skipped.
- Three soft rules (`heading_latin`, `terms_ascii`, `english_repeat`) write facts to `contract_checks`; the next turn injects at most one `[语言检查]` line, once per assistant message. No gate, no `3/5`, no compliance rate; the body CJK ratio is deliberately not checked.
- Automatic reflection defaults to every 2 substantive turns; `reflectEveryTurns` changes it. `/inquiry-reflect` and `/inquiry-dream` let the user enqueue a task turn immediately.
- Tests: `contract` plus the existing suites; 316 checks in total.

## 0.6.2 — shipped (2026-12-10)

The action bar. No new table, no schema change.

- One `conversation.chat.assistant-actions` entry per finalized message. Understanding is line-level: the reply's bound lines each get 理解 / 不理解; no confirm-all. Approval is message-level: 认可 / 不认可, neutral by default, clicking the selected verdict again clears it.
- Message binding happens after commit: the host binds the answer events written during a user turn to the final assistant message id. Plugin task turns (reflection / consolidation) inherit the last real reply's id for answers they create.
- The client calls a same-origin resource route registered by the **host half**, so the route exists once per profile rather than once per preset mount. Only `peer.principal.kind === 'owner'` may call it; the agent cannot confirm a line.
- The fold dispatches `dsh-inquiry:refresh` when a task turn appears, so the lesson reply's action bar refetches after reflection writes lines.
- Tests: `actions` plus the existing suites; 350 checks in total.

## 0.6.3 — shipped (2026-12-10)

Live fixes for the first real session. No new table, no schema change.

- The action route waits for `webServer` via `ctx.inject` instead of probing once during `apply` (the desktop mounts the web server after startup, so the route was never registered).
- Message-level 认可 / 不认可 renders before line data arrives; a failed write shows 没有保存.
- A provider-titled session with no CJK is renamed from its first question (`ctx.sessionTitle.rename`).
- `search_first` soft check; `contract_kind` splits `language` / `norm`.
- The client component takes React from the factory (a missing global made the whole slot crash).
- Real user turns are classified by message source, so meow-memory reflection task turns no longer overwrite the checked reply.
- One 【本轮契约】 digest line before every real user turn.

## 0.6.4 — current (2026-12-10)

Fixes for the second real session. No new table, no schema change.

- The action bar only renders in inquiry sessions: the client keeps the bar empty until the host route confirms the session with a 200, and hides it on 404. 0.6.3 had dropped that gate so the buttons could render early, which also put them in standard sessions.
- Reads use the resource route (GET only); writes use exact node handler routes (POST `/line`, `/message`) with a same-origin check. The host's resource dispatch rejects POST with 405 before the handler runs, which is why all three buttons said 没有保存.
- 理解了 is renamed 理解与否.
- Tests: `client-entry` gains the three-way gate and label; `actions` gains handler-route writes; 373 checks in total.

## 0.7.0 — shipped (2026-12-10, first slice)

The use layer's view model and one read-only view. No schema change, no client change.

- `memory.viewRows()` gathers the lines, their question text, their grounds and their links once; `view.js` builds a model from four axes (`PD-0157=C`) and four depths (`PD-0154=A`), and renders it as Markdown.
- `inquiry_view` is the sixth global read-only tool. `domain` and `sessionId` filter only; superseded lines stay out of the view.
- Deferred to 0.7.1: the interactive reference viewer (`PD-0153=C`), question sets (`PD-0155=D`, needs schema v5), and artifacts note export (`PD-0159=A`).
- Tests: `views` (26) plus the existing suites; 400 checks in total.

## 0.7.1 — shipped (2026-12-11)

The reference viewer over the 0.7.0 model. No schema change.

- A session-scoped viewer in `conversation.composer.dock`: hidden until the host route confirms an inquiry session, then a "学习视图 · N" pill opens a panel with the four axes, the four depths and 本会话 / 全部会话.
- The panel consumes the same `buildView` model through `GET /api/dsh-inquiry/view`; replacing the panel does not touch the model.
- Tests: `client-entry` (28) + `actions` (35); total 411.

## 0.7.2 — shipped (2026-12-11)

The viewer crash found on the live build.

- Switching depth from 地图 back to 索引 rendered the new depth against the previous model (map groups have no `entries`) and threw. The panel now shows 载入中… until the model's `depth` matches, and the entries loop tolerates a missing array.
- Regression in `client-entry`; the same case on the 0.7.1 client throws the exact TypeError. Browser fixture evidence under `_review/0.7.1-crash/`.
- Tests: `client-entry` 29; total 412.

## 0.7.3 — next

Question sets as saved selections (`PD-0155=D`, needs schema v5) and note export to `artifacts/` as derived Markdown (`PD-0159=A`). `PA-0066` is re-reviewed against the real question domain the model has now been run over.

## Still open

- **Trial data first.** The repository stays private until the folding and the memory features have been used a handful of times; the 0.6.0 migration is a step, not a public release.
- **One shared run with a course or exam plugin.** The docs say the two can sit together; no one has yet run a session with both open. Do one real run and record what each side wrote.
- **Cross-domain links.** `domains` is a multi-value tag; nothing expresses how two fields connect. A `links`-style relation is the smallest step, but it needs a design that does not reintroduce a taxonomy.

## Not planned

- A course/roadmap data model **inside this library**. A course plugin can hold that state; duplicating it here would make two sources of truth.
- Scores, levels or progress bars **in this library's schema**. They can come from another plugin or be recorded as an event result; they are not the unit here.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
- A compatibility shim across preset ids.
- A viewer or Markdown export **owned by the core**. The 0.7.0 viewer is a replaceable surface; the core does not require or own a presentation.
