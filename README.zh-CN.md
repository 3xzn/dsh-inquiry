<p align="center">
  <a href="README.zh-CN.md"><strong>简体中文</strong></a>　 · 　<a href="README.md">English</a>
</p>

![问学 · Inquiry for DeepSeek Harness](docs/inquiry.svg)

# 问学 · 从上次没听出来的地方继续

**问学是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的学习插件。** 在「求索模式」里，先说你想弄明白什么、已经试过什么。问学把原话、解释、根据和你仍然存疑的那一步留在本地，下次可以换个会话接着学。

[![Version 1.2.0](https://img.shields.io/badge/version-1.2.0-126555)](CHANGELOG.md)
[![Tests](https://img.shields.io/badge/tests-662-126555)](.github/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-354b49)](LICENSE)

[安装](#安装) · [试一次](#试一次) · [学习视图](#学习视图) · [给插件开发者](#给插件开发者) · [隐私与用量](#隐私与用量)

## 试一次

> **第一天，调琴**<br>
> 两根弦一起响，声音一阵强一阵弱。我还说不清哪里不对，先让我自己听。

你可以先让 AI 只给一个提示。比如，把第二个音从 442 Hz 调到 441 Hz，第一个音保持在 440 Hz，听听强弱起伏变快了还是变慢了。

> **第二天，换个会话**<br>
> 接着昨天调琴的事。我听出起伏变慢了，可两个音都没变小，为什么合起来会变小？

这次从波怎样叠加讲起，昨天的听感成了今天的物理问题。你也可以要求画图、换个例子，或回到琴边继续试。**能听出规律、解释它、用它调琴，是三个不同的目标。** 这次要走到哪一步，由你决定。

问学会尝试找回相关记录。你可以直接核对它找对了没有，纠正表述，或者把一个暂时答不上来的疑问留到下次。[设计意图与理解理论](docs/INTENT.md) 展开了这套做法背后的理由。

## 学习视图

从 DSH 左侧栏打开 **学习视图**。下面是用合成记录运行真实客户端的示例。标签选「声学」，分组选「主题」，再同时点亮「疑问」「根据」「结果」，就能把物理和音乐放在同一页对照。

![学习视图中，声学标签同时找到物理和音乐记录，每条只展示疑问、根据和结果](docs/learning-view.png)

| 想做的事 | 操作 |
| --- | --- |
| 从很多会话里找回一段话 | 搜索原话摘录、对象、根据或结果。用空格分隔多个关键词，所有词都要命中 |
| 看一个领域的全貌 | 选「地图」。一条记录只归入一个主标签。其他标签仍能搜到它，⁺ 表示自动补充 |
| 找出自己的疑问 | 在「只看」中选「疑问」。从陈述提炼的候选会标明来源。再选「追问」看有记录的前后关系 |
| 只核对理由 | 选标签，再在「只看」里点「根据」。可叠加连接和结果。选任一读法恢复完整视图 |
| 核对当时双方说了什么 | 展开记录，点「查看双方原文」。能定位时显示消息原文，候选回答和库内摘要分别标明 |
| 回到仍然卡住的地方 | 打开「待继续」，查看未答、你标记为不理解、仍未解决或根据待复核的记录 |

回复下的「理解与否」允许你逐条表态，也可以撤回。一次回答有几种解释时，你可以只认可其中一条。问学会保留你的反馈，独立运用的能力还需要在新的尝试中检验。

## 安装

需要 DSH ≥ 0.2.3-alpha.4，宿主 Node.js ≥ 22.13。插件使用内置的 `node:sqlite`。界面、教学提示与工具说明以中文为主。

1. 在 GitHub 的 **Code → Download ZIP** 下载源码，解压后找到同时含有 `package.json` 与 `cordis.patch.yml` 的目录。也可以直接使用本地克隆。
2. 打开 DSH 标准模式，把目录的绝对路径发给 Agent，请它用 `plugin_manager` 的 `install_bundle` 安装本地插件。升级后若提示后台仍是旧版，重启 DSH。
3. 新建会话，选择 **求索模式**。试问「我能听出两个音在一起忽强忽弱。先给我一个可以自己做的实验。」有记录后到左侧栏查看。

升级前请退出 DSH，备份整个学习目录。[操作指南](docs/GUIDE.md) 包含配置、回退、常见问题和手动整理命令。

## 给插件开发者

学习库可独立读取。可以用 `inquiry_graph` 取节点和边，用同源 HTTP 资源做交互页面，也可以在 Node 程序里直接打开已有的库。下面这个例子只取与声学有关的前 20 个疑问。

```js
import { openLibrary } from 'dsh-inquiry/library'

const library = openLibrary(process.argv[2])
try {
  const page = library.graph({ kind: 'question', domain: '声学', limit: 20 })
  console.log(page.nodes.length, page.edges.length)
} finally {
  library.close()
}
```

[只读协议 v1](docs/LIBRARY.md) · [数据表、工具与行为](docs/DETAIL.md) · [研发路线](docs/ROADMAP.md)

## 隐私与用量

- 默认目录为 `$DSH_HOME/storages/dsh-inquiry/`，内含明文 SQLite 库和导出文件。各工作区默认共用，其他模式和同源插件也可能读取。请使用合成数据报告问题。
- 召回的学习记录可能随请求发给 DSH 配置的模型服务。原文定位依赖宿主保留的会话，搜索只覆盖学习库保存的内容。
- 自动反思和闲置整理默认开启，会使用额外模型额度。可以在预设配置里关闭 `reflect` 和 `dream`。[数据与安全说明](SECURITY.md)

## 验证与参与

在项目目录执行 `npm test`，九组常规测试全量 662 项。另有真实浏览器与已安装宿主组件的隔离测试。它们验证软件行为，长期学习效果仍需实测。

[贡献指南](CONTRIBUTING.md) · [版本记录](CHANGELOG.md) · [MIT 许可](LICENSE)
