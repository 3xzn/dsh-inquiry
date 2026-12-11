# How the content tables and understanding lines carry the blueprint

The full argument is in [INTENT.md](INTENT.md); the one-page summary below is enough to follow this note. This file only covers the implementation choices that follow from it: why these tables and the line unit, why the injection is asymmetric, why the client half works at the DOM level. If a choice here contradicts the blueprint, this file is the one that changes.

## 0 The design in one page

Three claims generate the schema. Learning is a relation between a learner, content and a form; understanding happens when a question is answered by connecting grounds to a result. A knowledge point and an idea are not two levels of one object: they answer different questions and require different activity. An idea's questions — how it arises, where it applies, why it is necessary, whether it generalises — cannot be answered by receiving a conclusion; they require having generated it, retrieved it, been blocked by it, and asked further. A curriculum is that relation projected onto a timeline, and it fixes the form before the person speaks. The mode therefore refuses the curriculum as a default but accepts it when the learner brings it. What must survive a session is the process by which questions are answered, plus the conditions that changed how the next form was chosen. Hence the content tables (events, portrait, methods, materials) plus the line unit (understandings, grounds, understanding_grounds, line_links), and no path, level or progress column. The rest of this file explains each choice; the blueprint gives the full argument, but this file should be readable on its own for the implementation.

## 1 Learning is an activity between three things

A learning session has three moments:

1. **The learner** — his state, goals, existing grasp, language, boundaries.
2. **The content** — the item of knowledge or the idea itself, which does not change because of who is learning it.
3. **The form** — how it is presented: order, examples, materials, rhythm, what to do with the hands.

Understanding happens in the relation: he meets the content through a form, a question gets connected to its grounds. A curriculum is that relation projected onto a timeline, and it freezes the form before the person has spoken.

That is why the schema refuses to make that projection the default: no path, level, progress or mastery column exists. A course, a level, a progress view or an exam enters when the learner or another plugin brings it, and then it is data the mode works with, not a structure the mode imposes.

## 2 `events` and `understandings` — the unit is a question, the line is the understanding

An event records an utterance, a question, an answer, an observation, a totalization or a source. A line records the connection: question → grounds → connection → result. A question is one self-contained row; an answer is the source it came from, not the understanding itself. Several questions in one utterance get several questions and several lines.

Two rules keep it honest:

- **An answer is a source row.** It may point at a question (`answerTo`, legacy) or stand alone; the line is what records understanding, and the old line is never edited. `supersedes` replaces a line; `subsumes` keeps the old one as a moment of a higher result. What was open stays visible as history; no status column pretends the movement did not happen.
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
- **Three to five method cases, as cases.** With the instruction: these are past attempts, check whether the conditions still hold, keep it if they do, change it if they do not, record the result afterwards.

Injecting the cases as rules would make the agent apply them blindly. Not injecting them at all would leave it unaware of what has already been tried. Cases do both jobs: they say what was tried, and they force a judgment about the present.

## 6 The language contract is a prompt section, checked on the finished reply

The contract is not a per-turn chat notice. It is a dynamic `systemPrompt.section` assembled from the active `language` portraits on every step: the model sees it each turn, the user does not get a new notice row each turn, and archiving or deleting the portrait removes it on the next step. A per-turn notice would have been the obvious implementation, but it would add a visible plugin row to every turn for a preference that rarely changes.

The check cannot run at `agent/pre-step`. The host gives that hook only the user messages claimed by the step (`decision.messages`), not the previous assistant reply, so the plan's "check the previous reply before the next step" had no text to check. The check therefore runs on the `session/event` feed for `assistant/message`, where the committed message with its id and content is available. Only text-only final replies on user-started turns are checked; a message with a tool-call block is an intermediate step, and turns started by a plugin (this plugin's reflection/consolidation, meow-memory's reflection) are skipped.

The rules are deliberately narrow (`PD-0160=B`): a Chinese-only heading is a fact, an identifier-like inline code span containing CJK is a fact, and a long English sentence repeated verbatim from the previous reply is a fact. Pure Chinese terms in backticks are not checked, and the body's CJK ratio is not computed: technical answers contain English terms, code and book titles, so a ratio threshold would produce mostly false positives. Facts go to `contract_checks`; the next turn injects at most one `[语言检查]` line, once per assistant message. There is no gate, no running total and no `3/5` escalation.

### 6.1 The action bar is a user action, bound after commit

The action bar is not an agent tool. Confirmation is the learner's act; a tool would let the model confirm its own answer. The static client bundle therefore calls a same-origin resource route registered by the **host half**, and that route accepts only `peer.principal.kind === 'owner'`. Registering it in the host half also keeps the path unique: the host half mounts once per profile, while a preset composition may mount once per session, and duplicate web routes are a composition error. The route is lazy: it opens the library on the first request, so a missing library does not add a startup failure.

The message id cannot be written while the teaching turn is still calling tools: the final assistant message id does not exist yet. The host therefore binds after commit: at the start of a real user turn it records the event-table watermark, and when the text-only final message arrives it binds the `answer` events written above that watermark to the message id. A plugin task turn (reflection or consolidation) has no new user message; an answer it creates inherits the last real reply's id instead. The action bar then maps message → answer event → `understandings` row, which needs no new column: `events.message_id` already exists and `answer_event_id` already points at the source.

Understanding is line-level and approval is message-level. The first writes `understandings.status`, the second writes `message_feedback`; neither is inferred, neither has a default verdict, and there is no confirm-all. A message with no lines and no feedback renders no action, so task summaries and replies that recorded nothing do not grow a pair of buttons. When a task turn finishes, the fold dispatches one client event (`dsh-inquiry:refresh`) so the lesson reply's action bar refetches; without that, lines written by reflection would never reach the reply that was already on screen.

## 7 Reflection and consolidation are task turns, not hooks

Writing memory inside the teaching turn was tried and rejected: it splits one turn's attention and loses what happens after the last message. Instead the preset listens for `agent/status === 'idle'` and queues one ordinary turn with a plugin-sourced notice. That turn sees the finished conversation in context, so nothing is re-uploaded, and it writes with the same `inquiry_record` the teaching turn uses. To keep the cost bounded, the automatic path counts substantive turns and fires every `reflectEveryTurns` (default 2); `/inquiry-reflect` and `/inquiry-dream` enqueue the same task turn on demand, and refuse rather than queue twice.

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

## 9 Artwork rules for the icon

The icon is a **tracing**, not a design. On 2026-12-05 the author supplied a 1024² reference image (white 「门」 and question mark on a dark plate with a rim) after rejecting three interpretations, and asked for an exact copy — colour was the only freedom he left. He confirmed on the same day that the reference is his own and may be released under the project's MIT license. The numbers below were measured from that image (bright mask threshold 190/255, connected components, row and column run lengths) and are what the SVG is built from.

- **36×36 viewBox, and the icon carries its own dark field.** Field `#0C0C0C`, plate disc `#161616` at r 13.54 centred (17.97, 17.76), rim `#4A4A4A` stroke 0.5 on that same circle. This deliberately breaks the "transparent field, no tile" rule: the reference has the field, and the author's instruction outranks the house rule. Removing the field is one line if the Plugin Manager's own tile turns out to be enough.
- **门 is three separate pieces, as in the reference.** 竖: rect (9.39, 11.95) 2.46 × 15.08. 横折钩: one polygon — top bar x 15.68–26.58, y 8.68–10.86; right stile x 24.12–26.58 down to y 27.03; foot x 20.78–26.58, y 24.54–27.03. 点: a 43° bar with corners (11.88, 7.86) (14.99, 10.76) (13.46, 12.40) (10.35, 9.50). The gaps between the three are the letter; do not close them.
- **The question mark**, measured the same way: circular bowl centred (17.95, 16.58), centreline radius 2.74, stroke 2.36, flat cut at 180°, arc to about 6°, one cubic into the stem at (17.95, 20.49), stem to 21.52, dot r 1.47 at (17.95, 23.88).
- **Colours are the reference's**: mark `#FBFBFB`, plate `#161616`, field `#0C0C0C`, rim `#4A4A4A`. The earlier vermilion/Klein-blue pair is retired with the interpretations it belonged to.
- **Verified by pixel overlap, not by eye.** Rendered at 512 px and compared with the reference at the same size, the white mask gives IoU 0.936 with bounding boxes within 0.07 unit. The missing 6 % is the reference's 3-D bevel and drop shadow; a flat icon does not carry those, and at row size they are invisible.
- **Superseded, do not reintroduce**: calligraphic weight contrast, the dot tucked into the corner, the hand-drawn arc-and-dot, the warm-frame/cool-mark palette. Each was my invention; the standing instruction is to copy a supplied reference instead of interpreting it.

## 10 Working with other learning plugins

The library and the tools are namespaced (`inquiry_*`, `$DSH_HOME/storages/dsh-inquiry`), so a course, level, progress or exam plugin can keep its own state beside this one. The mode neither copies that state nor requires the other plugin to be off. When both are on, each writes its own side.

The preset declares its own tool list (see `cordis.patch.yml`), so a plugin's tools appear in this mode when they are registered at the profile root. Installing or removing plugins happens in Standard mode, where `tool-plugin-manager` and `tool-plugin-market` are mounted; the preset deliberately leaves both out.

## What this design gives up

- The library holds no path, level, progress or mastery state, including "where he is in a subject". It cannot answer "how far along is he" from its own data. If a course plugin holds that state, ask that plugin.
- No automatic rewriting of events. Duplication is resolved by `supersedes` on portraits and methods, not by a rewrite pass.
- One global library, not per-workspace: the learning relation is the unit, not the repository.
- No compatibility shim across preset ids.
