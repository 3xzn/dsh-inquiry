# 使用与维护 · Operations

[中文首页](../README.zh-CN.md) · [English overview](../README.md) · [Data and privacy](../SECURITY.md)

## 在 DSH 中开始

下载源码后解压。如果目录嵌套了两层，以能直接看到 `package.json`、`host.js` 和 `cordis.patch.yml` 的那一层为准。请在 DSH 标准模式把下面这段话发给 Agent，替换引号里的路径。

> 请用 plugin_manager 的 install_bundle 安装本地插件「这里填问学目录的绝对路径」。安装后检查问学已启用。

新会话选择「求索模式」。先描述你想做到什么，例如「我想靠耳朵判断两个音是不是越来越接近，先别讲公式」。明确需要保留的内容时可以直接告诉 Agent。打开左侧「学习视图」，刷新并检查它记录的疑问和原话。尚未形成问题的感受可以单独记录为原话，使用 `inquiry_trace` 找回。

如果打算接入另一种查看器，见[读取协议](LIBRARY.md)。已有的其他课程插件继续维护自己的状态。

## 回看和核对

| 入口 | 适合的操作 |
| --- | --- |
| 地图 | 查看各主标签的解释数、未答数和会话分布。点击对象名进入索引 |
| 索引 | 在一行内浏览一条记录。展开后可比较其他解释或按需查原文 |
| 论证 | 逐条核对根据、推理连接、结果与尚未解决的地方 |
| 发生 | 查看原话、意向、尝试、当时的反应、记录编号和线间关系 |
| 只看 | 组合所需内容。选「根据」会隐藏没有根据的记录，叠加「疑问」会让仅有疑问的记录重新出现 |

「问答」按回答归组，「追问」只沿显式记录的关系展开。改用「地图」时保留前一次分组偏好。标签下拉框可找到交叉学科和同义标签，对象名精确匹配。输入「停顿 低音」会找出同时含有两个词的记录。当前搜索范围由学习库保存的字段决定。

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
2. 用标准模式安装新版本，必要时重启。核对一个历史问题、一个反馈和一次跨学科检索。1.2 沿用 schema 6。
3. 需要回退时，先退出 DSH，另存新数据。恢复旧插件和同一时点的完整学习目录。新旧快照的 WAL 文件不能混用。旧备份不包含后续新增的记录。

`inquiry_forget` 支持按编号删除特定记录。部分引用和修订关系会阻止删除。宿主聊天、笔记、备份和服务提供方保留的内容需分别管理。

## English quick reference

Ask the DSH Standard agent to install the extracted directory with `plugin_manager install_bundle`. Choose 求索模式 in a new session. Open 学习视图 in the sidebar. Select a reading mode to clear a custom selection. The map groups each record once under its primary tag. Search can still find its other tags.

Both host and preset should share the same `homeDir`. Automatic reflection runs after two substantive turns by default, with a 60-second cooldown. Consolidation can run after three idle hours. Set `reflect` and `dream` to `false` in the preset to disable automatic calls. The manual commands `/inquiry-reflect` and `/inquiry-dream` still use the model.

Before upgrading, close DSH and back up the entire library directory and plugin. Keep SQLite sidecar files with their database. Restart DSH if only the UI updates. To roll back, save the current directory first, then restore the old plugin with its matching backup. Changes made after that backup will only exist in the newer copy.
