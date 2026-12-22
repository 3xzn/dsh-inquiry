<p align="center">
  <a href="README.zh-CN.md"><strong>简体中文</strong></a>　 · 　<a href="README.md">English</a>
</p>

![问学 · Inquiry for DeepSeek Harness](docs/inquiry.svg)

# Inquiry · How should we learn with AI?

**An experiment in open-ended, personal learning across disciplines, with the learner free to choose the direction, the method and the point of arrival.**

Inquiry adds a learning mode, a shared local library and a learning view to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). **Inquiry builds its recording, search and visualization tools around a local database designed for questions, answers and the process of understanding.** It explores what it would take for an AI to **learn how to study a particular subject with you**. You might change fields, rephrase the question or put it aside for months. When you come back, you should be able to recover the part that was worth pursuing.

[![Version 1.4.0](https://img.shields.io/badge/version-1.4.0-126555)](CHANGELOG.md)
[![Tests](https://img.shields.io/badge/tests-879-126555)](.github/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-354b49)](LICENSE)

[Why Inquiry](#why-inquiry) · [Who it helps](#who-it-helps) · [What counts as understanding](#what-counts-as-understanding) · [How it works](#how-it-works) · [Install](#install) · [Tool reference](#tool-reference)

## Why Inquiry

A textbook has a last chapter before you open the first. Its author has to decide what goes there. How could that author know which footnote in chapter three will occupy you for the next three months?

Teaching many people within a fixed number of pages or classroom hours, often for a common exam, calls for compromises about sequence, pace and subject matter. An AI can follow one person's question, change examples halfway through an explanation, revisit a premise or cross several disciplines in a single conversation. **Which of the old compromises still serve the learner when those conditions change?**

> Knowledge and ideas form a complex, varied, open network. As people learn, they naturally develop interests along the way. What teaching in the age of AI should seek is the freedom for each person to immerse themselves in their own intellectual journey, to bring what they learn together for themselves and arrive at something distinctly their own.
>
> — Translated excerpt from the author's [statement of intent](docs/INTENT.md)

**The freedom to direct your own learning comes first.** You can ask an AI to choose a book and teach it chapter by chapter. You can also leave the book open at that footnote. Courses, levels, progress tracking, practice and exams all have a place when you choose them. A proposed route should come with reasons, and you should be free to change it.

That freedom creates a practical problem. A book has a table of contents. A course keeps track of where you are. **What holds your work together when you discover its order as you go?** You need a way to recover how a question arose, what made an explanation convincing, where it later broke down and how something you learned elsewhere might help. You also need room to put the pieces together in your own terms. This is the reason for Inquiry's teaching protocol, memory and reading tools.

That is also why Inquiry preserves **relationships between questions**. Read the same work in chronological order and you can see how your question changed. Follow a shared premise and you may find several explanations that depend on it. Put questions from philosophy, mathematics and programming into a set of your own and you may discover that you have been pursuing the same difficulty for months. What those connections mean is yours to say.

## Who it helps

| When you are… | What Inquiry helps you do |
| --- | --- |
| Studying independently with your own books and notes | Follow a digression and find your way back to the question that led you away from the text |
| Reading primary sources, doing research or developing an argument of your own | Preserve your terminology, your starting assumptions and your corrections to the AI. Compare competing explanations and counterexamples |
| Trying to acquire a skill | Separate what you managed unaided, what changed after a hint and what you can do in a different setting |
| Preparing for an exam while pursuing questions beyond the syllabus | Collect recurring difficulties in a question set you can revisit after the exam |
| Building a learning tool | Read a selection of questions, grounds and connections for your own diagram, review interface or agent |

### What should the AI know the next time you meet?

In [two early sessions on semiotics](docs/DEMO.en.md), a learner first asked to study semiotic analysis. They had already read the major texts relevant to their project. They wanted a procedure they could bring into their own investigation of how meaning comes into being. It took work to establish why the conversation could begin with their notes and skip a survey of the field.

In a new session they asked, “How does anchoring actually happen?” The earlier goal and boundary were already available on the first turn. The reply began by examining which effects existing accounts described and which part of the process still needed an explanation.

The useful memory here was **what this learner wanted semiotics for, and what they meant by asking how something comes into being**. That changed where the second conversation could begin. The redacted account shows the context supplied and the openings of the two replies. Whether it improved long-term learning is a separate question.

## What counts as understanding

Even when learners choose their own direction, they face a difficult question. When the AI has produced a fluent answer, how do we know which of our difficulties it resolved?

> Understanding arises when we answer a question of our own by connecting grounds to a result.
>
> — From the author's notes on mathematical training, quoted in [section 3 of the design statement](docs/INTENT.md)

It often starts with a feeling that something is off. You may already be searching for an explanation before you can say what the question is. Inquiry can preserve your words at that point. Once the question takes shape, you can examine the grounds for an answer, the step that connects them to a conclusion and exactly which question that step resolves.

### “I followed the proof. How would I ever have thought of it?”

Consider a familiar move in factoring $a^4+4b^4$. A textbook adds a term and subtracts it again.

$$
a^4+4b^4=(a^2+2b^2)^2-(2ab)^2
$$

Why does the equality hold? Expand the square. Subtracting $4a^2b^2$ cancels the extra term. The expression on the right is a difference of squares, ready to factor. **Reading that argument can genuinely resolve the question you had.**

Now ask how you might have thought to add that term in the first place. The goal is a product. The expression already contains two squares. Completing the larger square introduces a cross term that happens to be a square itself. Replace the coefficient 4 with 1. Completing $(a^2+b^2)^2$ now leaves $2a^2b^2$ to subtract. If we stay with rational coefficients, where does the original method run into trouble?

Calling this a need for “deeper understanding” can obscure a change in **what you are trying to understand**. The first question concerned the validity of a step in the proof. The second concerns the origin of an idea. You may have fully answered the first by the time the second even occurs to you.

| Object of inquiry | Questions it raises | A useful activity |
| --- | --- | --- |
| A fact, definition or proof | What does the notation mean? What justifies this step? How does the proof work? | Read, expand and check. An explanation may settle the matter |
| An **idea**, here the move that creates a difference of squares | How does the idea arise? What makes it applicable or necessary here? How far does it generalize? | Try to generate it, recall it when needed, vary the conditions and investigate the point of failure |

These are two examples. The object could also be someone's decision, a sound, a relationship or something you cannot yet name. Even with the same object, you may want an explanation today and independent use tomorrow. The evidence that matters depends on the object and your intention.

This gives practice a particular purpose. Changing a condition yourself can reveal a question you never thought to ask while reading the proof. Discovering what made an idea possible and where it fails is itself a gain from practice.

This has consequences for teaching. Recognizing a structure, thinking of a suitable move and carrying it out are different difficulties. Each calls for different help. Someone asking only to check an equality deserves a direct calculation. A hint that helped once is worth trying again when the relevant conditions still hold.

## How it works

### Decide how to study in the conversation

“I can expand it. Let me try to construct the factorization. If I get stuck, give me one hint.” On another day you might say, “I have five minutes. Show me the whole proof.” The teaching protocol asks the AI to consider your immediate purpose before choosing an explanation, a hint, an exercise, a variation, a counterexample or a return to your material.

Two kinds of memory help the AI choose.

- **A learner portrait** records goals, terminology, boundaries, current circumstances and observations supported by evidence. “Keep my use of the word *genesis* when we discuss this essay” can change the very next reply. You can ask why a judgment was recorded and correct it.
- **Teaching cases** preserve what you were working on, the approach tried, the conditions, your response and the outcome. “Once the learner had decided to factor, asking which term was missing was enough” is useful precisely because it says when the hint worked.

The first turn supplies the portrait and up to five relevant cases. A topic change can bring in more. Asking to resume can surface up to three related questions you actually asked, including recorded attempts, hints, responses and unresolved points. Asking to start fresh can suppress those candidates while the portrait and language preferences still apply. Recall depends on saved records and wording, so you can redirect it with a quotation or a revised question.

**You can also agree on how to communicate.** For example, ask the AI to keep technical terms in English while explaining them in Chinese. Saved language preferences inform later responses. Lightweight checks can flag some missed preferences or prompt the AI to verify a claim. Their scope is limited and they cannot establish whether a claim is true.

### Review one question at a time

Inquiry calls a proposed explanation for one question an **understanding line**. It records the grounds, the reasoning connecting them to a result and anything still open. One reply may settle the algebra while leaving you wondering how to discover the move. You can return months later and ask, “What premise convinced me at the time? Which other explanations relied on it?”

- **Give or withdraw feedback.** **Endorse** and **Disagree** apply to the reply. **Understanding** lets you respond separately to explanations linked to your own explicit questions and the reply. Click again to withdraw. Feedback about a specific point of confusion can inform the next turn. Only the learner can confirm understanding. Questions inferred from statements are labelled. Rephrase them in your own words and keep the earlier wording accessible by ID.
- **Compare and revise.** Several explanations can address one question. They can share grounds, depend on one another, contrast, refine or subsume earlier work. When a premise is refuted or superseded, you can revisit the affected reasoning with its earlier version and feedback intact.
- **Follow a thought across subjects.** Continue from an earlier question or answer. Recover an original remark, an observation or a synthesis of your own. When a technique travels across fields, record which step carries over and which condition fails.

### Bring work from different sessions together

Open **Learning view** in the DSH sidebar. The actual client below uses synthetic records. The pulsing sound you hear while tuning an instrument leads to a question about wave interference. Filtering by Acoustics and selecting questions, grounds and results brings the two subjects into one view.

![The learning view connects physics and music through an acoustics tag and shows selected parts of each explanation](docs/learning-view.en.png)

| Goal | In Learning view |
| --- | --- |
| Find a particular step | Search saved excerpts, objects, explanations and grounds. All space-separated terms must match. Search **Scope** and **Tags** too. Records must have all selected tags. Combine a session, question set, tag and object |
| Change the order | Group by Time, Q&A, Follow-ups or Topic. Follow-ups use explicit links. The topic index folds alternative explanations together |
| Choose a reading mode | **Map** groups by primary tag. **Index** locates entries. **Argument** shows the reasoning. **Origins** adds original wording, intentions, attempts, hints and responses |
| Approach a record from several fields | A primary tag gives it one place on the map. Every related tag remains searchable. ⁺ marks inferred tags |
| Select just the parts you need | Under **Show only**, combine Question, Grounds, Reasoning and Result. Try filtering by philosophy and examining only the grounds |
| Check the exchange | **Show original exchange** looks up both sides using message IDs or quotations. Tentative matches, excerpts and summaries are labelled. Full text depends on retained DSH history |
| Resume unfinished work | **To revisit** collects unanswered questions, explanations marked unclear, unresolved points and grounds that need review |

### Make your own collection or build another tool

Ask the agent to collect the questions where you wondered “How would I think of that?” and export a Markdown note in follow-up order with the supporting reasons. A question set stores references. Removing the set leaves the original records intact. Notes include source IDs, generation time and parameters for rebuilding them. For books, papers and personal notes you can record location, purpose, reliability and caveats.

The same collection can support a review plugin that lists unanswered questions, a diagram that shows which explanations share a premise, or an agent tracing a claim to its source. **Agent tools, same-origin HTTP and a read-only Node.js module** expose paginated nodes and edges by ID, neighborhood, tag, session or time range. An external viewer can build an interactive network from this data. [Graph API and examples](docs/LIBRARY.en.md)

The 2026-12-22 mathematics exploration is one example. Eighteen mathematics questions and one logic question linked by a line became 20 Markdown notes. Opened in Obsidian, they join the existing notes in the graph view:

![Notes in Obsidian's graph view](docs/example-math-obsidian.png)

The same records became a separate interactive graph: 19 question nodes in seven coloured groups, with 20 relations labelled as Inquiry line links, context continuations in the record, same-session or same-round links, or editorial notes:

![The mathematics exploration graph](docs/example-math-graph.png)

Selecting a node opens its details on the right: original question, recorded answer, reasoning, what remains open and linked notes. On the left, the node and its neighbours stay bright; the rest fade out:

![Selected node](docs/example-math-graph-detail.png)

The grounds layer starts collapsed. Turned on, it adds 29 grounds and 37 references:

![Graph with grounds on](docs/example-math-graph-grounds.png)

[Build your own offline graph and notes](examples/atlas/README.md) · [Math example](docs/EXAMPLE-graph.en.md)

Course and exam plugins can keep their own chapters, levels, progress and grades. Inquiry records the learning that occurs along the way. Compatibility with a particular plugin combination needs testing.

## Install

Requires [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) ≥ 0.2.3-alpha.4 and host Node.js ≥ 22.13 (`node:sqlite`). **English and Chinese.** The view follows DSH. Restart after switching languages to refresh the protocol and tools.

Install directly in DSH.

- **Plugins** → **Add plugin** → enter `github:3xzn/dsh-inquiry` → **Install**.
- Or ask a Standard agent. *Use `plugin_manager` `install_bundle` with `target` `github:3xzn/dsh-inquiry`, then check Inquiry is enabled.*
- For a local clone, enter its absolute path.

Click **Enable now** or restart DSH if prompted. Start a session in **求索模式 · Inquiry**.

[dsh-Go](docs/GO.en.md) · [Installation help and settings](docs/GUIDE.en.md) · [Implementation](docs/DESIGN.md) · [Changelog](CHANGELOG.md)

## Tool reference

Ask in your own words. See the [DSH agent manual](docs/AGENT.en.md) and [companion project guide](docs/COMPANIONS.en.md) for examples.

| Seven tools in Inquiry | Purpose |
| --- | --- |
| `inquiry_record` | Record an event, portrait entry, teaching case or material. |
| `inquiry_batch` | Add events, grounds and lines in one atomic call |
| `inquiry_ground` | Store a reusable ground or supersede an earlier one |
| `inquiry_line` | Create, link or revise explanations for individual questions |
| `inquiry_set` | Create, extend, list, read or remove question sets |
| `inquiry_note` | Export a Markdown note with source IDs for a selected scope, grouping and reading mode |
| `inquiry_forget` | Delete specified records, subject to reference and revision checks. Clearing the entire library requires explicit confirmation |

| Eight read-only tools available across modes | Purpose |
| --- | --- |
| `inquiry_help` | Look up a section of the manual without opening the learning library |
| `inquiry_portrait` | Retrieve goals, boundaries, current circumstances, language preferences and observations by topic |
| `inquiry_methods` | Look up teaching cases, conditions and outcomes |
| `inquiry_open` | Review unanswered, unresolved, disputed and unconfirmed records by category |
| `inquiry_trace` | Trace events and explanations by object, domain, keyword, event type or linked ID |
| `inquiry_read` | Inspect an individual record by ID |
| `inquiry_view` | Read a filtered view in a chosen grouping and reading mode |
| `inquiry_graph` | Page through nodes and edges as JSON, including neighbors and optional details |

**Reflection and consolidation.** By default, reflection can fill gaps after two substantive turns. Consolidation can revisit the portrait and teaching cases after three idle hours. Background turns are folded and can be expanded for inspection. Run `/inquiry-reflect` or `/inquiry-dream` manually in an idle session. Both use extra model calls. Set `reflect` and `dream` to `false` to disable automatic calls.

**Data and privacy.** The plaintext SQLite library and exports live in `$DSH_HOME/storages/dsh-inquiry/` by default. Workspaces share the library. Other modes and same-origin plugins may read it. Recalled content can reach the model provider configured in DSH. A request to skip recording applies to the teaching turn and later reflection. It depends on model compliance. Close DSH and back up the entire directory before upgrading. Host conversations, notes and backups have separate lifecycles. [Security and privacy](SECURITY.md)

## Open questions

Recovering an earlier question is one step toward better teaching. Will a useful hint turn into a habit the AI applies everywhere? Can it recognize exactly where a technique stops working in a new field? How should it respond when someone wants to pursue the origin of a concept with an exam just days away? These questions need evidence from actual use.

Run `npm test` for ten suites with 879 checks in total. Browser and installed-host checks run separately. Redacted counterexamples, reproducible bugs and proposals for other ways to learn are welcome.

[Author's statement (Chinese)](docs/INTENT.md) · [Data and tools](docs/DETAIL.en.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
