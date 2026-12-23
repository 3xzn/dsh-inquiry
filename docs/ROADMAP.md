# Development after v1.6.0 · 下一阶段

v1.6.0 是问学近期最后一次功能更新。因为还有其他事情要忙，近期我只做维护更新。以下是恢复功能开发后想优先做的事，具体项目的兼容性以实测为准。

- **项目兼容。** 优先验证不同 DSH 宿主、dsh-Go 和课程、考试类插件的协作，检查会话切换、学习进度与记录边界。
- **外挂项目与插件。** 以 Atlas 为实例，让独立工具按需读取疑问、解释和根据，探索不同的复习方式、关系图和笔记工作流。外部编注与学习者的原记录分开保存。

v1.6.0 is the last feature update for a while. Other commitments mean I’ll be shipping maintenance updates only for now. When feature work resumes, I plan to focus on interoperability across DSH hosts, dsh-Go and course or exam plugins, and on independent companions for review, graph exploration and linked notes. Compatibility claims require testing each combination. Keep interpretations separate from learner records.

## What we still need to learn

Inquiry gives learners room to change direction. The next question is whether the AI can follow those changes without turning a past success into a rule. The [statement of intent](INTENT.md) describes the commitments behind this work. The [changelog](../CHANGELOG.md) records what has shipped.

## Questions for the next round of teaching

- **What did the learner set out to understand?** In the factorization example, an explanation can settle the algebra and leave the origin of the idea open. Check whether the next session recognizes that distinction and whether the learner agrees with the record.
- **Who chose the route?** Try switching from an exam syllabus to a self-directed investigation and back. Check whether the AI can keep the learner's deadline and their longer-term question in view at the same time.
- **What did the learner bring together?** After a detour into another subject, invite a synthesis in the learner's own words. Test whether another session can distinguish it from an interpretation proposed by the AI.

## Next trials

1. Follow a learner across real sessions with consent. Start with an unnamed difficulty. Compare what the learner intended with the question the agent retained. Check whether the next turn resumes at the right attempt, accepts a correction and stops when the learner changes direction.
2. Compare an explanation-only request with a request for independent use of the same idea. Record who chose the method, the hint that changed the attempt and the response to a new example. Include cases where no question was asked.
3. Ask for a cross-domain comparison. Inspect the link note for the transferred step and the condition that fails in the new domain. Revisit it later to see whether that distinction helped.
4. Run a real course or exam plugin alongside Inquiry. Verify the course keeps its own position and grade, and that opening or leaving Inquiry has no effect on either.
5. Measure startup, recall time and view size with large synthetic histories. Measure paging under concurrent updates, retrieval quality and the need for per-session retention controls. Check keyboard focus and folding again whenever the host changes its chat markup.

## Boundaries

The learner decides whether to follow a course or use a test. Keep their original words, reasons, feedback and attempts distinguishable. Keep object names open. The library can support additional viewers while remaining usable without any of them.
