# Why four tables and an asymmetric injection

This is the design note behind `dsh-learning-memory`. It is deliberately short: the point is not a theory of education, but four choices that decide what the plugin can remember.

## 1. Learning is an activity between three things, not a curriculum

A learning session has three moments:

1. **The learner** — his state, goals, existing grasp, language, boundaries.
2. **The content** — the idea or skill itself, which does not change because of who is learning it.
3. **The form** — how it is presented: order, examples, materials, rhythm, what to do with the hands.

Understanding happens in the relation: he meets the content through a form, and a question gets connected to its grounds. A curriculum is a projection of that relation onto a timeline, and it tends to freeze the form before the person has spoken. That is the failure this plugin refuses: no paths, no levels, no progress state.

## 2. `events` — the unit is a question answered, not a lesson delivered

An event records object, form, question, grounds, connection, result, what stayed open, his reaction, and his exact words.

Two rules keep it honest:

- **An answer is a new row that points at the question** (`answerTo`). The question row is never edited. What "was open" stays visible as history; no status table pretends the movement did not happen.
- **A diary line is not an event.** "Taught X today" is rejected: it contains neither what he asked nor what changed.

## 3. `portrait` — a judgment about the relation, not a profile of the person

The portrait answers one question: *when studying with this person, what should I do?* The test for every entry is whether it can change the form. If it cannot, it is a fact, not a portrait.

- Six kinds: `self` (his words, verbatim), `observation` (mine, with situation and evidence), `boundary`, `goal`, `state`, `language`.
- **No scores, no levels, no "degree of understanding".**
- **Corrections add a row that supersedes the old one.** The old one stays readable. Movement is preserved; the state table is gone.

## 4. `methods` — a case, never a rule

A method row binds content, form, conditions, reaction and effect. It is the memory of *what worked, for what, under which conditions*. Calling it a rule would make the agent classify the current situation under an old form instead of looking at it.

## 5. The injection is asymmetric for that reason

At the first turn the plugin injects two blocks:

- **The portrait, directly.** It is a concrete determination of this relation and can be given as background.
- **Three to five method cases, as cases.** With the instruction: these are past attempts, check whether the conditions still hold, keep it if they do, change it if they do not, record the result afterwards.

Injecting the cases as rules would make the agent apply them blindly. Not injecting them at all would leave it unaware of what has already been tried. Cases do both jobs: they tell it what was tried, and they force a judgment about the present.

## What this design gives up

- No automatic consolidation: nothing rewrites events; duplication is meant to be resolved by `supersedes` on portraits and methods. Consolidation is planned as an additive, bounded step (see `ROADMAP.md`), not as a rewrite pass.
- No client UI half yet: everything in the transcript is a normal message, and the mode adds no panels.
- One global library, not per-workspace: the learning relation is the unit, not the repository.
