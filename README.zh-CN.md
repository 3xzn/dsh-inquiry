<p align="center">
  <img src="icon.svg" width="88" height="88" alt="问学 (Inquiry) 图标">
</p>

<h1 align="center">问学 · Inquiry</h1>

<p align="center">
  <b>探索新时代的开放、个性化、多学科与领域自由交叉的人机交互学习范式</b><br>
  <sub>一个围绕「这个时代的人该怎么和 AI 一起学」做起的 DeepSeek Harness 学习模式</sub>
</p>

<p align="center">
  <a href="README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-README-2f6fb0?style=for-the-badge"></a>
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/English-README-8b98a5?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="许可证 MIT" src="https://img.shields.io/badge/license-MIT-2f6fb0">
  <img alt="版本 0.5.3" src="https://img.shields.io/badge/version-0.5.3-2f6fb0">
  <img alt="DSH 0.2.2-rc.5 以上" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.2--rc.5-4a5568">
  <img alt="Node 22.5 以上" src="https://img.shields.io/badge/Node-%E2%89%A5%2022.5-4a5568">
  <img alt="测试 66 + 56 + 5" src="https://img.shields.io/badge/tests-66%20%2B%2056%20%2B%205-2f855a">
</p>

问学是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）上的一个 Agent 预设，加一个本地库。它记住这个人问过什么、怎么答的、还开着什么，让第二次会话接续一段关系，而不是重开一门课。

其余的东西都从开头那一句来，所以请先读那一句，再读功能。

## 为什么这样造

把教材搬进插件是最省事的做法，也正是这个项目不做的做法。教材的流程化、平均化，是印刷、课堂与考试这些现实条件下的权衡；知识与思想本身是网状关系，人的兴趣是在途中长出来的。在一个不再需要那些妥协的系统中复刻教材的权威，是退步。

项目里说过一句更直接的话：

> 在原先的教材时代我们确实都是一步一步学下来的，但是在如今还要在AI系统上复刻这一点那么这就是教学的不思进取！原先的教材的流程化、平均化的那些方面，是综合了各方面现实情况的设计。但是本身知识与知识、思想与思想间本身就是复杂、多元而开放的网状关系，而人们在学习的过程中同样也会自然地在路途中产生对各种不同方面的学习兴趣。AI时代的教学就是应当追求那种自由的让人们沉浸在各自的学识的旅途中，让他们自行地将学到的东西总体化下来并得到专属于他们自己的收获，而不是替他们去决定一个"教材"的权威——除非那是他们自己为了自己的旅途而向你要求的。

所以这个模式不给路线图、章节表、等级、进度条，也不写「理解到几成」。它留下的是真正能把第二次会话接上的东西：这个人问过什么，哪些根据与连接把疑问答掉了，还开着什么，哪种形式在什么条件下有效。

第二条线是对庸常理解的批评。多数系统把一切理解都当成概念理解，于是不得不再用定语去区分「理解的程度」「真正理解」。在这个项目看来，理解是「用根据与结果的连接解答疑问」这个发生过程；那个层级来自把两个不同的对象——知识点与 idea——误认成一个对象的两个程度。所以记运动，不记刻度。

「学会了」没有统一判据。判据取决于对象与他想要什么：对知识点，能回答关于它的问题就够了；对 idea，要看能不能讲出它的生成逻辑、适用范围、必要性、能否推广；对考试，要看这道题是不是与所学直接相关的真问题，而不是模式化的训练。模式不套评分表，它先判断这一轮的对象是什么、他要的是什么。

这个设计最防的失败很具体：**它慢慢变回课程**。防线是结构性的——数据里没有路径、等级、进度这些字段，事件不可改写，协议里写明禁止项。

带出处与行号的完整蓝图在 [docs/INTENT.md](docs/INTENT.md)，那份是正本，本文件是它的公开版。

## 记什么

一个本地 SQLite 库，四张表。它们是让上面那句话在工程上站得住的最小结构，不是项目的重心。

| 表 | 内容 |
|---|---|
| `events` | 一次教与学的统一：对象、形式、疑问、根据、连接、结果、还开着什么、他的反应与原话。答了哪条疑问就新增一条回答事件指向它（`answerTo`），旧条不改。 |
| `portrait` | 学习者画像，写成关系的具体规定而不是档案：`self`（他的原话）、`observation`（我的观察，带情境与证据）、`boundary`、`goal`、`state`、`language`。每条都必须能改变下一次怎么教。纠正时新增一条指向旧条，旧条不改。 |
| `methods` | 形式案例：内容、形式、条件、反应、结果。是案例，不是规则。 |
| `materials` | 资料在哪里、用途、可信度、坑。记忆优先，不预置书单。 |

## 怎么工作

**注入**：会话第一轮直接给画像（它是这段关系的背景），再给三到五条与当前话题匹配的形式案例，并标明它们是案例——先判断条件是否还成立。之后不再自动注入；话题切换时补一次案例。其他模式不注入，需要时自己调只读工具。

**反思**：一个真轮结束、Agent 转入闲置时，在同一会话排一轮任务，回顾刚才那一轮，把教学轮漏记的补上。子代理、琐碎回复、距上次反思不足 60 秒都跳过。它不改写事件。

**整理**：闲置三小时排一轮，把重复出现且结果一致的形式提升为形式案例，把与新事件矛盾的画像用 `supersedes` 指向旧条。峰时（9–12、14–18）跳过。

**折叠**：客户端把这几种任务轮折成会话里的一条状态行，点开才看正文；模型侧收到的文本不变。

## 工具

| 工具 | 作用域 | 用途 |
|---|---|---|
| `inquiry_record` | 仅本模式 | 写一条事件 / 画像 / 形式案例 / 资料 |
| `inquiry_forget` | 仅本模式 | 删一条记录；清空整个库要逐字确认 |
| `inquiry_portrait` | 全局，只读 | 画像视图，可按主题 |
| `inquiry_methods` | 全局，只读 | 形式案例，按内容或领域 |
| `inquiry_open` | 全局，只读 | 还没有回答事件指向的疑问 |
| `inquiry_trace` | 全局，只读 | 按对象、领域、链接或关键词取事件 |
| `inquiry_read` | 全局，只读 | 按 id 读一条完整记录 |

只读工具在所有模式可见，别的会话不必切模式就能问「他是怎么学的」。写入只在预设作用域内。

## 安装

要求：DSH ≥ 0.2.2-rc.5，Node ≥ 22.5。

```
plugin_manager install_bundle github:3xzn/dsh-inquiry
```

或指向本地目录：

```
plugin_manager install_bundle /绝对路径/dsh-inquiry
```

然后新建会话，选 **问学 / Inquiry**。没有额外依赖，记忆层只用 `node:sqlite`。

## 数据

- 库：`$DSH_HOME/storages/dsh-inquiry/learn.db`（SQLite、WAL、`user_version = 3`）。
- 产物：`$DSH_HOME/storages/dsh-inquiry/artifacts/`，模式被要求把值得长期留的东西写在这里。
- 数据不出本机。删掉这个目录等于清空学习记忆，下次使用时插件会重建一个空库；只删单条用 `inquiry_forget`，它会把删掉的 id 报出来。

## 配置

两边都认 `homeDir`（默认 `$DSH_HOME/storages/dsh-inquiry`）。两行都设或都不设，它们各自打开同一个库。

预设这一半还认 `reflect`（默认开）、`dream`（默认开）、`reflectCooldownMs`（默认 60000）、`dreamIdleMs`（默认 10800000，三小时）、`avoidPeakHours`（默认开）。

## 测试

```
npm test
```

不装依赖，纯 Node：`test/selfcheck.mjs`（记忆层）、`test/wirecheck.mjs`（预设半边对桩宿主，含反思与整理的排程）、`test/standard-drift.mjs`（预设的插件清单对照已装的 `standard.patch.yml`，找不到 DSH 时打印 SKIP 并退出 0）。`test/fold-fixture.html` 用宿主的会话流标记在浏览器里跑客户端折叠逻辑。

## 状态

0.5.3 按作者给的参考图把图标 1:1 复刻；0.5.0 是实质那一版：蓝图、客户端折叠、删除路径、漂移自检。0.4.0 做了轮末反思与闲置整理。仓库仍是私有的，公开要等折叠与其余记忆功能再被用上几次之后（台账 `PD-0143`）。

名字改过三次：`dsh-teach`（教）→ `dsh-learning-memory`（学习记忆）→ `dsh-inquiry` / 问学。最后一个名字就是论点：学从他的疑问开始，不从讲授方的大纲开始。没有兼容层，旧预设 id 下建立的会话升级后不能续用。

- [docs/INTENT.md](docs/INTENT.md) — 蓝图：为什么做、反对什么、什么没有统一判据（正本）
- [docs/DESIGN.md](docs/DESIGN.md) — 四张表背后的实现取舍
- [docs/DETAIL.md](docs/DETAIL.md) — 数据模型、工具、排程、边界
- [docs/ROADMAP.md](docs/ROADMAP.md) — 下一步
- [CHANGELOG.md](CHANGELOG.md)

## 许可

MIT。
