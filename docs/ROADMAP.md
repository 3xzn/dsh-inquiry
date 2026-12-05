# Roadmap

## 0.4.0 — current

Four tables, host/preset split, first-turn portrait + case injection, topic-shift cases, **end-of-turn reflection** and **idle consolidation**, 60 + 48 checks.

### End-of-turn reflection

When a real turn ends and the agent goes idle, the preset queues one task turn (`[dsh-inquiry-reflect]`) in the same session. The task turn reviews the turn that just ended — still in context, so nothing is re-uploaded — and writes what the teaching turn missed with `inquiry_record`, after checking `inquiry_trace` / `inquiry_open`.

- One task turn at a time; skipped for subagents, turns whose user message was trivial (`好`, `继续`, …), and within 60 s of the previous reflection.
- The task turn receives no first-turn injection.
- It never rewrites `events`; only `portrait` and `methods` may be added or superseded.
- Failure is fail-open: a reflection that cannot start leaves the conversation untouched.

### Idle consolidation (dream)

Three hours after the last activity in a session, the preset queues a consolidation turn (`[dsh-inquiry-dream]`): repeated forms become method cases, portraits contradicted by newer events are superseded, open questions stay open. Peak hours (9–12, 14–18 local) are skipped by re-arming, matching meow-memory's billing-aware behaviour.

### Limits

- Both task turns are ordinary plugin-sourced `notice` messages: the transcript shows a compact context row and one short reply line. There is no client half yet, so the turns are not folded away — see 0.5.0.
- The timers are per live session; a closed app does not dream.
- Consolidation only knows what the library holds, not what a session said.

## 0.5.0 — client half (optional)

A small client plugin that folds the task turns of `plugin:dsh-inquiry` into one collapsible card per turn, the way meow-memory does. meow-memory achieves it by marking the turn's DOM nodes and hiding them with CSS (`display:none` on an attribute selector) plus a status bar in `conversation.composer.dock`; that is a DOM-level trick, not a slot-level one, so it needs a real DOM check in the running app before it can be trusted.

## Not planned

- A course/roadmap data model. That is a different product; the whole point here is to remember the relation rather than to schedule the person.
- Scores, levels or progress bars.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
