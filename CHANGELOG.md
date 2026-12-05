# Changelog

All notable changes to this plugin. One section per release, newest first; published sections are not edited.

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
