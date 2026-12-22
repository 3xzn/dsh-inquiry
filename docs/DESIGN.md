# How the content tables and understanding lines carry the blueprint

[INTENT.md](INTENT.md) describes the learning theory behind Inquiry. This document explains how the data model, the teaching preset and the viewer implement it.

## 0 The design in one page

A learner brings an object of attention and an intention. Someone listening to two tones might want to hear the pulses, explain them or tune an instrument. Each goal calls for different evidence. An utterance can stay an utterance until a question takes shape.

When a learner does ask a question, the library links it to explanations. Each explanation can cite reusable grounds, explain the connection and state a result. The learner's feedback, the reliability of those grounds and an independent attempt remain separate. These distinctions let a later session resume at a specific point or try another approach.

The preset records events, relevant preferences, teaching cases and references. The host exposes read tools across modes. The client groups records for review. The [graph API](LIBRARY.md) also lets a separate viewer select a subset of nodes and follow their edges. A record has one primary display tag and can be found through several subjects. The library derives additional tags at read time and preserves the recorded tags.

## 1 Learning is an activity between three things

A learning session has three moments:

1. **The learner** — his state, goals, existing grasp, language, boundaries.
2. **The content** — the item of knowledge or the idea itself, which does not change because of who is learning it.
3. **The form** — how it is presented: order, examples, materials, rhythm, what to do with the hands.

Understanding happens in the relation: he meets the content through a form, a question gets connected to its grounds. A curriculum is that relation projected onto a timeline, and it freezes the form before the person has spoken.

That is why the schema refuses to make that projection the default: no path, level, progress or mastery column exists. A course, a level, a progress view or an exam enters when the learner or another plugin brings it, and then it is data the mode works with, not a structure the mode imposes.

## 2 `events` and `understandings` — questions and possible explanations

An event records an utterance, a question, an answer, an observation, a totalization or a source. A line records the connection: question → grounds → connection → result. A question is one self-contained row; an answer is the source it came from, not the understanding itself. Several questions in one utterance get several questions and several lines.

Three distinctions matter.

- **An answer is a source row.** It may point at a question (`answerTo`, legacy) or stand alone; a line records an explanation. Revisions keep the earlier account and feedback changes have their own history. `supersedes` replaces a line; `subsumes` keeps the old one as a moment of a higher result. What was open stays visible as history; no status column pretends the movement did not happen.
- **A diary line is not an event.** "Taught X today" is rejected: it contains neither what he asked nor what changed.
- **A question carries its provenance and its predecessor.** `source_kind` separates a question he actually asked from one reconstructed out of a statement; only the former is offered for confirmation. `follows` is one explicit edge to the question or answer it continues — the chain records what was asked next, and rows without an edge stay unlabelled rather than being guessed from their object.

## 3 `portrait` — a judgment about the relation, not a profile of the person

The portrait answers one question: *when studying with this person, what should I do?* The test for every entry is whether it can change the form. If it cannot, it is a fact, not a portrait.

- Six kinds: `self` (his words, verbatim), `observation` (mine, with situation and evidence), `boundary`, `goal`, `state`, `language`.
- Scores and levels are not stored here. The blueprint's account of understanding explains why the scale is a mistake about the object, not a matter of tone; an exam plugin can keep its own grades.
- Corrections add a row that supersedes the old one. The old one stays readable.

## 4 `methods` — a case, never a rule

A method row binds content, form, conditions, reaction and effect: what worked, for what, under which conditions. Calling it a rule would make the agent classify the current situation under an old form instead of looking at it.

## 5 The injection is asymmetric for that reason

At the first turn the plugin injects two blocks:

- **The portrait, directly.** It is a concrete determination of this relation and can be given as background.
- **Up to five relevant cases with conditions and effects.** With the instruction: these are past attempts, check whether the conditions still hold, keep it if they do, change it if they do not, record the result afterwards.

Injecting the cases as rules would make the agent apply them blindly. Not injecting them at all would leave it unaware of what has already been tried. Cases do both jobs: they say what was tried, and they force a judgment about the present.

Explicit requests to pick up a thread can add up to three prior questions from the learner. Matching uses lexical overlap, pending status and recency. A missing record says little about ability. The agent can also query original utterances or observations by event kind.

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
- an `assistant-step` row whose text starts with `问学反思：` or `问学整理：` (0.5.7; older `已补记` / `整理：` still fold; the shared `无需记忆` / `无需整理` no longer does, because meow-memory's no-op reflection says the same thing).

Turns that fail any condition are left alone, including other plugins' `turn-trigger` rows. `data-context-summary` is still the right marker for `context` rows, but it is not used for task turns.

Consequences worth knowing:

- It depends on host markup (`div[data-chat-flow]`, `[data-chat-turn]`, `[data-chat-flow-kind]`) and on the assistant keeping the one-line reply, so a DSH UI refactor or a prompt change can break it. The flow can contain nested `div[data-chat-flow]` elements: a `turn-process` group puts its members inside one, so the row scan must cover descendants, not only direct children. It fails closed: no match, no change.
- The model-facing text is untouched; folding is display only.
- `test/fold-fixture.html` runs the same engine against the host's real shape: `div[data-chat-flow]`, a `turn-trigger` row plus the assistant reply, with the reply inside a nested process-group flow. The 0.5.6 fixture used a `data-slot` container the host never renders, so it passed while the real fold did nothing. The fixture now uses the actual flow container, nested group rows, and a negative meow case, so that failure cannot quietly return.

## 9 Icon and sidebar

The author supplied the original 门 and question mark design under MIT. The package icon uses the same three strokes for 门, with a larger question mark for small tiles. The native sidebar uses a single-colour version that follows the host theme. The waveform in the README illustrates the beats example.

## 10 Working with other learning plugins

The library and the tools are namespaced (`inquiry_*`, `$DSH_HOME/storages/dsh-inquiry`), so a course, level, progress or exam plugin can keep its own state beside this one. The mode neither copies that state nor requires the other plugin to be off. When both are on, each writes its own side.

The preset declares its own tool list (see `cordis.patch.yml`), so a plugin's tools appear in this mode when they are registered at the profile root. Installing or removing plugins happens in Standard mode, where `tool-plugin-manager` and `tool-plugin-market` are mounted; the preset deliberately leaves both out.

## What this design gives up

- The library holds no path, level, progress or mastery state, including "where he is in a subject". It cannot answer "how far along is he" from its own data. If a course plugin holds that state, ask that plugin.
- No automatic rewriting of events. Duplication is resolved by `supersedes` on portraits and methods, not by a rewrite pass.
- One global library, not per-workspace: the learning relation is the unit, not the repository.
- No compatibility shim across preset ids.
