# Development after v1.6.0 · 下一阶段

v1.6.0 是问学近期最后一次功能更新。因为还有其他事情要忙，近期我只做维护更新。以下是恢复功能开发后想优先做的事，具体项目的兼容性以实测为准。

- **项目兼容。** 优先验证不同 DSH 宿主、dsh-Go 和课程、考试类插件的协作，检查会话切换、学习进度与记录边界。
- **生态项目。** 各项目可以独立使用、开发和发布，也可以选择问学作为自己的学习内核。以 Atlas 为例，项目可以按需读取问学保存的疑问、解释和根据，探索不同的复习方式、关系图和笔记工作流。外部编注与学习者的原记录分开保存。

v1.6.0 is the last feature update for a while. Other commitments mean I’ll be shipping maintenance updates only for now. When feature work resumes, I plan to focus on interoperability across DSH hosts, dsh-Go and course or exam plugins, and on ecosystem projects for review, graph exploration and linked notes. Each project can run independently or use Inquiry as its learning engine. Compatibility claims require testing each combination. Keep interpretations separate from learner records.

## 待讨论的方向 · P1–P3

这里的编号只用于安排讨论，不承诺版本或交付顺序。问学负责把疑问、原话、尝试、解释、根据和本人反馈组织成可追溯的记录。先从 [Atlas](../examples/atlas/README.md) 这样的生态项目需要回答的问题出发，再决定底层还缺哪些数据和接口。

### P1 · 学习者如何控制记录与调用

- **暂不记录。** 仍要接着原来的问题学，但这段谈话不想入库，怎样让当轮写入、批量记录和后续反思都遵守同一选择？完全不使用问学时直接切换预设，无需再设一套学习模式。
- **画像与更正。** 本人说过什么，AI 从哪些片段作了哪些推断？讨论哪些观察只宜暂存，哪些要等本人认可，如何修正适用条件、标注反例和停止沿用旧判断。
- **本轮参考。** 能否从实际提供给模型的条目回看出处、筛选原因和遗漏情况？区分提供给模型的材料与模型实际采用的依据。
- **共享范围。** 保留跨项目接续的价值。讨论哪些记录适合按学科、工作区或学习库限定，以及外部工具怎样沿用用户选择的范围。

### P2 · 用外部调用和真实环境检验记录

- **Atlas 能还原什么？** 用一组跨会话、引用同一根据的疑问，比较原始导出和编注后的图。能否追到具体尝试、解释和未决处，区分本人原话与外部推断？更正一条根据后再次导出，检查哪些联系需要重审。记录缺失的字段和关系，再决定是否扩展接口。
- **首次使用。** 分开验证安装是否成功和长期积累能支持什么。可用现有 Atlas 样例展示记录结构，暂不把短时跨会话复述当作价值验收。
- **宿主与维护。** 在干净环境验证安装、反复启停、移除、升级与备份恢复。实测 dsh-Go 的逐条确认、撤回和桥接缺失时的行为。讨论是否需要只显示运行状态和异常原因的诊断入口。
- **工程验证。** 检查重载后监听、连接和订阅能否回到基线，测量大库召回耗时与重复上下文。用回归测试约束后续模块拆分。

### P3 · 记录能支持哪些研究

- **教学方法的适用条件。** 同一种提示在哪次尝试有效，换了条件后又在哪里失效？能否保留反例，避免一段局部观察长期左右后续教学？
- **独立思考能否从这些材料中判断？** 一次尝试、接受的提示和本人反馈可以查证，长期能力变化还涉及任务难度、先前经验和观察条件。是否应由外部研究工具另行解释，留待讨论。现阶段不新增能力评分、长期能力画像或自动推断任务。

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
