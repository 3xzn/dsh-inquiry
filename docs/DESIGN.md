# How the design of Inquiry follows from its view of learning

The [author's statement of intent](INTENT.md) starts with the freedom to choose what to study, how to study it and when to stop. This document traces the consequences of that choice through the preset, the library and the client. See [data and behavior](DETAIL.en.md) for implementation details.

## 1 What gives a freely chosen course of study continuity?

A syllabus can identify the next chapter. It cannot predict which question a learner will carry from that chapter into another field or which part of a past conversation will matter there. Inquiry therefore keeps the content of an encounter and the circumstances under which it took place. A later session can start from the learner's own question, inspect the reasons for an answer and reconsider the teaching approach.

Three things can change independently.

- **The learner.** A goal, a boundary, a prior attempt or a recent correction can affect the next step.
- **The object.** A definition, the origin of a technique, a sound, a gesture or a choice may call for quite different evidence. The learner may still be looking for words to describe it.
- **The form of teaching.** A proof, a counterexample, a single hint, a listening comparison and an entire course can all be appropriate under different conditions.

The schema keeps `object_type` and `intent` as free text. It leaves course enrollment, chapter position and grades to tools chosen for those purposes. Learners can organize their own questions into sets, look across several domains or take a selection away as Markdown. None of these arrangements changes how future events must be recorded.

## 2 From a question to an explanation

The project's working account of understanding starts with a difficulty. An explanation resolves a particular question when the learner can connect its grounds to a result. The question may only become clear after an attempt to answer it. This matters for both capture and feedback.

Consider the [factorization example](../README.md#what-counts-as-understanding). Expansion can settle why an equality holds. To discover why someone would construct that square, the learner has to examine the goal, what the original expression already offers and the conditions under which the move works. A global mark of “partly understood” loses the distinction. The next teacher needs to know which question survived.

| Decision | Representation | Consequence |
| --- | --- | --- |
| Keep a remark before it becomes a question | An `utterance` event can stand alone. A question can point to its source and a span of text | The original wording survives a later interpretation |
| Distinguish interpretation from a learner's own question | `source_kind` separates `he_asked`, `reconstructed` and legacy `unknown` | Only questions explicitly asked by the learner are eligible for line feedback |
| Let a reply address several questions | An answer event can support several rows in `understandings`. Each row links one question to its grounds, reasoning, result and outstanding concerns | The learner can confirm one explanation and dispute another |
| Keep a change of mind inspectable | `supersedes` records a replacement. `line_links` records dependency, contrast, refinement or subsumption | A later correction has a traceable predecessor |
| Revisit a shared premise | `understanding_grounds` associates a ground with each explanation that uses it | A refuted or replaced ground can prompt review even if the learner previously confirmed the explanation |
| Trace an actual follow-up | `follows` points to a preceding question or answer | A shared subject alone cannot manufacture a conversation chain |

The data can record what the learner tried before a hint and what happened afterwards. A self-report, the validity of a premise and an independent attempt provide different evidence. The plugin cannot infer independent competence from an accepted reply.

## 3 The portrait records what could change a teaching decision

A portrait entry should answer a practical question. What would we do differently with this learner in this situation? In the [semiotics example](DEMO.md), knowing why the learner wanted semiotic analysis allowed a later conversation to begin with a problem about how meaning arises. A subject label by itself would not have justified skipping the introductory survey.

The six entry kinds cover the learner's words, observations with context and evidence, boundaries, goals, current state and language preferences. A correction supersedes the earlier judgment. The older record remains available for inspection.

## 4 A teaching method has conditions

A `methods` entry binds the content, approach, conditions, response and outcome of an attempt. “Ask what term is missing” can be useful when the learner has already decided to construct a square. Earlier in the same problem that hint might give away exactly what they wanted to discover. The preset asks the agent to check whether the circumstances still apply before borrowing a method.

## 5 What the next session receives

The first turn receives the current portrait and up to five relevant teaching cases. When no topic is recognized, automatic portrait selection keeps global entries and language preferences. Manual browsing can still span topics. A recognized topic change can add scoped portrait entries and cases together. Each portrait category gets an equal initial share of the available space, then unused space is redistributed. Only complete displayed entries contribute portrait IDs. An explicit request to resume can add up to three prior questions from the learner. Matching uses text, unresolved status and recency. The agent can query utterances and observations separately. Absence of a record says little about ability.

### The learning view and other readers

`view.js` groups records by topic, time, reply or explicit follow-up. Its map counts each record under a single primary subject. All related tags remain searchable. The viewer can select questions, grounds, connections and results in combination. A question set holds chosen references, while a note captures a particular reading of them at a point in time.

`library.js` provides a separate [read protocol](LIBRARY.md) for clients that want other arrangements. Its stable IDs and typed edges allow a reader to follow an argument across subjects. The same-origin source endpoint resolves visible text from retained DSH messages on demand. Historic candidate replies carry a distinct label. The graph does not include complete chat transcripts.

## 6 The language contract is a prompt section, checked on the finished reply

The contract is not a per-turn chat notice. It is a dynamic `systemPrompt.section` assembled from the active `language` portraits on every step: the model sees it each turn, the user does not get a new notice row each turn, and archiving or deleting the portrait removes it on the next step. A per-turn notice would have been the obvious implementation, but it would add a visible plugin row to every turn for a preference that rarely changes.

The check cannot run at `agent/pre-step`. The host gives that hook only the user messages claimed by the step (`decision.messages`), not the previous assistant reply, so the plan's "check the previous reply before the next step" had no text to check. The check therefore runs on the `session/event` feed for `assistant/message`, where the committed message with its id and content is available. Only text-only final replies on user-started turns are checked; a message with a tool-call block is an intermediate step, and turns started by a plugin (this plugin's reflection/consolidation, meow-memory's reflection) are skipped.

The preset enables individual checks only when it recognises the corresponding preference. The rules are deliberately narrow (`PD-0160=B`): a Chinese-only heading is a fact, an identifier-like inline code span containing CJK is a fact, and a long English sentence repeated verbatim from the previous reply is a fact. Pure Chinese terms in backticks are not checked, and the body's CJK ratio is not computed: technical answers contain English terms, code and book titles, so a ratio threshold would produce mostly false positives. Facts go to `contract_checks`; the next turn injects at most one `[语言检查]` line, once per assistant message. There is no gate, no running total and no `3/5` escalation.

### 6.1 The action bar is a user action, bound after commit

The client reads through a host resource route and writes through same-origin POST handlers. Agent tools cannot confirm a line. Message approval is independent of line feedback. A second click withdraws a verdict. The status transitions are available through `inquiry_read`.

A teaching turn binds newly recorded answers to the final message after commit. Reflections can reference recent replies by id. Automatic inheritance requires one unambiguous candidate. Lines without a message id remain visible in the viewer. A refresh event connects completed work to the client.

## 7 Reflection and consolidation use task turns

The teaching turn can record events directly. When the agent becomes idle after two substantive turns by default, a reflection can fill gaps from recent turns. It uses the same tools and consumes a model turn. The manual commands are `/inquiry-reflect` and `/inquiry-dream`.

Consolidation is the same mechanism on an idle timer, with two extra guards: a `dreamDirty` flag is set by a substantive user turn and cleared when a dream starts (so an open session does not consolidate every three hours forever), and a real user turn clears the pending timer (so a dream does not fire mid-turn). It may add method cases and supersede portraits; it may not rewrite events.

Both are fail-open: if the task turn cannot start, the conversation is untouched.

## 8 The client half folds at the DOM level

The chat flow exposes no slot for "this turn is a plugin task", and replacing the `context` node kind would shadow every plugin notice. The client half therefore does what meow-memory does: it groups the flow rows by their `data-chat-turn` attribute and hides them with one attribute selector.

The hard part is recognising the task turn. A `followup` message is a waking input: the host renders it as `turn-trigger`, not `context`, so `data-context-summary` is not present. The fold therefore requires all three:

- a `turn-trigger` row in the turn;
- no `user` or `steering` row in the same turn;
- an `assistant-step` row whose text starts with `Inquiry reflection:`, `Inquiry review:`, `问学反思：` or `问学整理：` (0.5.7; older `已补记` / `整理：` still fold; the shared `无需记忆` / `无需整理` no longer does, because meow-memory's no-op reflection says the same thing).

Turns that fail any condition are left alone, including other plugins' `turn-trigger` rows. `data-context-summary` is still the right marker for `context` rows, but it is not used for task turns.

Consequences worth knowing:

- It depends on host markup (`div[data-chat-flow]`, `[data-chat-turn]`, `[data-chat-flow-kind]`) and on the assistant keeping the one-line reply, so a DSH UI refactor or a prompt change can break it. The flow can contain nested `div[data-chat-flow]` elements: a `turn-process` group puts its members inside one, so the row scan must cover descendants, not only direct children. It fails closed: no match, no change.
- The model-facing text is untouched; folding is display only.
- `test/fold-fixture.html` runs the same engine against the host's real shape: `div[data-chat-flow]`, a `turn-trigger` row plus the assistant reply, with the reply inside a nested process-group flow. The 0.5.6 fixture used a `data-slot` container the host never renders, so it passed while the real fold did nothing. The fixture now uses the actual flow container, nested group rows, and a negative meow case, so that failure cannot quietly return.

## 9 Icon and sidebar

The author supplied the original 门 and question mark design under MIT. The package icon uses the same three strokes for 门, with a larger question mark for small tiles. The native sidebar uses a single-colour version that follows the host theme. The waveform in the README illustrates the acoustics example in the learning view.

## 10 Working with other learning plugins

The library and the tools are namespaced (`inquiry_*`, `$DSH_HOME/storages/dsh-inquiry`), so a course, level, progress or exam plugin can keep its own state beside this one. The mode neither copies that state nor requires the other plugin to be off. When both are on, each writes its own side.

The preset declares its own tool list (see `cordis.patch.yml`), so a plugin's tools appear in this mode when they are registered at the profile root. Installing or removing plugins happens in Standard mode, where `tool-plugin-manager` and `tool-plugin-market` are mounted; the preset deliberately leaves both out.

## What this design gives up

- A course plugin can report progress through its own curriculum. Inquiry cannot supply a universal measure of a learner’s progress from the contents of its library.
- No automatic rewriting of events. Duplication is resolved by `supersedes` on portraits and methods, not by a rewrite pass.
- Workspaces share a library by default. Continuity across projects comes with a privacy cost. See [Security](../SECURITY.md).
- No compatibility shim across preset ids.
