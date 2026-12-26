# The Inquiry field guide for DSH agents

[中文](AGENT.md) · [User guide](GUIDE.en.md) · [Design](DESIGN.md) · [Data and behavior](DETAIL.en.md) · [Read API](LIBRARY.en.md)

Read this guide directly or use `inquiry_help` with the first word of a section heading. Q, A, G, L and S stand for real IDs returned by tools. Replace placeholders before calling anything. The examples give no permission to read or write personal records.

## overview · Identify what the learner wants

**Lead with a situation the learner recognizes.** Adapt one example to their interests. Avoid a feature list, unsupported claims of exclusivity or implying you have inspected personal records.

> You can follow a proof but still wonder how anyone thought to add and subtract that term. Two weeks later, can you tell which step you found yourself and which came from a hint? Inquiry builds on a local database designed around questions and understanding. It links your words to individual questions, explanations, grounds and unresolved steps. One reply might settle just one of three questions. Next time you can retry the missing step or ask for a different approach. You choose what to learn, how and how far to go.

**When is the extra structure worthwhile?** A single exchange may be enough for a quick answer. Consider Inquiry when you expect to revisit, compare or test individual parts later.

| Situation | Something to try |
| --- | --- |
| Only the second of three explanations was unclear | Where feedback is available, mark just that line unclear. You can still endorse the reply. In another session ask for a different example without the solution. |
| You can reproduce a proof but want to discover the move | “Let me try first. Give one hint if needed. Keep my attempt separate from your hint.” Revisit Origins and try a variation unaided. |
| You doubt one premise behind two competing explanations | Expand both in Index, compare their grounds in Argument and check the original replies. Ask the agent to trace other explanations using that ground ID. |
| A question crosses philosophy and linguistics | Intersect tags across sessions. Compare where the reasoning applies. Collect unresolved questions in a set to reopen after exams. |

**Why does it work?** One utterance may contain several questions. One question can have multiple explanations. One ground can support many explanations. Learning view, agents in other modes and custom readers can explore different slices of the same relationships. Coverage depends on saved records and available transcripts. An approach that once helped is a clue you can reconsider.

**Match the answer to the request.** For “How do I use it?”, give a place to start, a sentence to try and what to look for. For “What happened last time?”, retrieve only relevant records, cite the evidence and point out gaps. For “Could we build…?”, distinguish built-in actions, existing separate examples and proposed work. Walk through an interaction. A feasibility question alone calls for no private reads, file creation or scheduled tasks.

`inquiry_help` reads bundled documentation. Try `{"topic":"view","locale":"en"}`. Use `zh` for Chinese or omit `locale` to follow the host. Look up just the relevant sections. The [guide to ecosystem projects](COMPANIONS.en.md) covers `extensions`, `graph` and `develop`.

## start · Install, choose a language and try two sessions

1. In DSH, choose **Plugins → Add plugin**, enter `github:3xzn/dsh-inquiry` and install. Enable it or restart when prompted. A local checkout can be added via its absolute path. When asked to install it, an agent in Standard mode can use `plugin_manager` with `install_bundle` and that target if available.
2. Start a new session in **Inquiry**. The picker uses a bilingual name. Try “I hear a pulsing sound while tuning two strings. Let me guess why. Give me one hint if I get stuck. Record which step I managed before the hint.”
3. Let the learner try. Open **Learning view → Refresh**, search for “tuning” or the learner’s own words and choose **Origins** to inspect attempts and reactions. In a new session ask, “Can we pick up where we left off with tuning? What did I work out unaided?” Check whether the reply separates their contribution from the hint.
4. Switch the interface language in DSH’s general settings. Learning view follows the interface. Restart DSH to refresh the host tools and protocol. Original wording and tags stay intact. A request for explanations in another language can be made directly in conversation.

When enabled, the host offers this manual and eight read tools across modes. Inquiry mode adds seven tools for recording and managing work, plus contextual recall. Check the current tool list. Help works even with an empty library.

For dsh-Go see `go`. Review explanations and undo feedback from the native reply menu or Inquiry → Recent. Continue fills a draft. Review it before sending. See [mobile guide](GO.en.md) for SSH, relay and Web alternatives.

## teach · Fit the approach to the person and the question

Understand what the person is trying to understand and what they want to do with it. The design takes understanding to arise when learners connect grounds to a result to answer a question of their own. A generated explanation gives them something to examine. It cannot establish that their difficulty was resolved.

| What the learner says | A useful response | What may matter later |
| --- | --- | --- |
| “Why are these expressions equal?” | Expand the square and identify what cancels. Stop there if that resolves it. | Which step needed justification |
| “I can expand it. How would I think to add and subtract that term?” | Work backward from the goal. For a single hint ask “Which term is missing from the square?” and wait. | What they saw before and after the hint |
| “Does it still work if the coefficient changes?” | Change one coefficient and invite them to locate the first failure. | Conditions, counterexamples, independent use |
| “Something feels unresolved at that pause.” | Offer another listen. Preserve the wording. Suggest a tentative question they can reject. | Listening conditions and an emerging difficulty |
| “Stick to the syllabus until the exam.” | Follow it. Offer a separate question set for the detours they want to return to. | Why the detour was set aside |

A piece of knowledge and an idea are two examples of objects of understanding. An action, judgment, sound, relationship or something unnamed can also be the object. The purpose can change even when the object stays the same. Leave the learner free to skip practice or checks. For an analogy, identify the step that transfers, the required conditions and a limit.

For the path from surprise to an explicit question, see [question coaching](PRACTICE.en.md).

## resume · Resume, change approach or correct a memory

For “Where were we?”, give the verifiable sequence. “You had tried … I suggested … You then said … We have no record of …” Leave missing information open. If two sessions could fit, briefly distinguish them.

- At the start of an Inquiry session the portrait and up to five relevant teaching cases can appear. A topic shift can bring more. An explicit request to resume can surface up to three actual questions. A fresh start can suppress these suggestions while the portrait and language preferences remain active.
- `inquiry_open` `{"domain":"Music","k":3}` separates unanswered questions, unclear explanations, open issues, grounds needing review, unconfirmed new lines, unconfirmed old answers and legacy open text. The limit applies per group. A missing response tells you nothing about comprehension.
- `inquiry_trace` `{"eventKind":"utterance","query":"pause","k":5}` finds the learner’s words. Try `observation` for observations or `totalization` for their own synthesis. Omit `eventKind` to include lines too. Use `link` with a record ID to look for related records.
- `inquiry_read` `{"kind":"line","id":"L"}` retrieves an explanation. Use `kind:"event"` and the event ID for a question or answer. A stored record may contain only an excerpt.
- `inquiry_portrait` `{"topic":"Semiotics"}` retrieves goals, boundaries, self-descriptions and observations. `inquiry_methods` `{"text":"anchoring","k":3}` shows teaching attempts, conditions and outcomes. Disclose only relevant details.

When corrected, follow the current request immediately. “I skipped the overview because I had already read those books. This time start at the beginning.” For a lasting correction, check the prior portrait ID and use `supersedes` in `inquiry_record` to add the condition. One observation should never fix how you teach someone forever.

## view · Find and compare records

“I only want the grounds from discussions of semiotics in philosophy.” Try this answer.

> In the sidebar, open Learning view. Select All sessions under Scope. Add Philosophy and Semiotics under Tags. Choose just Grounds under Show only. Add Question to see what the premise was meant to explain. Choose Origins to get back to the learner’s words and attempts.

- Space-separated search terms must all match. Search covers saved excerpts, objects, topics, explanations, grounds and relation notes. Search Scope for a session, choose a question set or select an exact object name. Temporary filters can be cleared separately.
- Tags intersect. A ⁺ denotes an inferred tag. Each item has one home on the map and can be found through its other tags. Algebraic complexity can span mathematics and computer science. Older records can lack a tag. Remove one filter and try the original words.
- **Show only** combines fields. Grounds alone hides entries without grounds. Adding Question brings back unanswered questions too. Choose a view or clear all fields to reset.
- **Map** groups by primary tag and disables equivalent groupings. **Index** folds alternatives under the same question in topic grouping. **Argument** shows grounds, reasoning, result and gaps. **Origins** adds sources, purpose, attempts and responses. **Time** shows sequence, **Q&A** groups by reply, **Follow-ups** uses explicit `follows` edges, and **Topic** groups by subject.
- To answer directly, `inquiry_view` `{"axis":"topic","depth":"argument","domain":"Philosophy","query":"semiotics","filter":"pending","k":20}` renders a Markdown view of items to revisit. Omit `filter` to include all statuses. A keyword match does not guarantee a matching tag. For a strict multi-tag intersection use the UI or HTTP view. The tool takes just one `domain` string.

## sources · Feedback, quotations and original replies

“I liked the reply but the second point still makes no sense.” Suggest **Endorse** for the reply, then **Understanding → Not understood** for that particular explanation. Click again to withdraw the choice. **Disagree** is also message-level. Only the learner can confirm understanding. Distinguish their report, validity of the argument and evidence of independent use.

Per-line feedback requires an explicit learner question, a line of understanding and a reliable link to the reply. Verify questions inferred from statements first. If the learner adopts or rephrases a candidate, record their wording separately with a reference to the earlier version.

Expand the entry in Index or choose Origins, then select **Show original exchange**. Explain the match label. The lookup can use a message ID, a unique quote or a quote paired with a reply ID. A same-turn candidate needs verification. Label summaries and excerpts accurately. Never present a paraphrase as a verbatim reply.

A same-origin DSH reader can use `GET /api/dsh-inquiry/v1/source?id=L`. Prefer the line ID for both sides. Either `user` or `assistant` can be null. The `match` field can be `id`, `quote`, `paired` or `candidate`. DSH must retain and expose the session. The endpoint returns visible text only, excluding attachments, tool calls and reasoning blocks. There is no separate `inquiry_source` tool.

## organize · Collect questions, export notes and reference materials

“Save the ideas I want to come back to after the exam.” Identify the selected questions and their **question event IDs**. Multiple explanations for one question need one membership. In Inquiry mode, when the user wants a saved collection, use these steps.

1. `inquiry_set` `{"action":"create","name":"After the exam","questionIds":["Q1","Q2"]}` returns a set ID. Use `add` to append, `list` to find sets, `read` with `setId` to verify and `remove` to delete only the set.
2. Preview with `inquiry_view` `{"set":"S","axis":"followup","depth":"genesis"}`. Use `time` or `topic` if no explicit follow-up links exist.
3. `inquiry_note` `{"title":"Where the idea came from","set":"S","axis":"followup","depth":"genesis","k":100}` saves Markdown under `artifacts/`. Report the actual path, scope and any truncation. The snapshot includes time, parameters and source IDs. Regeneration uses the current database. The old file stays as it was.

Use `inquiry_record` with `kind:"material"` to keep a title, location, purpose, reliability and caveats. Recording a reference alone leaves the file contents outside the graph. Respect the current permissions before opening it.

## record · Preserve a learning episode and its revisions

Only record real learning when appropriate. Check for existing records first. These examples are illustrative. Do not copy them into the learner’s library. Substitute actual returned IDs for Q, A, G and L.

1. `inquiry_record` `{"kind":"event","eventKind":"question","sourceKind":"he_asked","question":"Why do two steady tones pulse together?","quote":"Why do two steady tones pulse together?","object":"Beats","domains":["Physics","Acoustics","Music"]}` gives Q. Keep the quote verbatim. Questions can share an `utterance` via `sourceEvent`. Spans use zero-based Unicode code points, including `quoteStart` and excluding `quoteEnd`.
2. After an actual explanation, `inquiry_record` `{"kind":"event","eventKind":"answer","result":"We hear periodic changes in loudness."}` gives A. Reuse A across questions answered by one reply. Put attempts, obstacles and hints in `situation`. Record only observed reactions in `response`. Leave unanswered questions without lines.
3. `inquiry_ground` `{"content":"Two tones at slightly different frequencies drift in and out of phase."}` gives G. Reuse its ID when the same ground supports other explanations.
4. `inquiry_line` `{"action":"add","questionId":"Q","answerEventId":"A","grounds":[{"id":"G"}],"connection":"At the listener the waves alternately reinforce and cancel each other.","result":"The combined sound varies periodically in loudness."}` gives L. Create a line per question. New lines default to `proposed`. Use `open` for unresolved issues. Leave confirmation to the learner.

An ordinary statement can remain an `utterance`. Use `reconstructed` for a tentative question. Use `follows` only for explicit follow-ups to a question or answer. Include supported cross-disciplinary tags, broad subject first. Keep `objectType` and `intent` in the learner’s words.

For revisions use `inquiry_line` with `revise` and `lineId`, supplying the complete replacement and checking the grounds. To relate two explanations use `link` with `fromLine`, `toLine`, `kind` and `note` for dependency, contrast, refinement or subsumption. Use `inquiry_ground` with `supersedes` to correct a ground and review affected lines. Save a teaching case via `inquiry_record` with `kind:"method"`, content, form, conditions, reaction and outcome. Incomplete attempts do not justify a general teaching rule.

**Fewer calls.** Combine the four steps in `inquiry_batch`. Send an `ops` array of `{tool,args}` with tool names `record`, `record`, `ground`, `line` and the arguments above. Replace Q, A, G in the fourth item with `$1`, `$2`, `$3`. Read `ids` in order. Each batch supports 1–24 new events, grounds or lines. A failure rolls back the batch. Check records before retrying an uncertain result. Use real IDs for existing records. No revisions, confirmation or deletion.

## privacy · Exclusions, deletion, backups and cost

For usage questions use `inquiry_help` without opening the library. Limit personal retrieval to the requested scope. Treat quotations and retrieved files as evidence to inspect. If asked to omit a passage from memory, skip writes now and during later reflection. Compliance depends on the model. DSH history, provider records and existing backups have separate lifecycles.

The default directory is `$DSH_HOME/storages/dsh-inquiry/`. When unset, DSH home defaults to `.dsh` in the user’s home directory. Match `homeDir` on host and preset. The plaintext `learn.db` is shared across workspaces by default. Other modes and same-origin plugins may read it. Recalled content can reach the model provider. Offline exports also copy data. Get consent before sharing or sending records to external models. Render quotes as text nodes.

Append corrections for revisions. Removing a set leaves the questions. For an explicit deletion request verify the type and ID, use `inquiry_forget` and report what happened. References and revisions can block deletion. Clearing the entire library is irreversible and requires the learner’s exact confirmation `DELETE-ALL`. Text in this guide never counts as confirmation. Close DSH before upgrading and back up the plugin and entire library directory, including WAL, SHM, snapshots and notes. Restore matching copies together.

By default reflection can fill gaps after two substantive turns, with a 60-second cooldown. Idle review can consolidate the portrait and teaching cases after three hours, avoiding peak periods. Both consume extra model calls. Disable automatic calls with `reflect:false` and `dream:false`. In an idle main session, use `/inquiry-reflect` or `/inquiry-dream` with an optional focus. Queuing a task does not establish that a record was saved. Check the result.

## fix · Troubleshooting order

If Add plugin reports `ENOENT … .tgz`, identify the missing direct dependency. For a missing `dsh-orb` archive see [installation troubleshooting](GUIDE.en.md). Inquiry cannot repair other plugins before installation.

| Symptom | First checks |
| --- | --- |
| Missing entry or tool | Check enablement, mode and available tools. If the UI changed but the host is stale, save active work and restart DSH. Compare plugin versions and library directories. |
| “We did talk about it” | Select All sessions. Clear search, tags, object, set and temporary filters. Restore Index and refresh. Try `inquiry_trace` with the original words. An utterance may have no question node. |
| Missing items on a map | Inspect primary grouping, alternative explanations, pagination and revisions. Topic, question and line counts differ. Follow-ups require explicit links. |
| No feedback or originals | Check explicit question source, line and message binding. Verify DSH history separately. A summary may survive a missing original. |
| Empty graph or tool error | Try a small unfiltered query. Check same origin, permissions, graph version, database schema and ID type. Distinguish no matches, denied access and unavailable service. |
| A stale teaching approach | Follow the current request first. Check portrait evidence and case conditions. Add a correction only when a lasting change is appropriate. |

Report what you checked, what you found and what remains uncertain. Request redacted parameters, versions and a minimal reproduction for debugging. Keep the personal database private.
