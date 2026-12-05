# Changelog

All notable changes to this plugin. One section per release, newest first; published sections are not edited.

## [0.5.1] — 2026-12-05

- **Thesis wording.** The one-sentence thesis now reads 「探索新时代的开放、个性化、多学科与领域自由交叉的人机交互学习范式」 — the leading 「自由、」 was dropped by the author. Updated in `docs/INTENT.md`, both READMEs and the package description.
- **New icon.** A blue 「门」 frame (left stroke, top-turning-hook, and 门's own dot) with one amber question mark inside, its dot round again: 门 + ? reads as 问. Frame strokes carry a calligraphic weight contrast — thin left and top, heavier right-with-hook — and the question mark keeps at least a unit of air from the frame; the first pass read as a picture frame with a sticker. Drawn at 36×36 on a transparent field, flat colours, legible at row size; the old book-with-ribbon icon said "reading", not "asking".
- **README opening.** Icon, title, the one-sentence thesis, a prominent 简体中文 / English switch and a row of badges (license, version, DSH, Node, tests) come first, so the two language files share one entry point. The English README carries the thesis in English only — a Chinese quotation would leave non-Chinese readers without the sentence that matters most.

## [0.5.0] — 2026-12-05

- **Blueprint written down.** `docs/INTENT.md` now holds the project's thesis, what it refuses, and what has no single criterion, with sources (ledger `PD-0144`–`PD-0148`, the 2026-12-04 session, the math-training essay's line numbers). README and `docs/DESIGN.md` were rewritten around it; the four tables are presented as supporting structure, not as the point.
- **Client half.** `client.js` folds the reflection and consolidation task turns into one status row in the chat flow, collapsed by default. It recognises a task turn by its rendered summary (`问学 · 学习反思（轮末）` / `问学 · 学习记忆整理（闲置）`), groups rows by `data-chat-turn`, and hides them with one attribute selector. Fails closed: no match, no change. `dsh.client` added to the manifest.
- **`inquiry_forget`.** Delete one event/portrait/method/material by id, or empty the whole library when `confirm` is literally `DELETE-ALL`. Scoped to the preset; the host half stays read-only. Reported ids make deletion verifiable.
- **Standard-drift self-check.** `test/standard-drift.mjs` compares the preset's child list with the installed `standard.patch.yml` (read straight out of `app.asar`, no Electron needed). Whitelisted: `tool-plugin-manager`, `tool-plugin-market`. SKIPs with exit 0 when no DSH is found.
- The reflection prompt now judges by object and intent instead of a rubric, and names method cases as its main product (ledger `PD-0144`, `PD-0147`).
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
