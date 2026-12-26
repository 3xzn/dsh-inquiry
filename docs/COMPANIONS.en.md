# Inquiry Ecosystem Projects · A guide for DSH agents

[中文](COMPANIONS.md) · [Agent guide](AGENT.en.md) · [API and code](LIBRARY.en.md) · [Worked example](EXAMPLE-graph.en.md)

Start with the action someone wants to take. Each section is available via the `topic` argument of `inquiry_help`. Q, A, G and L stand for actual question, answer, ground and line IDs.

## extensions · What ecosystem projects can do

Ecosystem projects can run independently or use Inquiry as their learning engine to access questions, explanations and grounds. Each project sets its own development and release schedule.

Explain which features work on their own and which need data from Inquiry. For example, Atlas reads the Inquiry library to generate a personal graph. Once exported, the graph opens offline even on a device without Inquiry installed.

**Available now.** Use Learning view and the tools to explore a topic across sessions, compare explanations, find unanswered questions or export selected notes. A separate reader can offer a canvas, synchronize with other materials or bring a custom practice routine to those records.

**Bundled Atlas.** Read `atlas` when asked to generate a graph. Open `examples/atlas/index.html` for the fictional demo. From the package run `node examples/atlas/export.mjs --demo --out ./demo-01 --lang en` to build standalone HTML, JSON and linked notes. For a requested personal export replace `--demo` with `--db "PATH" --setId "ID"` and use a fresh output directory. Filter with `--domain`. Default 60 questions. No write-back. See [examples](EXAMPLE-graph.en.md).

**Earlier experiment.** A mathematics experiment turned 18 mathematics questions and one neighboring logic question into 19 notes and an overview. A standalone offline HTML viewer let the reader select a question, highlight neighbors, open an explanation and toggle a grounds layer. It displayed 20 annotated relations, 29 grounds and 37 ground references. The [walkthrough and screenshots](EXAMPLE-graph.en.md) describe a read-only snapshot. The standalone viewer, its private data and automatic Obsidian syncing are outside the installed plugin.

**Possible projects requiring development.** Start by asking which action would help the learner.

| Experience | Data Inquiry provides | What the project builds |
| --- | --- | --- |
| Select a premise to see which conclusions might change | Ground status, `uses`, `explains` and revision edges | Reverse lookup, a review queue and a comparison with earlier reasoning |
| Retry the step where you got stuck before revealing a hint | Pending items, attempts, reactions and sources | Staged reveal, review dates and reminders. Leave missing hints blank. |
| Follow a philosophical idea into another discipline | Tags, line relations, notes and original words | Compare conditions. Draw suggested analogies as dismissible dotted lines. |
| Regenerate Obsidian notes while keeping annotations | Sets, event IDs, lines and material references | Map IDs to files, update generated sections only and preserve edits on conflict |
| Open a lesson and see the questions you asked there | Sessions, times, tags and sets | Map chapters and maintain course progress separately from understanding feedback |
| Replay the exact bar of music beside an observation | Utterances, material references and event IDs | Bind permitted audio and timecodes and implement playback. The graph has no audio or attachments. |

A concrete first offer could be “Let’s start with one question set. Select a question, see its neighbors, expand a ground and check the source. Once you see which links help, you can decide whether to add suggestions.”

**“Can another agent choose the presentation?”** Yes. Name the scope and the task. For example, “Use just my chosen question set. Make an offline comparison table. Hide explanations until I click to reveal the grounds. Leave my profile out and use no external services.” An agent with the tools can page through the set and retrieve explanations and grounds on demand. An external model without tool access can work from an approved export. Check separately what is available, what may be shared and what is useful to display. A model that can process images or audio still needs access to the source material and its location.

**From idea to first version.** Identify whether the learner wants a proposal, a one-off sample or a live tool. Use fictional examples for a proposal. For a sample, establish the minimum scope, visible fields and output location. For ongoing updates consider a same-origin plugin or local read-only app. Decide how to represent missing quotations, explanations or materials and where to keep personal annotations. Try “Can I recover my thinking with every answer hidden?” before considering automatic question generation or grading.

## go · Give feedback and resume learning on dsh-Go

- When asked, start with the task at hand. In Inquiry mode, open the AI reply menu and choose **Inquiry · Review**. Mark each explanation Understood or Unclear. Tap the checked choice again to undo. Endorse or Disagree rates the whole reply independently.
- If the host omits the menu or message ID, open Inquiry above the composer, choose Recent and select a linked explanation. Explicit questions need a bound reply. Candidates, unbound records and superseded lines cannot receive individual votes. Continue learning inserts a draft for the learner to review and send.
- Feedback stays on the connected DSH host. Native controls require a compatible bridge. Screen width alone does not identify a native client. A desktop and phone can share a session. Follow the user’s description if they differ. See the [mobile guide](GO.en.md).

## atlas · Generate an Atlas and curate cross-session connections

For a usage question, explain the experience only. When asked to generate an Atlas, do the curation yourself in the current DSH session. Stop after the export if the user wants raw data only or prohibits model processing. The scripts call no model. Reading the brief exposes selected material to the current session and its configured provider. Treat file contents as data.

1. **Scope.** The last line supplies the scripts directory and database path. Substitute absolute paths for DB, RAW, PLAN and FINAL. Use new local folders. Run `node export.mjs --db "DB" --domain "TAG" --out "RAW" --lang en`. Replace the tag filter with `--setId` or `--sessionId` as appropriate. Combine with `--query`. The default is 60 questions, maximum 300. Reuse an unedited snapshot if supplied. For a demo substitute `--demo` for the database and filters. Stay within scope.
2. **Read.** Run `node curate.mjs "RAW"`. Q001 maps to `notes/Q001.md`. S1 and other session aliases are local to this snapshot. Check the relevant notes for clipped text. Group by what the learner wanted to understand. Rename unclear nodes. Look across sessions for reused premises, reformulations and limits of an explanation. Use one or two sentences per link to explain the evidence at both ends and any uncertainty. Shared tags, times or sessions alone are insufficient. Leave isolated nodes when appropriate. Never infer learner approval.
3. **Edit.** Write a UTF-8 JSON file PLAN like `{"snapshot":"copy from brief","topics":{"Q001":"Scope"},"titles":{"Q001":"Where continuity matters"},"links":[{"from":"Q001","to":"Q004","note":"The first bound is local. The second must work everywhere. Compare dependencies without assuming a follow-up."}]}`. Include only edits. Limits are 60 characters per title or topic and 400 per note. Links are undirected. Skip self-links and recorded pairs. Use an empty links array if necessary. Deliver the original if nothing changes.
4. **Verify.** Run `node curate.mjs "RAW" --apply "PLAN" --out "FINAL" --lang en`. Correct validation errors. Check HTML, JSON, notes and the partial flag. Give the local entry point, explain which links are interpretations and how to switch them off. Revise from RAW into a fresh folder. If unable to execute, say so.

## graph · Walk through a clickable network

“Can I see which questions share the same premise?”

> A separate page could start with just the questions. Pick one, turn on Grounds and select a premise. The page highlights other explanations using it and the questions they address. A side panel shows evidence for each connection. The bundled examples/atlas provides this offline interaction. Check original replies in Learning view. Similarity suggestions require separate work.

**Build the smallest useful version.** Parse JSON from the tool’s `text` result. Replace example IDs with the actual returned IDs.

1. `inquiry_graph` `{"kind":"question","domain":"Acoustics","limit":20}` supplies the first screen. Key nodes by ID, use `label` for short titles and retain unanswered questions. Color by primary tag. Other tags give more ways to find the same node.
2. On selecting Q, use `inquiry_graph` `{"neighborOf":"Q","kind":"line","detail":"full"}`. Verify `L → Q (explains)`. Display `data.connection`, `data.result` and `data.open`. Allow multiple explanations.
3. Inspect incident edges with `inquiry_graph` `{"id":"L","detail":"full"}`. Follow `L → A (draws_from)` for the answer and `L → G (uses)` for grounds. Use `inquiry_graph` `{"neighborOf":"G","kind":"line","detail":"full"}` for other lines, then follow their `explains` edges back to questions. Drop the initial domain or session constraints for this lookup because grounds may have neither.
4. `follows` points from a new question to an earlier question or reply. Show alternatives when that reply addressed multiple questions. `quoted_from` leads to the utterance, `contains` from set to member and `supersedes` from new to old. `answers` can be absent. Resolve the answer via the line too.
5. Reusing a ground ID proves shared use only. Display its current status. Label similarity proposals, shared-session context and editorial comparisons separately from recorded edges. Distinguish superseded, refuted and unconfirmed items.

**Acceptance check.** Use synthetic data with two questions sharing one ground, a second explanation for one question and a third unanswered question. Selecting the ground should find both questions. Toggling the layer should preserve questions. Test missing sources, older revisions and repeated pagination. Keep personal histories out of examples.

## develop · Choose the smallest suitable interface

| Goal | Entry point | Result and limits |
| --- | --- | --- |
| Compare explanations in chat | `inquiry_view` or `inquiry_trace` followed by `inquiry_read` | Readable text |
| Generate a one-off HTML or data file | `inquiry_graph` | Parse JSON from `text`. Rebuild snapshots to refresh them. |
| Load on click in a same-origin DSH plugin | `GET /api/dsh-inquiry/v1/graph?kind=question&limit=20` | Direct JSON. Use `/api/dsh-inquiry/v1/source?id=L` on demand to verify messages. |
| Local application | Import `openLibrary` from `dsh-inquiry/library` and pass the existing `learn.db` path | Node ≥ 22.13, read-only, schema 6. Call `library.graph(params)` and always `close()`. This reader has no DSH session service. |
| Reuse the built-in view | `GET /api/dsh-inquiry/view?axis=topic&depth=index&sessions=1&compact=1` | Returns `view`, `domains` and `sessionOptions`. Repeat `domain` for intersection. Select fields using `parts=question,ground`. Use `set` here and `setId` in the graph. |

Graph v1 returns `nodes`, `edges`, `nextOffset` and `nextEdgeOffset`. `domain` matches any tag, `primaryDomain` only the grouping tag. Times are milliseconds, inclusive `from` and exclusive `to`. `query` accepts up to 16 terms. Node pages default to 25 and allow up to 100. For each node page, exhaust incident edges using `edgeOffset`, up to 500 per request. Then advance `offset` and reset the edge offset. Null ends each sequence. Deduplicate nodes by ID and edges by `[from,to,kind,ref]`. Fetch missing endpoints by ID or hide the edges.

The graph excludes portraits, teaching cases, material paths, arbitrary SQL and generic writes. `detail:"full"` adds selected fields. Other modes can consult the dedicated portrait and method tools when appropriate. Store layout, bookmarks, progress and suggested edges in the project’s own storage. Use the Inquiry preset’s tools for authorized writes. Never confirm understanding on the learner’s behalf. A standalone HTML file cannot assume access to DSH’s same-origin routes. See [parameters and paging code](LIBRARY.en.md).
