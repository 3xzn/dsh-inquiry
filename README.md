<p align="center">
  <img src="icon.svg" width="88" height="88" alt="问学 (Inquiry) icon">
</p>

<h1 align="center">问学 · Inquiry</h1>

<p align="center">
  <b>To explore a human–AI learning paradigm for this era: open, individual, multi-disciplinary, and free to cross between fields.</b><br>
  <sub>A learning mode for DeepSeek Harness that remembers the person it studies with.</sub>
</p>

<p align="center">
  <a href="README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-README-2f6fb0?style=for-the-badge"></a>
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/English-README-8b98a5?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2f6fb0">
  <img alt="Version 0.6.2" src="https://img.shields.io/badge/version-0.6.2-2f6fb0">
  <img alt="DSH 0.2.2-rc.5 or newer" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.2--rc.5-4a5568">
  <img alt="Node 22.13 or newer" src="https://img.shields.io/badge/Node-%E2%89%A5%2022.13-4a5568">
  <img alt="Tests: 412" src="https://img.shields.io/badge/tests-412-2f855a">
</p>

**问学 (Inquiry)** is an agent preset for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plus one local library. The preset's display name is 求索模式; the project, package, preset id, tool prefix and storage keep the name 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. It remembers what a person asked, how it was answered, and what is still open, so that a second session continues a relation. Courses, levels, progress tracking and exams are forms the learner can choose; the mode's own library does not copy that state.

## Why it is built this way

Putting a textbook into a plugin is the easy move. A textbook's sequencing and averaging were compromises under scarcity: print, classrooms, examinations. Knowledge and thought form a network, and a learner's interest grows along the way. The mode does not make the textbook the default authority, and it does not refuse one either. A learner who wants to follow a book can, as long as that path is his choice.

By default the mode keeps what carries a second session: the questions this person asked, the grounds and connections that answered them, what stayed open, which forms worked and under which conditions. Roadmaps, chapter lists, levels, progress bars and exams can come in when he brings them. They are not the default, and they are not blocked.

The second leg is a critique of ordinary "understanding". Most systems treat every understanding as conceptual understanding, then add qualifiers to distinguish "depth" or "true understanding". On this project's account, understanding happens when a question is answered by connecting grounds to a result. The difference between a knowledge point and an idea is not two levels of one object. A knowledge point answers questions such as what it is, how it is proved and which methods apply. An idea answers how it arises, where it applies, why it is necessary and whether it generalises. The second cannot be received as a conclusion: it requires having generated the idea, retrieved it, been blocked by it, and asked further. Calling both "understanding the knowledge point itself" is what produces the false hierarchy. Hence: record the process by which a question is answered, not a score.

There is no single test for "learned it". The test is internal to the object: a knowledge point is checked by questions about it; an idea is checked by whether its genesis, scope, necessity and generalisability can be exhibited. For an item of knowledge, being able to answer questions about it is enough; for an idea, being able to state how it arises, where it applies, why it is needed and whether it generalises; for an exam, whether the exercise is a real problem of the thing being learned. Patterned drills can be practised, but they are not the criterion, and no rubric is applied. The mode asks what this turn's object was and what the learner was after.

The failure to guard against is closure: one form (a course, a route, a level) becoming the only way through, or a form he never chose becoming the default. The guard is structural. The schema has no path, level or progress column, so such forms enter only when he or another plugin brings them. Events are never rewritten. The protocol asks any proposed route to be marked as one option, revocable.

The full blueprint, with its argument and the author's quoted words, is [docs/INTENT.md](docs/INTENT.md) (Chinese). It is the canonical statement; this README is its public version.

## What it remembers

One local SQLite library, a small set of tables. They are the minimum structure that makes the thesis hold, not the point of the project.

| Table | What it holds |
|---|---|
| `events` | One teaching-learning event: utterance, question, answer, observation, totalization or source. An answer is a source row, not the understanding itself. |
| `understandings` | One understanding line: question → grounds → connection → result. Several questions in one utterance get several lines. Lines can be open, contrasted, superseded or subsumed; confirmation is always the learner's. |
| `grounds` | One addressable ground per row, reusable across lines; a line uses it through `understanding_grounds`. A reflection can supersede a ground without rewriting the old row. |
| `line_links` | Relations between lines: depends_on, contrasts_with, refines, subsumes, other. A shared ground is a join, not a link. |
| `portrait` | The learner portrait as a relation, not a profile: `self` (his words, verbatim), `observation` (mine, with situation and evidence), `boundary`, `goal`, `state`, `language`. Every entry must be able to change how the next session teaches. Corrections add a row that supersedes the old one. |
| `methods` | Worked-form cases: content, form, conditions, reaction, effect. A case, never a rule. |
| `materials` | Where a text lives, what it is for, how far it can be trusted, what bites. |

`object_type` and `intent` are free text; the schema does not branch on knowledge point / idea / skill / exam. The question carries what the learner wants from this object.

## How it behaves

**Injection.** On the first turn of a session the portrait is injected directly, as the background of the relation, together with up to five form cases that match the current topic (fewer when the library is small; a note when none match). They are given as past attempts, with the instruction to check whether their conditions still hold. Later turns are silent; switching domain adds one case block. Other modes never receive this injection; they can call the read-only tools if they want it.

**Language contract.** Active `language` portraits are assembled into a 【语言契约】 prompt section on every step; archiving or deleting the portrait removes it on the next step. If a reply has a Chinese-only heading, an identifier-like code span containing CJK, or a long English sentence copied verbatim from the previous reply, the check records the fact in `contract_checks` and the next turn shows one 【契约检查】 line. It reports facts only: no gate, no running total, no score. The body's English ratio is not checked, because technical answers would produce false positives.

**Action bar.** The bar appears only in inquiry sessions (the host route answers 404 for any other session, and the client renders nothing until that answer arrives). When a reply has understanding lines, the row adds 理解与否: it opens the lines and confirms each one separately (理解 / 不理解), never all at once. The same row offers a message-level 认可 / 不认可 pair; clicking the selected verdict returns it to neutral. Confirmation is user-only: the client calls a same-origin route in the host half, and no agent tool can write `confirmed` / `rejected`. Reads use a resource route (the host admits GET/HEAD only); writes use handler routes (POST) — 0.6.3 put writes on the resource route too, the desktop host answered 405 before the handler ran, and all three buttons reported 没有保存.

**Learning view.** Below the composer there is a 学习视图 · N pill, shown only in inquiry sessions (any other preset gets 404). It opens the session's understanding lines along the four axes (time / Q&A / follow-up / topic) at the four depths (map / index / argument / genesis), with a 本会话 / 全部会话 switch. It consumes the same view model as `inquiry_view`; replacing the viewer does not touch the model.

**Reflection.** By default, every two substantive turns end with one task turn that reviews them in the same session and writes the questions, grounds and understanding lines the teaching turns missed (`reflectEveryTurns` changes the interval). It is skipped for subagents, exact one-word replies ("好", "继续", …) and within 60 seconds of the previous reflection. A seven-character real question is not trivial. It never rewrites events. Type `/inquiry-reflect` to ask for one immediately; it uses the same task turn and accepts an optional focus line.

**Consolidation.** Three hours after the last activity, and only if there was new activity since the last consolidation, one task turn promotes repeated forms into method cases and supersedes portraits that newer events contradict. Peak hours (9–12, 14–18 local) are skipped by moving to the end of the window, not by adding another three hours. Type `/inquiry-dream` to ask for one immediately; a manual consolidation ignores peak hours and the idle delay.

The client half recognises a task turn by its `turn-trigger` row plus the assistant's fixed one-line reply (`问学反思：…` / `问学整理：…`), finds the flow at `div[data-chat-flow]` (the host's real container; 0.5.6 looked for a `data-slot` that the host does not render), scans nested process-group rows (the host can put the reply inside a nested `div[data-chat-flow]`), and folds it into one status row. Replies from 0.5.6 and earlier (`已补记` / `整理：`) still fold; `无需记忆` / `无需整理` alone do not, because a meow-memory no-op reflection says the same thing. Turns with a user or steering row, and other plugins' triggers, are left alone. It fails closed; the model-facing text is untouched.

## Working with other learning plugins

Plugins that provide courses, levels, progress or exams can stay installed and switched on. The mode does not take over their state or ask for them to be turned off: they keep their routes and grades, it keeps its learning events. When both are open, each records its own side, and neither copies the other.

One boundary to know: installing or removing plugins inside this preset goes back to Standard mode, because the preset declares its own tool set. That is a tool-set boundary, not a rejection of other plugins.

## Tools

| Tool | Scope | Purpose |
|---|---|---|
| `inquiry_record` | this mode only | write one event / portrait / method / material; questions carry a self-contained question and their exact quote |
| `inquiry_ground` | this mode only | write one reusable ground; a reflection supersedes the old ground |
| `inquiry_line` | this mode only | add a line, link two lines, or revise a line (the old line is kept) |
| `inquiry_forget` | this mode only | delete one record (event / portrait / method / material / line / ground); corrections and superseded rows are refused; references are cleared |
| `inquiry_portrait` | global, read-only | portrait view, by topic; entries carry their topic |
| `inquiry_methods` | global, read-only | form cases, by content or domain |
| `inquiry_open` | global, read-only | four groups: unanswered, legacy answer unconfirmed, new line unconfirmed, old open text |
| `inquiry_view` | global, read-only | view model: four axes (time / Q&A / follow-up / topic) × four depths (map / index / argument / genesis), filtered by domain or session; the reference rendering is Markdown and replaceable |
| `inquiry_trace` | global, read-only | events and lines by object, domain, link or query; `link` accepts event, line and ground ids |
| `inquiry_read` | global, read-only | one record by id (event / portrait / method / material / line / ground) |

The read-only tools are visible in every mode, so another session can ask how this person learns without switching modes. Writing stays inside the preset.

## Language

The preset's own surface — display name, protocol, reflection and consolidation prompts, task-turn replies and tool descriptions — is **Chinese-first**. `locale/en.json` translates the plugin card only; an English UI does not make the preset English. This is a known gap, recorded here so it is not forgotten: if an English product surface is promised later, this section must change with it.

## Install

Requirements: DSH ≥ 0.2.2-rc.5, Node ≥ 22.13 (`node:sqlite` is unflagged from 22.13).

`plugin_manager` is an agent tool, not a shell command. In the desktop app, use the sidebar **Plugins → Plugin market**; or ask the agent in DSH to run the commands below. They are shown as the agent's tool calls, not as shell lines.

Ask the agent to run:

```
plugin_manager install_bundle github:3xzn/dsh-inquiry
```

or point it at a local checkout:

```
plugin_manager install_bundle /absolute/path/to/dsh-inquiry
```

Then create a session and pick **求索模式 / Inquiry**. No dependencies are installed: the memory layer only uses `node:sqlite`.

## Data

- Library: `$DSH_HOME/storages/dsh-inquiry/learn.db` (SQLite, WAL, `user_version = 4`).
- Artifacts: `$DSH_HOME/storages/dsh-inquiry/artifacts/`, where the mode is told to put anything worth keeping.
- The library stays on this machine and holds the learner's exact words and the agent's replies. Anyone with access to this directory can read it; it is not encrypted.
- The plugin makes no network calls. The conversation still goes to the model provider configured in DSH, under that provider's retention policy.
- Deleting the directory erases the learning memory irreversibly; the plugin recreates an empty one on next use. For a single record use `inquiry_forget`, which reports the deleted id and any references it cleared.
- The library runs in WAL mode. Back up the whole directory, including `-wal` and `-shm`; copying `learn.db` alone can lose recent writes.

## Config

Both halves accept `homeDir` (defaults to `$DSH_HOME/storages/dsh-inquiry`). Set it on both rows or neither: they open the same library independently.

The preset half also accepts `reflect` (default `true`), `reflectEveryTurns` (default `2`), `dream` (default `true`), `reflectCooldownMs` (default `60000`), `dreamIdleMs` (default `10800000`, three hours) and `avoidPeakHours` (default `true`).

## Manual commands

- `/inquiry-reflect`: enqueue one reflection now, covering the gap since the previous reflection; an optional focus line is accepted.
- `/inquiry-dream`: enqueue one consolidation now; it only touches portraits and method cases; an optional focus line is accepted.

A command enqueues only while the session is idle. If a task is already running or the current turn has not finished, it says so. Both use the same task turn as the automatic path and never write the library directly.

## Tests

```
npm test
```

No dependencies, plain Node: `test/client-entry.mjs` (the wiring that makes the host serve the client bundle at all: bare package-name row, `./client` export, host half at the package root; the action bar's and the viewer's session gates), `test/contract.mjs` (the three language-check rules as pure functions), `test/selfcheck.mjs` (memory layer, including contract reading and `contract_checks`), `test/wirecheck.mjs` (preset half against a stubbed host, including the language check, the plugin-task skip, message binding and reflection scheduling), `test/actions.mjs` (action routes: message → lines, line confirmation, message feedback, owner check, POST writes through handler routes, the view data route), `test/views.mjs` (view model: four axes, four depths, counts, filters, truncation and the reference rendering), `test/standard-drift.mjs` (the preset's plugin list against the installed `standard.patch.yml`; set `DSH_INSTALL_DIR` to the DSH install directory or `app.asar`, otherwise it reports SKIP). `test/fold-fixture.html` exercises the client-side folding engine in a browser against the host's real markup: `div[data-chat-flow]`, a `turn-trigger` row plus the assistant's fixed reply, and a meow no-op negative case. 412 checks in total.

## Status

0.7.2 fixes a viewer crash: switching from 地图 back to another depth rendered the new depth against the previous model (map groups have no entries), so group.entries.length threw; the panel now shows 载入中… until the depth matches and tolerates a missing array. 0.7.1 is the reference viewer: a 学习视图 · N pill under the composer (only in inquiry sessions; 404 elsewhere) opens the four axes × four depths with a 本会话 / 全部会话 switch, fed by the same view model as `inquiry_view`. 0.7.0 is the first slice of the use layer: a view model plus one read-only view. `memory.viewRows()` reads sessions, lines (with the question text), line grounds and line links once; `view.js` `buildView` only filters, groups and truncates, and `renderView` is the reference rendering. Four axes: time (by day), Q&A (by reply), follow-up (by object in time order), topic (by first domain); four depths: map (domain and session counts) → index (question + one-line result) → argument (+ grounds, connection, open items) → genesis (+ quote, intent, relations and ids). New read-only tool `inquiry_view`. The interactive viewer, question sets and artifacts notes stay for 0.7.1. 0.6.4 fixes what the second real session exposed: the bar renders only in inquiry sessions (0.6.3 dropped that gate, so standard sessions grew 认可 / 不认可), all three buttons said 没有保存 because the host's resource routes admit GET/HEAD only (writes moved to POST handler routes), and 理解了 is renamed 理解与否. The every-turn contract digest was confirmed on the live build. 0.6.3 fixes what the first real session exposed: the action route waits for the `webServer` service (the desktop mounts it after startup, so the one-shot probe never registered it and the bar had nothing to fetch), the message-level 认可 / 不认可 pair renders before the line data arrives, a Chinese session titled in English by the host's title provider is renamed from its first question, a soft `search_first` check records external claims made without a search call, and a 【本轮契约】digest goes in front of every real user turn. 0.6.2 is the action bar: message → understanding lines, per-line confirmation, message-level approval, and a host route that only the owner's browser can call. 0.6.1 is the contract layer: the language contract is a prompt section; the check runs on `session/event` assistant messages; three soft rules write facts to `contract_checks`, and the next turn shows at most one 【契约检查】 line. Reflection defaults to every 2 substantive turns; `/inquiry-reflect` and `/inquiry-dream` are added. No new table, no schema change.

0.6.0 is the data layer: schema v4 adds understanding lines, addressable grounds and line links; v3 migrates in place after a `VACUUM INTO` backup, keeps `sessions`, and writes 27 legacy lines for old answers. Old `grounds` text stays on the event; no legacy ground rows are created (quality gate). New tools: `inquiry_ground` and `inquiry_line`; `answerTo` is no longer required. No client change, language check, action bar or viewer yet. Tests: `migration-v4` plus the existing suites.

0.5.9 makes the client half actually reach the browser: the host serves a client bundle only for a Loader row whose name is exactly the package name, and both rows were subpaths (`dsh-inquiry/host`, `dsh-inquiry/preset`), so `client.js` was never served and the fold never ran. The bundle patch now mounts `dsh-inquiry`, resolved to the host half; `./preset` stays a separate export. `test/client-entry.mjs` (8 checks) pins the wiring. 0.5.8 is a public-docs release: the blueprint is self-contained and follows the author's account of how understanding arises to explain the knowledge/idea split as two different objects, not two levels; shipped docs no longer contain machine paths, session ids or internal decision numbers; the privacy wording is corrected; CONTRIBUTING and SECURITY are added. No runtime changes. 0.5.7 makes the client fold actually run: 0.5.6 looked for a `data-slot` container that the host does not render, so the fold never fired. The real flow is `div[data-chat-flow]`; task replies now carry `问学反思：` / `问学整理：` prefixes so a meow-memory no-op is not folded; `已补记` / `整理：` from older turns still fold. Language portraits are no longer filtered by topic. 0.5.6 fixed the fold's node type, stopped consolidation from re-arming forever, removed the length rule that skipped seven-character real questions, enforced `answerTo`/`supersedes` integrity, made `inquiry_open` include the `open` text, scoped portraits by topic, and raised the Node floor to 22.13. 0.5.5 restored the project name to 问学. 0.5.4 changed the Agent preset's display name to 求索模式 and rewrote the introduction and the docs; only the preset's display name changed, and the project, package, preset id, tool prefix and storage stay 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. The repository stays private; publishing waits until the folded memory features have been used a few more times.

The project has been named three times: `dsh-teach` → `dsh-learning-memory` → `dsh-inquiry` / 问学. On 2026-12-05 the Agent preset's display name changed to 求索模式; the project name stays 问学. Package, preset id, tool prefix and storage keep `dsh-inquiry` / `inquiry` / `inquiry_*`, and the English name stays Inquiry: learning starts from the learner's question. No compatibility shim, so a session created under an earlier preset id cannot be resumed after upgrading.

- [docs/INTENT.md](docs/INTENT.md): the blueprint, what it is for, what it claims, where there is no single criterion (canonical, Chinese)
- [docs/DESIGN.md](docs/DESIGN.md): the implementation choices behind the content tables and understanding lines
- [docs/DETAIL.md](docs/DETAIL.md): data model, tools, scheduling, limits
- [docs/PLAN-0.6.0.md](docs/PLAN-0.6.0.md): the 0.6.0 data-layer construction plan and migration record
- [docs/PLAN-0.6.1.md](docs/PLAN-0.6.1.md): the 0.6.1 contract-layer construction plan
- [docs/PLAN-0.6.2.md](docs/PLAN-0.6.2.md): the 0.6.2 action-bar construction plan
- [docs/ROADMAP.md](docs/ROADMAP.md): what is next
- [docs/DEMO.md](docs/DEMO.md): a desensitized two-session transcript — what the injection carried into the second session and how the answer's opening moved
- [CHANGELOG.md](CHANGELOG.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. The blueprint is the governance document; bug reports, compatibility fixes, tests and docs are welcome. [SECURITY.md](SECURITY.md) covers the local library, deletion and vulnerability reporting.

## License

MIT. The icon is a tracing of the author's own reference image (2026-12-05), supplied by him, and is covered by the same license.
