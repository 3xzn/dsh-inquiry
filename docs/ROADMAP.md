# Roadmap

## 0.5.9 — current (2026-12-05)

The client half now actually reaches the browser. The host serves a client bundle only for a Loader row whose name is exactly the package name; subpath rows (`dsh-inquiry/host`, `dsh-inquiry/preset`) are skipped, so `dsh.client` was never read and `client.js` was never served — the fold had not run in any release since 0.5.0. The bundle patch mounts `dsh-inquiry` (resolved to the host half) and `./preset` stays a separate export. New `test/client-entry.mjs` pins the wiring; no host behaviour changes.

`docs/DEMO.md` adds the desensitized two-session demo: the portraits written in one session, the injection at the next session's first turn, and the answer openings that follow it.

## 0.5.8 — previous (2026-12-05)

A public-docs release. The blueprint is now self-contained: it states its argument and quotes without requiring session ids, ledger numbers or machine paths to read. Shipped docs no longer contain those internal coordinates; the provenance note says the internal decision log lives outside this repository. The READMEs say the library stores exact words, deletion is irreversible, and the conversation still goes to the configured model provider; CONTRIBUTING.md and SECURITY.md are added. No runtime changes.

## 0.5.7 — previous (2026-12-05)

The real-machine trial exposed that the 0.5.6 fold never ran: the host renders `div[data-chat-flow]`, not the `data-slot` container the client looked for, and a task turn's assistant reply can sit inside a nested `turn-process` flow. 0.5.7 fixes the selector and scans descendants, uses the real markup in the fixture, adds `问学反思：` / `问学整理：` prefixes so a meow-memory no-op is not folded (older `已补记` / `整理：` still fold), and makes `language` portraits global while other portrait kinds stay topic-scoped. The READMEs state the Chinese-first scope and the icon's provenance.

## 0.5.6 — previous (2026-12-05)

Fixed after the 0.5.5 evaluation: the fold matched `turn-trigger` + the assistant's fixed reply, not `context` + `data-context-summary`; consolidation gained a `dreamDirty` guard; a real user turn cancels the pending idle timer; peak-hour delay goes to the end of the window; short real questions are no longer trivial; `answerTo`/`supersedes` are validated; `inquiry_open` includes the `open` text; portraits are topic-scoped; the Node floor is 22.13; the drift check takes `DSH_INSTALL_DIR` instead of a hard-coded path.

## 0.5.5 — previous (2026-12-05)

The project name is 问学. The Agent preset's display name is 求索模式; the project, package, preset id, tools and storage keep 问学 / `dsh-inquiry` / `inquiry` / `inquiry_*`. 0.5.5 restored the project name after 0.5.4 applied the rename to the docs as well.

The 0.5.4 openness pass stands: courses, levels, progress tracking and exams are forms the learner can choose, and the mode is meant to sit beside plugins that provide them. The 0.5.0 substance is still the base: the blueprint, the client half, the delete path and the drift guard.

## 0.6.0 — candidates

Not promised, in rough order of value:

1. **Trial data first.** The repository stays private until the folding and the memory features have been used a handful of times. The 2026-12-05 run produced 14 events, 5 method cases, 7 reflections and a second-session continuation; the fold item still needs a restart retest. G2 still needs one portrait correction that actually changed a later form.
2. **One shared run with a course or exam plugin.** The docs now say the two can sit together; no one has yet run a session with both open. Before 0.6, do one real run and record what each side wrote.
3. **A concrete wording for "no single criterion".** The reflection prompt states the principle (judge by object and intent), but there is no checkable form for it yet. Candidate: make the reflection turn answer three questions before writing — what was the object, what did he want from it, what would count as answered for *that* object — and store the answers on the event.
4. **Object types beyond knowledge/idea (decided: C).** `object_type` becomes free text plus an `intent` field; do not add a four-value taxonomy. Decided 2026-12-05; this is the first schema change for 0.6.
5. **Reflection cost (decided: B, N=2 or 3) plus a manual command.** Reflect every N turns instead of every turn, and add a user-invoked command (like meow-memory's `/dream`) so a reflection or consolidation can be requested without waiting. Decided 2026-12-05; implement after the trial's token data.
6. **Cross-domain links.** `domains` is a multi-value tag; nothing expresses how two fields connect. A `links`-style relation between events in different domains is the smallest step, but it needs a design that does not reintroduce a taxonomy.

## Not planned

- A course/roadmap data model **inside this library**. A course plugin can hold that state; duplicating it here would make two sources of truth.
- Scores, levels or progress bars **in this library's schema**. They can come from another plugin or be recorded as an event result; they are not the unit here.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
- A compatibility shim across preset ids.
- A viewer or Markdown export. Declined on 2026-12-05: the library stays inspectable through the read-only tools and SQL, and the project does not take on a second presentation surface now. Reopen only with a new decision.
