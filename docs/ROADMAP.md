# Roadmap

Shipped releases 0.5.5–0.7.3 are recorded in [CHANGELOG.md](../CHANGELOG.md). This file is what comes next.

## 0.7.4 — next

- **`PA-0066` re-review.** Re-read the question-domain review against what the model has now been run over: the question layer of 0.7.3 (`source_kind`, `follows`, sets, notes) is the material.
- **The viewer redesign** in `docs/DRAFT-viewer-redesign.md` is still a draft. It changes the read surface (spec-driven reading, current object as the default scope) without changing the data shape; the follow-up edge it asked for now exists.
- **One true two-session trial.** Run a lesson and a follow-up lesson with the action bar, the viewer and a note, and record what each side wrote.

## Still open

- **Trial data first.** The repository stays private until the folding and the memory features have been used a handful of times; the 0.6.0 migration is a step, not a public release.
- **One shared run with a course or exam plugin.** The docs say the two can sit together; no one has yet run a session with both open. Do one real run and record what each side wrote.
- **Cross-domain links.** `domains` is a multi-value tag; nothing expresses how two fields connect. A `links`-style relation is the smallest step, but it needs a design that does not reintroduce a taxonomy.

## Not planned

- A course/roadmap data model **inside this library**. A course plugin can hold that state; duplicating it here would make two sources of truth.
- Scores, levels or progress bars **in this library's schema**. They can come from another plugin or be recorded as an event result; they are not the unit here.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
- A compatibility shim across preset ids.
- A viewer or Markdown export **owned by the core**. The 0.7.0 viewer is a replaceable surface; the core does not require or own a presentation.
