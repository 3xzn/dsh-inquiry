# Inquiry · What carries over to the next lesson?

[Getting started](GUIDE.en.md) · [Design](DESIGN.md) · [Library API](LIBRARY.en.md) · [中文](DETAIL.md)

“I can check this identity. How would I ever have thought of adding that term?” The next useful step depends on which question is still yours. A record saying “studied factoring” loses that distinction. Inquiry keeps the question, the grounds for an answer, the step that connects them to the result and what remained open. You can then ask for a hint, a complete derivation, a counterexample or a different route altogether.

## What the agent can learn about teaching you

A portrait collects a learner’s own words, contextual observations, boundaries, goals, circumstances and language preferences. If a judgment has stopped fitting, ask the agent to record a correction. A new entry can supersede an older one without overwriting it.

A teaching case pairs the content with the approach tried, conditions, response and outcome. “A hint worked” has little value on its own. “Once I had decided to factor, asking which term was missing let me finish unaided” tells a future tutor when that hint might be useful. Cases without conditions or outcomes remain available for manual inspection.

At the start of an Inquiry session, the preset supplies a portrait and up to five relevant cases. An unknown topic gets only global portrait entries and language preferences. A recognized topic change can add topic-specific entries and cases, even when resuming a question. Portrait categories share a 2,400-character default budget. Only whole entries are included. Omitted entries remain in the library. An explicit request to resume can surface up to three questions you asked. Candidates may contain attempts, hints, reactions and gaps. Verify which question you meant. A fresh start can suppress these suggestions while leaving communication preferences active.

The protocol gives you control over a course, exam plan or detour. Another plugin can manage chapters and grades. Inquiry can preserve the circumstances in which an explanation helped. Integrations with individual plugins need testing.

## What gets recorded

| Record | What it preserves |
| --- | --- |
| Utterance | Original wording, including a difficulty that has yet to become a question |
| Question | One question, its object, purpose, source and optional span in an utterance |
| Answer | The reply as source material, including attempts, hints and observed response when available |
| Line of understanding | A proposed explanation for one question, with grounds, reasoning, result and remaining issues |
| Ground | A single reusable premise or piece of evidence, its source and revision status |
| Observation, synthesis or source | A particular observation, the learner’s own account of how things fit, or a source event |
| Material | A reference to a book, file or URL, with intended use, reliability and caveats |

One utterance can contain two questions. One reply can address both. In that case the two explanations share the reply and can share a ground, yet each gets its own feedback. The object can be a definition, an idea, a sound, a gesture or something unnamed. Object type and purpose remain free text.

An explicit question carries `he_asked`. An inference from a statement carries `reconstructed`. Older unlabelled data may show `unknown`. Ask the agent to save a rephrased question with `supersedes` when adopting a candidate. Follow-up chains rely on explicit `follows` links to earlier questions or answers. Shared vocabulary alone cannot establish a chain.

Two explanations may depend on, contrast with, refine or subsume each other. A revision keeps the older text accessible by ID. A refuted or replaced ground calls for review of the explanations that used it. Reporting understanding and establishing validity are separate matters.

## Feedback and originals

Use **Endorse** or **Disagree** for the entire message. Under **Understanding**, select **I understand** or **Not understood** for each eligible explanation. Click again to withdraw. The agent cannot set your feedback. A report of confusion can change what it tries next.

DSH can bind answers to the final assistant message of a teaching turn. Reflection uses a reply index and can leave a link blank when ambiguous. Only explanations tied to your own explicit question and the relevant reply qualify for per-line feedback. Learning view can still show unbound explanations.

Select **Origins → Show original exchange**. Check whether the match came from an ID, a unique quotation, a paired quotation and reply, or a tentative same-turn candidate. Saved excerpts and summaries can remain when DSH history is unavailable. Search covers the saved library rather than every message in DSH.

## Tools and automation

Use `inquiry_help` in any mode to consult the [agent manual](AGENT.en.md) or [guide to ecosystem projects](COMPANIONS.en.md) without accessing personal records. Omit parameters for the index or pass `{"topic":"extensions"}` for examples.

Eight other read tools work across modes without injecting a portrait into other modes. Use `inquiry_portrait` and `inquiry_methods` for teaching context, `inquiry_open` for loose ends, `inquiry_review` for question clusters, unresolved steps and shared grounds, `inquiry_trace` for a trail of events, `inquiry_read` for a specific record, `inquiry_view` for a readable selection and `inquiry_graph` for nodes and edges.

In Inquiry mode, `inquiry_batch` saves up to 24 new events, grounds and lines together using the individual writers. A failed item rolls back the batch. See the [agent manual](AGENT.en.md) for ID references.

Automatic reflection checks receipts and a local index of up to eight new session events. A completion summary retires checked replies from the next automatic index. Manual reflection retains the last eight replies. Look up incomplete or ambiguous history as needed. Schedule, session context and model stay the same. No local inference service is contacted.

In Inquiry mode, `inquiry_record` saves events, portrait entries, cases and materials. `inquiry_ground` and `inquiry_line` preserve explanations and revisions. `inquiry_set` groups questions by reference. `inquiry_note` exports a Markdown snapshot with selection parameters, generation time and source IDs. Rebuilding it reflects the current library. `inquiry_forget` handles requested deletions subject to references and revision checks. Clearing the whole library requires the exact confirmation `DELETE-ALL`.

When enabled, reflection looks for gaps since the previous reflection. Idle review consolidates the portrait and recurring teaching cases. Both consume model calls. Inspect folded maintenance turns or run `/inquiry-reflect` and `/inquiry-dream` yourself. See [settings and recovery](GUIDE.en.md).

A language agreement constrains the assistant’s output. Narrow checks recognize some requests about English headings, identifiers and repeated English sentences. A separate reminder asks the agent to verify changing external claims. A search call alone cannot verify a claim.

## Privacy and limits

Ask the agent to leave a passage out of the library and later reflection. Compliance depends on the model. The shared SQLite library, exported notes, DSH history, backups and provider records have separate lifecycles. Review [privacy guidance](../SECURITY.md) before sharing any of them.
