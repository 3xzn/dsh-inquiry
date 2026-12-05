# How the four tables carry the blueprint

The blueprint is [INTENT.md](INTENT.md). This note only covers the implementation choices that follow from it: why four tables, why the injection is asymmetric, why the client half works at the DOM level. Read INTENT first; if a choice here contradicts it, this file is the one that changes.

## 1 Learning is an activity between three things

A learning session has three moments:

1. **The learner** — his state, goals, existing grasp, language, boundaries.
2. **The content** — the item of knowledge or the idea itself, which does not change because of who is learning it.
3. **The form** — how it is presented: order, examples, materials, rhythm, what to do with the hands.

Understanding happens in the relation: he meets the content through a form, a question gets connected to its grounds. A curriculum is that relation projected onto a timeline, and it freezes the form before the person has spoken.

That projection is what INTENT §1 refuses. This file only records how the refusal is enforced: no path, level, progress or mastery column exists in the schema; adding one requires a migration and a change to the blueprint first.

## 2 `events` — the unit is a question answered, not a lesson delivered

An event records object, form, question, grounds, connection, result, what stayed open, his reaction, and his exact words.

Two rules keep it honest:

- **An answer is a new row that points at the question** (`answerTo`). The question row is never edited. What was open stays visible as history; no status column pretends the movement did not happen.
- **A diary line is not an event.** "Taught X today" is rejected: it contains neither what he asked nor what changed.

## 3 `portrait` — a judgment about the relation, not a profile of the person

The portrait answers one question: *when studying with this person, what should I do?* The test for every entry is whether it can change the form. If it cannot, it is a fact, not a portrait.

- Six kinds: `self` (his words, verbatim), `observation` (mine, with situation and evidence), `boundary`, `goal`, `state`, `language`.
- No scores, no levels, no "degree of understanding". INTENT §3 explains why that scale is a mistake about the object, not a matter of tone.
- Corrections add a row that supersedes the old one. The old one stays readable.

## 4 `methods` — a case, never a rule

A method row binds content, form, conditions, reaction and effect: what worked, for what, under which conditions. Calling it a rule would make the agent classify the current situation under an old form instead of looking at it.

## 5 The injection is asymmetric for that reason

At the first turn the plugin injects two blocks:

- **The portrait, directly.** It is a concrete determination of this relation and can be given as background.
- **Three to five method cases, as cases.** With the instruction: these are past attempts, check whether the conditions still hold, keep it if they do, change it if they do not, record the result afterwards.

Injecting the cases as rules would make the agent apply them blindly. Not injecting them at all would leave it unaware of what has already been tried. Cases do both jobs: they say what was tried, and they force a judgment about the present.

## 6 Reflection and consolidation are task turns, not hooks

Writing memory inside the teaching turn was tried and rejected: it splits one turn's attention and loses what happens after the last message. Instead the preset listens for `agent/status === 'idle'` and queues one ordinary turn with a plugin-sourced notice. That turn sees the finished conversation in context, so nothing is re-uploaded, and it writes with the same `inquiry_record` the teaching turn uses.

Consolidation is the same mechanism on an idle timer. It may add method cases and supersede portraits; it may not rewrite events.

Both are fail-open: if the task turn cannot start, the conversation is untouched.

## 7 The client half folds at the DOM level

The chat flow exposes no slot for "this turn is a plugin task", and replacing the `context` node kind would shadow every plugin notice. The client half therefore does what meow-memory does: it finds the task turns by their rendered summary, groups the flow rows by their `data-chat-turn` attribute, hides them with one attribute selector, and inserts one toggle row before the first of them.

Consequences worth knowing:

- It depends on host markup (`[data-slot="conversation.chat.flow"]`, `[data-chat-turn]`, `[data-context-summary]`), so a DSH UI refactor can break it. It fails closed: no match, no change.
- The model-facing text is untouched; folding is display only.
- `test/fold-fixture.html` runs the same engine against markup copied from the host, so a break shows up before shipping.

## 8 Artwork rules for the icon

Written down after two rounds of the author rejecting a draft, so they do not have to be repeated:

- **36×36 viewBox, transparent field, no tile.** Plugin Manager draws its own tile behind the icon.
- **Read as a character, not as an abstraction.** The mark is 「门」's three strokes (left vertical, top-turning-hook, its dot) with one question mark inside: 门 + ? reads as 问. An earlier version replaced the 口 with a square dot; it read as a framed question, not as the character.
- **Weight contrast carries the calligraphy.** Left vertical and top bar are thinner than the right vertical-with-hook; equal strokes made it look like a picture frame.
- **The question mark keeps its round dot and one colour.** The 门 frame is blue `#2F6FB0`, the question mark deep amber `#C2570B`; two colours, no tints, no gradients.
- **Leave air.** At least one unit between the question mark and the frame; the dot of 门 tucked at the corner rather than floating.

## What this design gives up

- No path, level or progress state at all, including "where he is in a subject". The mode cannot answer "how far along is he" — that question assumes the timeline the design refuses.
- No automatic rewriting of events. Duplication is resolved by `supersedes` on portraits and methods, not by a rewrite pass.
- One global library, not per-workspace: the learning relation is the unit, not the repository.
- No compatibility shim across preset ids.
