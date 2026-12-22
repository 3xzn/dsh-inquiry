<p align="center">
  <a href="README.zh-CN.md"><strong>简体中文</strong></a>　 · 　<a href="README.md">English</a>
</p>

![问学 · Inquiry for DeepSeek Harness](docs/inquiry.svg)

# Inquiry · Pick up where the question changed

**Inquiry is a learning plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).** Start with a question, an attempt or something you can hear but cannot yet explain. Inquiry keeps a local record of your words, the reasoning behind each explanation and what you still want to understand.

[![Version 1.2.0](https://img.shields.io/badge/version-1.2.0-126555)](CHANGELOG.md)
[![Tests](https://img.shields.io/badge/tests-662-126555)](.github/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-354b49)](LICENSE)

[Install](#install) · [Try it](#try-it) · [Learning view](#learning-view) · [Build a viewer](#build-a-viewer) · [Data and usage](#data-and-usage)

## Try it

> **Day one · Tuning an instrument**<br>
> When I play two strings together, the sound swells and fades. Give me one thing to listen for before you explain it.

Keep one tone at 440 Hz. Lower the other from 442 Hz to 441 Hz. Do the pulses get faster or slower?

> **Day two · A new session**<br>
> Back to the strings. I heard the pulses slow down. How can the sound fade if neither tone is getting quieter?

Yesterday’s listening experiment has become a question about wave interference. Ask for a diagram, try another pair of tones or go back to tuning. **Hearing a pattern, explaining it and using it to tune an instrument are three different goals.** You choose which one to pursue.

Inquiry looks up related records when you return. You can check what it recalled, correct its interpretation or leave the question open. The [design notes](docs/DESIGN.md) explain how this shapes the library.

## Learning view

Open **学习视图** in the sidebar. The screenshot shows the actual client with synthetic records. One acoustics tag brings physics and music together. The learner has selected questions, evidence and results.

![The Chinese learning view showing physics and music together in an acoustics search](docs/learning-view.png)

| Goal | In the Chinese interface |
| --- | --- |
| Find a passage across sessions | Search saved excerpts, objects, grounds and results. Space-separated terms must all match |
| Get an overview | Choose 地图. Each record has one primary group and several searchable tags. ⁺ marks inferred tags |
| Trace a question | Select 疑问 under 只看, then group by 追问 to see recorded follow-ups. Reconstructed questions are labelled |
| Check the reasoning | Filter by subject and select 根据 for grounds. Add 连接 for reasoning or 结果 for conclusions. Choose a reading mode to restore the full view |
| Check the exchange | Expand an entry and choose 查看双方原文. The viewer distinguishes matched messages, tentative replies and saved excerpts |
| Resume unfinished work | 待继续 finds unanswered questions, explanations you marked unclear, open issues and grounds that need review |

Use 理解与否 below a reply to give feedback on individual explanations. You can withdraw it later. A follow-up experiment can help you check whether you can use the explanation on your own.

## Install

You need DSH ≥ 0.2.3-alpha.4 and a host runtime with Node.js ≥ 22.13. The library uses the built-in `node:sqlite` module. **The interface, teaching prompts and tool descriptions are primarily in Chinese.**

1. Clone the repository or use **Code → Download ZIP** on GitHub. Extract it and locate the directory containing both `package.json` and `cordis.patch.yml`.
2. In DSH Standard mode, give the agent that directory’s absolute path and ask it to install the local bundle with `plugin_manager` and `install_bundle`. After an upgrade, restart DSH if the viewer reports an older backend.
3. Start a new session in **求索模式**. Try the tuning question above. Once Inquiry records it, open **学习视图** in the sidebar.

Close DSH and back up the whole library directory before upgrading. See the [operations guide](docs/GUIDE.md) for settings, recovery and troubleshooting.

## Build a viewer

Use `inquiry_graph` from an agent, the same-origin HTTP API from a DSH plugin or the read-only Node module from a local application. This example reads the first 20 questions tagged with acoustics.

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

[Graph API v1 and examples](docs/LIBRARY.md) · [Implementation](docs/DESIGN.md) · [Roadmap](docs/ROADMAP.md)

## Data and usage

- The default library lives in `$DSH_HOME/storages/dsh-inquiry/`. SQLite files and exports are plaintext. Workspaces share this directory by default. Other modes and same-origin plugins can access the library.
- Recalled content can reach the model provider configured in DSH. Original messages depend on retained session history. Search covers the content stored in the learning library.
- Automatic reflection and consolidation use additional model calls. Both are enabled by default. Set `reflect` and `dream` to `false` in the preset to disable them. See [security and privacy](SECURITY.md).

## Verification

Run `npm test` for nine suites with 662 checks in total. Browser and installed-host checks run separately. They cover software behavior. Long-term learning outcomes remain an open question.

[Contribute](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
