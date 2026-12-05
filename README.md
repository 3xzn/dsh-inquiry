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
  <img alt="Version 0.5.5" src="https://img.shields.io/badge/version-0.5.5-2f6fb0">
  <img alt="DSH 0.2.2-rc.5 or newer" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.2--rc.5-4a5568">
  <img alt="Node 22.5 or newer" src="https://img.shields.io/badge/Node-%E2%89%A5%2022.5-4a5568">
  <img alt="Tests: 66 + 58 + 6" src="https://img.shields.io/badge/tests-66%20%2B%2058%20%2B%206-2f855a">
</p>

**问学 (Inquiry)** is an agent preset for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plus one local library. The preset's display name is 求索模式; the project, package, preset id, tool prefix and storage keep the name 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. It remembers what a person asked, how it was answered, and what is still open, so that a second session continues a relation. Courses, levels, progress tracking and exams are forms the learner can choose; the mode's own library does not copy that state.

## Why it is built this way

Putting a textbook into a plugin is the easy move. A textbook's sequencing and averaging were compromises under scarcity: print, classrooms, examinations. Knowledge and thought form a network, and a learner's interest grows along the way. The mode does not make the textbook the default authority, and it does not refuse one either. A learner who wants to follow a book can, as long as that path is his choice.

By default the mode keeps what carries a second session: the questions this person asked, the grounds and connections that answered them, what stayed open, which forms worked and under which conditions. Roadmaps, chapter lists, levels, progress bars and exams can come in when he brings them. They are not the default, and they are not blocked.

The second leg is a critique of ordinary "understanding". Most systems treat every understanding as conceptual understanding, then add qualifiers to distinguish "depth" or "true understanding". On this project's account, understanding happens when a question is answered by connecting grounds to a result. The apparent hierarchy comes from mistaking two different objects, an item of knowledge and an *idea*, for one object measured at two levels. Hence: record the movement, not a score.

There is no single test for "learned it". The test depends on the object and on what the learner wants from it: for an item of knowledge, being able to answer questions about it is enough; for an idea, being able to state how it arises, where it applies, why it is needed and whether it generalises; for an exam, whether the exercise is a real problem of the thing being learned. Patterned drills can be practised, but they are not the criterion, and no rubric is applied. The mode asks what this turn's object was and what the learner was after.

The failure to guard against is closure: one form (a course, a route, a level) becoming the only way through, or a form he never chose becoming the default. The guard is structural. The schema has no path, level or progress column, so such forms enter only when he or another plugin brings them. Events are never rewritten. The protocol asks any proposed route to be marked as one option, revocable.

The full blueprint, with sources and line numbers, is [docs/INTENT.md](docs/INTENT.md) (Chinese). It is the canonical statement; this README is its public version.

## What it remembers

One local SQLite library, four tables. They are the minimum structure that makes the thesis hold, not the point of the project.

| Table | What it holds |
|---|---|
| `events` | One teaching-learning event: object, form, question, grounds, connection, result, what stayed open, his reaction, his exact words. An answer is a new row pointing at the question (`answerTo`); old rows are never rewritten. |
| `portrait` | The learner portrait as a relation, not a profile: `self` (his words, verbatim), `observation` (mine, with situation and evidence), `boundary`, `goal`, `state`, `language`. Every entry must be able to change how the next session teaches. Corrections add a row that supersedes the old one. |
| `methods` | Worked-form cases: content, form, conditions, reaction, effect. A case, never a rule. |
| `materials` | Where a text lives, what it is for, how far it can be trusted, what bites. |

## How it behaves

**Injection.** On the first turn of a session the portrait is injected directly, as the background of the relation, together with three to five form cases that match the current topic. They are given as past attempts, with the instruction to check whether their conditions still hold. Later turns are silent; switching domain adds one case block. Other modes never receive this injection; they can call the read-only tools if they want it.

**Reflection.** When a real turn ends and the agent goes idle, one task turn reviews it in the same session and writes what the teaching turn missed. It is skipped for subagents, trivial replies and within 60 seconds of the previous reflection. It never rewrites events.

**Consolidation.** Three hours after the last activity, one task turn promotes repeated forms into method cases and supersedes portraits that newer events contradict. Peak hours (9–12, 14–18 local) are skipped.

The client half folds both task turns into one status row in the transcript; the model-facing text is untouched.

## Working with other learning plugins

Plugins that provide courses, levels, progress or exams can stay installed and switched on. The mode does not take over their state or ask for them to be turned off: they keep their routes and grades, it keeps its learning events. When both are open, each records its own side, and neither copies the other.

One boundary to know: installing or removing plugins inside this preset goes back to Standard mode, because the preset declares its own tool set. That is a tool-set boundary, not a rejection of other plugins.

## Tools

| Tool | Scope | Purpose |
|---|---|---|
| `inquiry_record` | this mode only | write one event / portrait / method / material |
| `inquiry_forget` | this mode only | delete one record, or empty the library after an explicit confirmation |
| `inquiry_portrait` | global, read-only | portrait view, by topic |
| `inquiry_methods` | global, read-only | form cases, by content or domain |
| `inquiry_open` | global, read-only | questions that no answer event points at |
| `inquiry_trace` | global, read-only | events by object, domain, link or query |
| `inquiry_read` | global, read-only | one record by id |

The read-only tools are visible in every mode, so another session can ask how this person learns without switching modes. Writing stays inside the preset.

## Install

Requirements: DSH ≥ 0.2.2-rc.5, Node ≥ 22.5.

```
plugin_manager install_bundle github:3xzn/dsh-inquiry
```

or point it at a local checkout:

```
plugin_manager install_bundle /absolute/path/to/dsh-inquiry
```

Then create a session and pick **求索模式 / Inquiry**. No dependencies are installed: the memory layer only uses `node:sqlite`.

## Data

- Library: `$DSH_HOME/storages/dsh-inquiry/learn.db` (SQLite, WAL, `user_version = 3`).
- Artifacts: `$DSH_HOME/storages/dsh-inquiry/artifacts/`, where the mode is told to put anything worth keeping.
- Nothing leaves the machine. Deleting that directory erases the learning memory; the plugin recreates an empty one on next use. For a single record use `inquiry_forget`, which reports the deleted id.

## Config

Both halves accept `homeDir` (defaults to `$DSH_HOME/storages/dsh-inquiry`). Set it on both rows or neither: they open the same library independently.

The preset half also accepts `reflect` (default `true`), `dream` (default `true`), `reflectCooldownMs` (default `60000`), `dreamIdleMs` (default `10800000`, three hours) and `avoidPeakHours` (default `true`).

## Tests

```
npm test
```

No dependencies, plain Node: `test/selfcheck.mjs` (memory layer), `test/wirecheck.mjs` (preset half against a stubbed host, including reflection and consolidation scheduling), `test/standard-drift.mjs` (the preset's plugin list against the installed `standard.patch.yml`; it reports SKIP when no DSH installation is found). `test/fold-fixture.html` exercises the client-side folding engine in a browser against markup copied from the host's chat flow.

## Status

0.5.5 restored the project name to 问学. 0.5.4 changed the Agent preset's display name to 求索模式 and rewrote the introduction and the docs; the display name is the only thing that changed, and the project, package, preset id, tool prefix and storage stay 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. The introduction says what the mode does and names courses, levels, progress and exams as forms the learner can choose, alongside plugins that provide them. 0.5.3 rebuilt the icon as an exact tracing of the author's reference image; 0.5.0 did the substance: the blueprint, the client-side folding, the delete path and the drift guard. 0.4.0 added end-of-turn reflection and idle consolidation. The repository stays private; publishing waits until the folding and the rest of the memory features have been used a few more times (ledger `PD-0143`).

The project has been named three times: `dsh-teach` → `dsh-learning-memory` → `dsh-inquiry` / 问学. On 2026-12-05 the Agent preset's display name changed to 求索模式; the project name stays 问学. Package, preset id, tool prefix and storage keep `dsh-inquiry` / `inquiry` / `inquiry_*`, and the English name stays Inquiry: learning starts from the learner's question. No compatibility shim, so a session created under an earlier preset id cannot be resumed after upgrading.

- [docs/INTENT.md](docs/INTENT.md): the blueprint, what it is for, what it claims, where there is no single criterion (canonical, Chinese)
- [docs/DESIGN.md](docs/DESIGN.md): the implementation choices behind the four tables
- [docs/DETAIL.md](docs/DETAIL.md): data model, tools, scheduling, limits
- [docs/ROADMAP.md](docs/ROADMAP.md): what is next
- [CHANGELOG.md](CHANGELOG.md)

## License

MIT.
