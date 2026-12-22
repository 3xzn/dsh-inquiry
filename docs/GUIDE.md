# 使用与维护 · Operations

[中文首页](../README.zh-CN.md) · [English overview](../README.md) · [Data and privacy](../SECURITY.md)

## 在 DSH 中开始

打开 DSH 左侧栏的 **插件** → **添加插件**，输入 `github:3xzn/dsh-inquiry` → **安装**。也可以把下面这段话发给 DSH 标准模式里的 Agent：

> 请用 `plugin_manager` 的 `install_bundle` 安装问学插件，`target` 用 `github:3xzn/dsh-inquiry`。安装后检查它的状态，若还没启用就启用，并告诉我是否需要重启 DSH。

装好后按界面提示点 **立即启用** 或重启 DSH。新会话选择 **求索模式**。你可以从正在读的书、做过的尝试或自己的旧笔记开始。已有课程插件可以继续管理它的进度。第一次使用时，最值得试的是让 AI 在同一件事上换一次教法，再到下一次会话核对它能否接上。

## 让 AI 知道你这一次要什么

下面是可以直接拿来改写的说法。每行都可以独立使用。

| 你的情境 | 可以这样说 |
| --- | --- |
| 还没有问题 | 「这里停一下，我听着有点悬。先保留这句原话，我想再听一遍。」 |
| 只想弄清一处理由 | 「我知道结论，直接讲这一行是从哪个条件推出来的。」 |
| 想自己发现办法 | 「我已经看出要分解了。让我先试，卡住时只给一条提示，别把下一步也说出来。」 |
| 从别的学科借了一个想法 | 「我在符号学里遇到的『锚定』和今天说的机制有哪一步相通？找一个两边不再相通的例子。」 |
| 想纠正 AI 的判断 | 「你记得我不喜欢概览。那次是因为我读过那几本书，这一门请从概览讲起。把原先的判断加上条件。」 |
| 想兼顾考纲和个人兴趣 | 「这周先按考纲练。把我追问方法来历的几处另外收成一个问题集，考完回来接着看。」 |

## 换一个会话，检验有没有接对

1. 说「接着上次配方时卡住的地方，先告诉我当时试到了哪一步」。把它的复述和学习视图中的原话、意向、提示及反应作对照。
2. 如果复述有误，说「只找我当时的原话」或「找出你判断我需要提示的依据」。未成问的感受可以用 `inquiry_trace` 按原话或观察查。需要更正时，明确说出原先表述错在哪里。
3. 如果想重新开始，可以说「从头来，这次我只想弄懂证明」。这会影响续接候选，画像与语言约定仍可生效。
4. 想自己整理时，可以说「把这一组疑问按追问顺序导出成带根据的 Markdown，保留我的原话和未决项」。需要原话时选「发生」读法。笔记保存在学习目录的 `artifacts/` 中。

[查看符号学的两次真实会话摘录](DEMO.md) · [为其他插件读取学习记录](LIBRARY.md)

## 回看和核对

| 入口 | 适合的操作 |
| --- | --- |
| 地图 | 查看各主标签的解释数、未答数和会话分布。点击对象名进入索引 |
| 索引 | 在一行内浏览一条记录。展开后可比较其他解释或按需查原文 |
| 论证 | 逐条核对根据、推理连接、结果与尚未解决的地方 |
| 发生 | 查看原话、意向、尝试、当时的反应、记录编号和线间关系 |
| 只看 | 组合所需内容。选「根据」会隐藏没有根据的记录，叠加「疑问」会让仅有疑问的记录重新出现 |

「问答」按回答归组，「追问」只沿显式记录的关系展开。改用「地图」时保留前一次分组偏好。「范围」可输入主题、时间或编号检索会话；「标签」可输入关键词找交叉学科和同义标签，连续添加多个时不会重复，已选标签可以逐个移除，记录须同时含有全部所选标签。对象名精确匹配。输入「停顿 低音」会找出同时含有两个词的记录。当前搜索范围由学习库保存的字段决定。

| 现象 | 处理 |
| --- | --- |
| 桌面端已换界面，后台仍提示旧版 | 保存正在进行的任务，重启 DSH。仅刷新界面可能保留旧后台 |
| 还没看到记录 | 清除筛选、选择全部会话并刷新。核对会话使用求索模式。可以请 Agent 查最近记录，必要时手动反思 |
| 回复下没有「理解与否」 | 需要有明确的本人疑问、理解线和消息绑定。由模型提炼的疑问可以在学习视图核对 |
| 显示「同轮候选」 | 库里缺少原回答编号。请结合引文核实。会话删除后可能只剩摘要 |
| 找不到原来的某条记录 | 先查原始标签或摘录。修订过的旧版本还可以通过编号读取 |

## 配置与用量

`homeDir` 指定学习库目录。宿主和预设两处配置应指向同一位置。默认使用 `$DSH_HOME/storages/dsh-inquiry/`。下列设置属于预设。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `reflect` | `true` | 在合适的轮次结束后补记学习记录 |
| `reflectEveryTurns` | `2` | 反思所需的有效轮数 |
| `reflectCooldownMs` | `60000` | 反思最短间隔，单位为毫秒 |
| `dream` | `true` | 闲置时整理画像与教学案例 |
| `dreamIdleMs` | `10800000` | 整理前的闲置时间，默认三小时 |
| `avoidPeakHours` | `true` | 自动整理避开高峰时段 |

两种自动任务会额外调用模型。设 `reflect: false` 和 `dream: false` 可关闭自动任务。会话空闲时可以手动执行 `/inquiry-reflect` 或 `/inquiry-dream`，命令后可以附上希望关注的内容。手动调用也会消耗额度。

## 升级和回退

1. 退出 DSH，备份完整学习目录和旧版插件。学习目录包括 `learn.db`、可能存在的 `-wal` 和 `-shm` 文件、笔记及快照。备份请放在仓库外。
2. 重新打开 DSH，在插件页卸载旧版，再按上面的方式安装新版本，必要时重启。核对一个历史问题、一个反馈和一次跨学科检索。1.2 沿用 schema 6。
3. 需要回退时，先退出 DSH，另存新数据。恢复旧插件和同一时点的完整学习目录。新旧快照的 WAL 文件不能混用。旧备份不包含后续新增的记录。

`inquiry_forget` 支持按编号删除特定记录。部分引用和修订关系会阻止删除。宿主聊天、笔记、备份和服务提供方保留的内容需分别管理。

## English quick reference

Install Inquiry from **Plugins → Add plugin** with `github:3xzn/dsh-inquiry`, or ask the DSH Standard agent to install that target with `plugin_manager install_bundle`. Choose 求索模式 in a new session. Open 学习视图 in the sidebar. Select a reading mode to clear a custom selection. The map groups each record once under its primary tag. Search can still find its other tags.

Both host and preset should share the same `homeDir`. Automatic reflection runs after two substantive turns by default, with a 60-second cooldown. Consolidation can run after three idle hours. Set `reflect` and `dream` to `false` in the preset to disable automatic calls. The manual commands `/inquiry-reflect` and `/inquiry-dream` still use the model.

Before upgrading, close DSH and back up the entire library directory and plugin. Keep SQLite sidecar files with their database. To upgrade, uninstall the old version in Plugins and install it again as above; restart DSH if only the UI updates. To roll back, save the current directory first, then restore the old plugin with its matching backup. Changes made after that backup will only exist in the newer copy.
