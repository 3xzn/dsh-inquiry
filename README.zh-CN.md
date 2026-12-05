# dsh-inquiry · 问学

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）加一个 **问学**：它记的是「跟你学的这个人」，不是一门课；学从问起，不从大纲起。

现在市面上的「学习模式」插件大多给你路线图、章节表、进度条。这个插件从一个相反的判断出发：课程是对一个从没被问过的人所做的投影。真正能把第二次会话接上的东西窄得多——**他问了什么、我试了什么、结果如何、还开着什么**。

## 记什么

一个本地 SQLite 库，四张表：

| 表 | 内容 |
|---|---|
| `events` | 一次学习事件：对象、形式、疑问、根据、连接、结果、还开着什么、他的反应、他的原话。答案用 `answerTo` 指回它回答的那条疑问；旧条不重写。 |
| `portrait` | 学习者画像，作为「关系」而不是档案：`self`（他的原话，逐字）、`observation`（我的观察，带情境与证据）、`boundary`、`goal`、`state`、`language`。不评分、不分级；纠正＝新增一条并取代旧条。 |
| `methods` | 形式案例：内容、形式、条件、反应、结果。是案例，不是规则。 |
| `materials` | 资料在哪、用来干什么、可信到什么程度、有什么坑。 |

## 注入什么

会话第一轮、用户消息之前：画像（直接给——它是这段关系的背景）与 3–5 条与当前话题匹配的形式案例（**作为案例**给，并写明先判断条件是否仍成立）。之后不再自动注入；换到一个有记录的新领域时补一次案例块。其它模式不注入。

## 轮末之后

两个任务轮会自己跑起来，都以插件消息的形式出现：

- **轮末反思**：一个真轮结束、agent 转 idle 时，排一轮回去看这一轮还缺什么，用 `inquiry_record` 补上。子代理、琐碎回复、以及距上次反思不到 60 秒时跳过；绝不改写事件。
- **闲置整理**：最后一次活动满三小时，排一轮把重复出现的形式提升为形式案例、把被新事件推翻的画像取代掉。峰时（9–12、14–18）跳过。

## 工具

| 工具 | 作用域 | 用途 |
|---|---|---|
| `inquiry_record` | 仅本模式 | 写一条事件 / 画像 / 形式案例 / 资料 |
| `inquiry_portrait` | 全局只读 | 画像视图，可按主题 |
| `inquiry_methods` | 全局只读 | 形式案例，按内容或领域 |
| `inquiry_open` | 全局只读 | 还没有答案事件指向的疑问 |
| `inquiry_trace` | 全局只读 | 按对象、领域、链接或关键词取事件 |
| `inquiry_read` | 全局只读 | 按 id 读一条 |

只读工具在所有模式可见，别的会话不必切模式就能问「他是怎么学的」；写入只在预设作用域里。

## 安装

要求：DSH ≥ 0.2.2-rc.5，Node ≥ 22.5。

```
plugin_manager install_bundle github:3xzn/dsh-inquiry
```

或者指向本地目录：

```
plugin_manager install_bundle /绝对/路径/dsh-inquiry
```

然后新建任务、选 **问学**。不需要装依赖：记忆层只用 `node:sqlite`。

## 数据

- 库：`$DSH_HOME/storages/dsh-inquiry/learn.db`（SQLite，WAL，`user_version = 3`）。
- 产物：`$DSH_HOME/storages/dsh-inquiry/artifacts/`——协议里会把绝对路径写给 agent，值得留的东西放这里。
- 数据不出本机。删掉那个目录就等于清空学习记忆，下次使用会自动重建空库。

## 配置

两半都接受 `homeDir`（默认 `$DSH_HOME/storages/dsh-inquiry`）。要么两行都设，要么都不设——它们各自打开同一个库。

预设半边另接受 `reflect`（默认 `true`）、`dream`（默认 `true`）、`reflectCooldownMs`（默认 `60000`）、`dreamIdleMs`（默认三小时）与 `avoidPeakHours`（默认 `true`）。

## 测试

```
npm test
```

两套自检、零依赖、纯 Node：`test/selfcheck.mjs`（记忆层 60 项）与 `test/wirecheck.mjs`（预设半边对着打桩的宿主 48 项，含反思与整理的调度）。

## 状态

0.4.0——轮末反思与闲置整理。它们在记录里显示为一条紧凑的上下文行加一行短回复；要折成一张卡需要客户端半边（见 ROADMAP）。预设 id 之间没有兼容层。

0.3.1。名字改过三次，是有意的：`dsh-teach`（教）→ `dsh-learning-memory`（学习记忆）→ `dsh-inquiry` / 问学。最后一次才是论点：学的起点是他的疑问，不是讲授方的大纲——学从问起。没有兼容层——旧预设 id 下创建的会话升级后无法恢复。

- [docs/DESIGN.md](docs/DESIGN.md) — 为什么是这四张表、为什么画像与案例不对称
- [docs/ROADMAP.md](docs/ROADMAP.md) — 下一步，含轮末补记与闲置整理的设计
- [CHANGELOG.md](CHANGELOG.md)

## 许可

MIT。
