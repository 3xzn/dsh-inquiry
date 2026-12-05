# dsh-inquiry

**问学 (Inquiry)** — a learning mode for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH): an agent preset that remembers the person it studies with, instead of running a course.

Most "learning mode" plugins hand you a roadmap, a chapter list and a progress bar. This one starts from the opposite thesis: a course is a projection onto a person that was never asked for. What actually carries a second session forward is much narrower — **what this person asked, what I tried, what happened, and what is still open**.

## What it records

Four tables in one local SQLite library:

| Table | What it holds |
|---|---|
| `events` | One teaching-learning event: object, form, question, grounds, connection, result, what stayed open, his reaction, his exact words. Answers link back to the question they answer; old rows are never rewritten. |
| `portrait` | The learner portrait as a *relation*, not a profile: `self` (his words, verbatim), `observation` (mine, with situation and evidence), `boundary`, `goal`, `state`, `language`. No scores, no levels. Corrections add a new row and supersede the old one. |
| `methods` | Worked-form cases: content, form, conditions, reaction, effect. A case, never a rule. |
| `materials` | Where a text lives, what it is for, how far it can be trusted, what bites. |

## What it injects

First turn of a session, before the user message: the portrait (given directly — it is the background of the relation) and 3–5 form cases matching the current topic (given *as cases*, with the instruction to check whether the conditions still hold). Later turns are silent; switching to another domain with recorded cases adds one case block. Other modes never receive this.

## After the turn

Two task turns run on their own, both as ordinary plugin-sourced messages:

- **Reflection (轮末反思)** — when a real turn ends and the agent goes idle, one task turn reviews it and writes what the teaching turn missed (`inquiry_record`). Skipped for subagents, trivial replies and within 60 s of the previous reflection; it never rewrites events.
- **Consolidation (闲置整理)** — three hours after the last activity, one task turn promotes repeated forms into method cases and supersedes portraits that newer events contradict. Peak hours (9–12, 14–18) are skipped.

## Tools

| Tool | Scope | Purpose |
|---|---|---|
| `inquiry_record` | this mode only | write one event / portrait / method / material |
| `inquiry_portrait` | global, read-only | portrait view, by topic |
| `inquiry_methods` | global, read-only | form cases, by content or domain |
| `inquiry_open` | global, read-only | questions that no answer event points at |
| `inquiry_trace` | global, read-only | events by object, domain, link or query |
| `inquiry_read` | global, read-only | one record by id |

The read-only tools are visible in every mode so another session can ask "how does he learn" without switching modes. Writing is scoped to the preset.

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
- Nothing leaves the machine. Deleting that directory erases the learning memory; the plugin recreates an empty one on next use.

## Config

Both halves accept `homeDir` (defaults to `$DSH_HOME/storages/dsh-inquiry`). Set it on both rows or neither — they open the same library independently.

The preset half also accepts `reflect` (default `true`), `dream` (default `true`), `reflectCooldownMs` (default `60000`), `dreamIdleMs` (default `10800000`, three hours) and `avoidPeakHours` (default `true`).

## Tests

```
npm test
```

Two suites, no dependencies, plain Node: `test/selfcheck.mjs` (60 checks on the memory layer) and `test/wirecheck.mjs` (48 checks on the preset half against a stubbed host, including reflection and consolidation scheduling).

## Status

0.4.0 — end-of-turn reflection and idle consolidation. They show in the transcript as a compact notice row plus one short reply line; folding them into a single card needs the client half in ROADMAP. No compatibility shim across preset ids.

0.3.1. Named three times on purpose: `dsh-teach` (teaching) → `dsh-learning-memory` → `dsh-inquiry` / 问学. The last one is the argument: learning starts from the learner's question, not the teacher's syllabus — 学 begins with 问. No compatibility shim — a session created under an earlier preset id cannot be resumed after upgrading.

- [docs/DESIGN.md](docs/DESIGN.md) — why the four tables, why the portrait/case asymmetry
- [docs/ROADMAP.md](docs/ROADMAP.md) — what is next, including the end-of-turn reflection and idle consolidation designs
- [CHANGELOG.md](CHANGELOG.md)

## License

MIT.
