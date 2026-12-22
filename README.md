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
<img alt="Version 1.1.0" src="https://img.shields.io/badge/version-1.1.0-2f6fb0">
  <img alt="DSH 0.2.3-alpha.4 or newer" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.3--alpha.4-4a5568">
  <img alt="Node 22.13 or newer" src="https://img.shields.io/badge/Node-%E2%89%A5%2022.13-4a5568">
<img alt="Tests: 655" src="https://img.shields.io/badge/tests-655-2f855a">
</p>

**问学 (Inquiry)** is an agent preset for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plus one local library. The preset's display name is 求索模式; the project, package, preset id, tool prefix and storage keep the name 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. It remembers what a person asked, how it was answered, and what is still open, so that a second session continues a relation. Courses, levels, progress tracking and exams are forms the learner can choose; the mode's own library does not copy that state.

**Try it.** Start with “This pause sounds tense. Let me listen once before you give a hint.” In a fresh session, try “Continue where we left off with that pause.” A fact or an idea is one possible object of understanding. A sound, a gesture or an unnamed difficulty can be just as relevant.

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

1. Start with your own words. Ask for an explanation, try something first, or leave a feeling unnamed. Retrieval can find utterances, observations and your own syntheses separately.
2. Rate a reply with 认可 / 不认可. Open 理解与否 for individual explanations of questions you asked. Inspect their grounds, then mark or withdraw your verdict by clicking again. Your feedback records how it felt at that moment. Reasoning and independent use need separate evidence.
3. Open 学习视图 in the DSH sidebar. The page starts with all sessions. Explore time, Q&A, explicit follow-ups or topics across sessions and question sets. Inspect grounds in 论证 or attempts and responses in 发生. Click an object to focus on it. 待继续 includes unanswered questions, reported gaps, outstanding issues and revised grounds. Silence alone leaves a line outside that filter.
4. On entry, the agent receives a portrait and up to five relevant cases. A topic change may bring in other cases. Explicit return requests can recall up to three questions you asked. Ask to look up the original record if keywords miss your wording.
5. Ask for a Markdown note under `artifacts/`. It records the view parameters and source identifiers. Rebuilding reads the current library.

Reflection and consolidation use extra model turns. Disable `reflect` and `dream` separately to reduce usage. Their folded rows can be expanded.

## Working with other learning plugins

Plugins that provide courses, levels, progress or exams can stay installed and switched on. The mode does not take over their state or ask for them to be turned off: they keep their routes and grades, it keeps its learning events. When both are open, each records its own side, and neither copies the other.

One boundary to know: installing or removing plugins inside this preset goes back to Standard mode, because the preset declares its own tool set. That is a tool-set boundary, not a rejection of other plugins.

## Search and external readers

The sidebar opens a compact topic index across sessions. Search saved excerpts, answers, grounds and objects with space-separated terms. Each record has one display group and can match several tags. Expand a row to inspect the original messages on demand. Candidate matches and excerpts are labelled.

See the [v1 read protocol](docs/LIBRARY.md) for Node, HTTP and agent examples. Consumers can build their own graph views using stable node IDs and typed edges.

## Tools

| Tool | Scope | Purpose |
|---|---|---|
| `inquiry_record` | this mode only | write one event / portrait / method / material; questions carry a self-contained question and their exact quote |
| `inquiry_ground` | this mode only | write one reusable ground; a reflection supersedes the old ground |
| `inquiry_line` | this mode only | add a line, link two lines, or revise a line (the old line is kept) |
| `inquiry_forget` | this mode only | delete one record (event / portrait / method / material / line / ground); some revisions and referenced records are protected; references are cleared |
| `inquiry_set` | this mode only | a question set: create / add / read / list / remove a saved selection of questions (an index, not a hierarchy; the questions are kept) |
| `inquiry_note` | this mode only | write a view as a Markdown note into `artifacts/` with generation time and source ids; the same parameters rebuild it |
| `inquiry_portrait` | global, read-only | portrait view, by topic; entries carry their topic |
| `inquiry_methods` | global, read-only | form cases, by content or domain |
| `inquiry_open` | global, read-only | reported gaps, open issues, grounds to review, unanswered questions, unconfirmed new and legacy lines, and legacy open text |
| `inquiry_graph` | global, read-only | paginated graph data with tags, filters, neighbours and optional full records |
| `inquiry_view` | global, read-only | view model: four axes (time / Q&A / follow-up / topic) × four depths (map / index / argument / genesis), filtered by domain, session, question set, exact object or pending status; the reference rendering is Markdown and replaceable |
| `inquiry_trace` | global, read-only | events and lines by object, domain, link or query, with an optional `eventKind` selector; `link` accepts event, line and ground ids |
| `inquiry_read` | global, read-only | one record by id (event / portrait / method / material / line / ground) |

The read-only tools are visible in every mode, so another session can ask how this person learns without switching modes. Writing stays inside the preset.

## Language

The preset's own surface — display name, protocol, reflection and consolidation prompts, task-turn replies and tool descriptions — is **Chinese-first**. `locale/en.json` translates the plugin card only; an English UI does not make the preset English. This is a known gap, recorded here so it is not forgotten: if an English product surface is promised later, this section must change with it.

## Install

Requirements: DSH ≥ 0.2.3-alpha.4, Node ≥ 22.13 (`node:sqlite` is unflagged from 22.13).

Extract the archive. In Standard mode ask the DSH agent to install the directory containing `package.json` and `cordis.patch.yml`. Substitute the actual path in this agent tool call.

```
plugin_manager install_bundle /absolute/path/to/dsh-inquiry
```

Then create a session and pick **求索模式 / Inquiry**. No dependencies are installed: the memory layer only uses `node:sqlite`.

## Data

- Library: `$DSH_HOME/storages/dsh-inquiry/learn.db` (SQLite, WAL, `user_version = 6`).
- Artifacts: `$DSH_HOME/storages/dsh-inquiry/artifacts/`, where the mode is told to put anything worth keeping.
- The library stays on this machine and holds the learner's exact words and the agent's replies. Anyone with access to this directory can read it; it is not encrypted.
- The UI uses same-origin host routes. The plugin runs no separate upload service. The conversation still goes to the model provider configured in DSH, under that provider's retention policy.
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

Run `node test/counts.mjs` for nine suites with 655 checks in total. A separate drift check runs when DSH is present. See the [release guide](docs/RELEASE-1.0.md) for browser and installed-host checks.

## Status

1.1.0 targets individual use with a Chinese-first interface. Tests cover a temporary library, simulated lessons, installed host components and a browser. Long-term learning outcomes and interaction with a real course plugin remain open. See the [changelog](CHANGELOG.md) and [roadmap](docs/ROADMAP.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. The blueprint is the governance document; bug reports, compatibility fixes, tests and docs are welcome. [SECURITY.md](SECURITY.md) covers the local library, deletion and vulnerability reporting.

## License

MIT. The icon is a tracing of the author's own reference image (2026-12-05), supplied by him, and is covered by the same license.
