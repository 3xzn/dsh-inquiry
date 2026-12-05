# Roadmap

## 0.5.0 — current (2026-12-05)

The blueprint, the client half, the delete path and the drift guard.

- `docs/INTENT.md` is the canonical statement of what the project is for; README and `DESIGN.md` were rewritten from the 2026-12-05 ledger answers.
- Client half folds the reflection and consolidation turns into one status row, collapsed by default. DOM-level, fails closed, verified against a fixture that copies the host markup.
- `inquiry_forget` with id reporting, plus an explicitly confirmed `DELETE-ALL` for the whole library.
- `test/standard-drift.mjs` guards the copied `standard.patch.yml` child list.
- Three suites plus one browser fixture.

## 0.6.0 — candidates

Not promised, in rough order of value:

1. **Trial data first.** The repository stays private until the folding and the memory features have been used a handful of times (`PD-0143`). What that trial should produce: at least ten real turns with at least two method cases that were written by reflection rather than by hand, and one portrait correction that actually changed a later form.
2. **A concrete wording for "no single criterion".** The reflection prompt states the principle (judge by object and intent), but there is no checkable form for it yet. Candidate: make the reflection turn answer three questions before writing — what was the object, what did he want from it, what would count as answered for *that* object — and store the answers on the event.
3. **Cross-domain links.** `domains` is a multi-value tag; nothing expresses how two fields connect. A `links`-style relation between events in different domains is the smallest step, but it needs a design that does not reintroduce a taxonomy.
4. **Export.** The library is local and deletable; a readable export (Markdown per event, one file per month) would make the memory inspectable without SQL. Not planned in 0.5.x because deletion was the more urgent obligation.

## Not planned

- A course/roadmap data model. That is a different product; the blueprint's first prohibition is against it.
- Scores, levels or progress bars.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
- A compatibility shim across preset ids.
