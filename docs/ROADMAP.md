# Roadmap

## 0.3.1 — current

问学 (Inquiry) — named for the learner's question. Four tables, host/preset split, first-turn portrait + case injection, topic-shift cases, 60 + 37 checks.

## 0.4.0 — reflection and consolidation without a second model call

Both features are designed around one constraint: **this plugin has no client UI half**. A plugin turn fired at the end of every turn would surface as an ordinary assistant message in the transcript, and a background consolidation would need a live session anyway. So the plan puts the work where the transcript already is — the next turn — and makes it cheap.

### 0.4.0a `inquiry_gaps` — deterministic, read-only

One SQL view, no model call. It lists only things the library can prove are missing:

- the previous turn in this session produced no event (by comparing `sessions.last_message_key` and the newest event time);
- questions with no answer event, oldest first, with their age;
- forms that appear in three or more events but have no method case;
- portraits whose newest evidence is older than the events that might contradict them.

This is the input for both features below. Being deterministic, it can also be run by a scheduled task.

### 0.4.0b End-of-turn catch-up (轮末补记)

At the next `agent/pre-step` in the same session, if `inquiry_gaps` says the previous turn left no event, inject one short block before the user message: the previous turn's question/result text plus "record it before you continue". The agent records it inside the turn it was going to take anyway.

- Cost: zero extra model calls; the last turn's text is already in context.
- Limit: if he closes the session immediately, the last turn stays unrecorded until the next visit — which 0.4.0c covers.
- Guard: one catch-up per turn, skipped in subagents, skipped when the previous turn was not a learning turn (no user message, or only tool steps).

### 0.4.0c Idle consolidation (闲置整理)

When a session starts after ≥ 3 hours of inactivity, and `inquiry_gaps` has items, the first-turn injection gets a short fourth block: the gaps, plus one instruction — "consolidate these before starting". The agent promotes repeated forms into method cases (citing event ids), supersedes portraits the new events contradict, and leaves open questions visible rather than resolving them by prose.

- Cost: zero extra calls.
- Hard rule: **consolidation never rewrites `events`.** Only `portrait` and `methods` may be superseded. History is not a draft.
- Off by default in 0.4.0; enabled per library via `consolidate: true` until we see what it promotes on real data.

## 0.5.0 — client half (optional)

A small client plugin to fold injected blocks (portrait, cases, catch-up, consolidation) into a single collapsible card per turn, instead of a run of user-role context messages. Only worth doing after 0.4.0 has real usage; until then the transcript is readable, just verbose.

## Not planned

- A course/roadmap data model. That is a different product; the whole point here is to remember the relation rather than to schedule the person.
- Scores, levels or progress bars.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
