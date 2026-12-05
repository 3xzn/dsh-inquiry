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

Written down after three rounds of the author rejecting a draft. The numbers are the spec the icon is generated from; they are not a description of something drawn by eye.

- **36×36 viewBox, transparent field, no tile.** Plugin Manager draws its own tile behind the icon.
- **门 is three separate strokes, because the character is.** In the installed sans (Microsoft YaHei UI, 600 px em) `门` renders as three disconnected ink pieces: the 点 (0.23 × 0.20 of the ink box), the 竖 (0.093 wide, top at 0.21 of the height), and the 横折钩 (starts at 0.358 of the width). Gluing the dot into the corner turns the mark into a picture frame with a speck in it; the gap is the letter.
- **One weight, no calligraphic contrast.** All three frame strokes are 2.0 units inside a 19.6 × 22.8 ink box (0.10 of the width). An earlier version thinned the left vertical and thickened the right; at row size that reads as a frame, not as writing.
- **The question mark is built from a spec, not by hand.** Width 0.505 H, stroke 0.12 H, elliptical bowl with ry/rx = 1.1, terminal and stem cut flat (butt caps), stem to 0.745 H, dot 0.15 H with a 0.13 H gap. A hand-drawn arc-and-dot reads as distorted even when its bounding box is right.
- **Warm frame, cool mark.** 朱 `#E8551F` for 门, Klein blue `#002FA7` for the question — the safety-orange / IKB pair of the Swiss palette. The larger mass takes the warm colour, the small mark the cold one; the earlier cold-frame / warm-mark pairing had the two colours fighting.
- **Separation and air are the content.** The 点 clears the 竖 by 0.7 unit and the 横折钩 by 1.4; the question mark keeps at least 1.5 units of air from every frame stroke.
- **Judge pixels, not coordinates.** Render at 20 / 24 / 36 / 48 / 96 / 160 px beside installed plugin icons, on light and dark, and look at the result before calling it done.

## What this design gives up

- No path, level or progress state at all, including "where he is in a subject". The mode cannot answer "how far along is he" — that question assumes the timeline the design refuses.
- No automatic rewriting of events. Duplication is resolved by `supersedes` on portraits and methods, not by a rewrite pass.
- One global library, not per-workspace: the learning relation is the unit, not the repository.
- No compatibility shim across preset ids.
