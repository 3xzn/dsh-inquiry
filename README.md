# dsh-inquiry · 问学

**问学 (Inquiry)** is a learning mode for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH), built as an agent preset plus one local library.

Its thesis, in one sentence: **to explore a human–AI learning paradigm for this era — free, open, individual, multi-disciplinary, and free to cross between fields.** (The Chinese original is the primary text: 「探索新时代的自由、开放、个性化、多学科与领域自由交叉的人机交互学习范式」.)

Everything else follows from that sentence, so start there rather than with the feature list.

## Why it is built this way

Turning a textbook into a plugin is the easy move, and it is the one this project refuses. A textbook's sequencing and averaging were compromises under scarcity — the conditions of print, classrooms and examinations. Knowledge and thought themselves are a network, and a learner's interest grows along the way, not on a schedule. Reproducing the textbook's authority on a system that no longer needs those compromises is regression, not teaching.

So the mode gives no roadmap, no chapter list, no levels, no progress bar, and no "degree of understanding". What it keeps instead is what actually carries a second session: the questions this person asked, the grounds and connections that answered them, what stayed open, which forms worked and under which conditions.

The second leg is a critique of ordinary "understanding". Most systems treat every understanding as conceptual understanding, then add qualifiers to distinguish "depth" or "true understanding". On this project's account, understanding happens when a question is answered by connecting grounds to a result, and the apparent hierarchy comes from mistaking two different objects — an item of knowledge and an *idea* — for one object measured at two levels. Hence: no scores, no levels; record the movement instead.

There is no single test for "learned it". The test depends on the object and on what the learner wants from it: for an item of knowledge, being able to answer questions about it is enough; for an idea, being able to state how it arises, where it applies, why it is needed and whether it generalises; for an exam, whether the exercise is a real problem of the thing being learned rather than a patterned drill. The mode does not apply a rubric; it asks what this turn's object was and what the learner was after.

The failure this design guards against is concrete: **quietly turning back into a course**. The defence is structural — the schema has no fields for paths, levels or progress, events are never rewritten, and the protocol states the prohibitions.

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

**Injection.** On the first turn of a session the portrait is injected directly, as the background of the relation, together with three to five form cases that match the current topic — given as cases, with the instruction to check whether their conditions still hold. Later turns are silent; switching domain adds one case block. Other modes never receive this injection; they can call the read-only tools if they want it.

**Reflection.** When a real turn ends and the agent goes idle, one task turn reviews it in the same session and writes what the teaching turn missed. It is skipped for subagents, trivial replies and within 60 seconds of the previous reflection. It never rewrites events.

**Consolidation.** Three hours after the last activity, one task turn promotes repeated forms into method cases and supersedes portraits that newer events contradict. Peak hours (9–12, 14–18 local) are skipped.

The client half folds both task turns into one status row in the transcript; the model-facing text is untouched.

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

Then create a session and pick **问学 / Inquiry**. No dependencies are installed: the memory layer only uses `node:sqlite`.

## Data

- Library: `$DSH_HOME/storages/dsh-inquiry/learn.db` (SQLite, WAL, `user_version = 3`).
- Artifacts: `$DSH_HOME/storages/dsh-inquiry/artifacts/` — where the mode is told to put anything worth keeping.
- Nothing leaves the machine. Deleting that directory erases the learning memory; the plugin recreates an empty one on next use. For a single record use `inquiry_forget`, which reports the deleted id.

## Config

Both halves accept `homeDir` (defaults to `$DSH_HOME/storages/dsh-inquiry`). Set it on both rows or neither — they open the same library independently.

The preset half also accepts `reflect` (default `true`), `dream` (default `true`), `reflectCooldownMs` (default `60000`), `dreamIdleMs` (default `10800000`, three hours) and `avoidPeakHours` (default `true`).

## Tests

```
npm test
```

No dependencies, plain Node: `test/selfcheck.mjs` (memory layer), `test/wirecheck.mjs` (preset half against a stubbed host, including reflection and consolidation scheduling), `test/standard-drift.mjs` (the preset's plugin list against the installed `standard.patch.yml`; it reports SKIP when no DSH installation is found). `test/fold-fixture.html` exercises the client-side folding engine in a browser against markup copied from the host's chat flow.

## Status

0.5.0 — the client half folds the reflection and consolidation turns into one status row. 0.4.0 added end-of-turn reflection and idle consolidation. The repository stays private; publishing waits until the folding and the rest of the memory features have been used a few more times (ledger `PD-0143`).

Named three times on purpose: `dsh-teach` (teaching) → `dsh-learning-memory` → `dsh-inquiry` / 问学. The last one is the argument: learning starts from the learner's question, not the teacher's syllabus — 学 begins with 问. No compatibility shim, so a session created under an earlier preset id cannot be resumed after upgrading.

- [docs/INTENT.md](docs/INTENT.md) — the blueprint: what this is for, what it refuses, what has no criterion (canonical, Chinese)
- [docs/DESIGN.md](docs/DESIGN.md) — the implementation choices behind the four tables
- [docs/DETAIL.md](docs/DETAIL.md) — data model, tools, scheduling, limits
- [docs/ROADMAP.md](docs/ROADMAP.md) — what is next
- [CHANGELOG.md](CHANGELOG.md)

## License

MIT.
