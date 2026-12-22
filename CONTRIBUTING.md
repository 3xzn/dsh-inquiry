# Contributing

中文摘要：欢迎 bug、兼容性修复、测试与文档。开始前先读 `docs/INTENT.md`；不要提交把课程、等级、进度、考试设成默认或唯一路径的改动；不要在 issue 里放真实学习库、`-wal`/`-shm` 或会话原文。

## What this project is

问学 (Inquiry) is an agent preset for DeepSeek Harness plus one local SQLite library. The blueprint is [`docs/INTENT.md`](docs/INTENT.md): it states the thesis, what the project refuses, and where there is no single criterion. It is the governance document for design changes. [`docs/DESIGN.md`](docs/DESIGN.md) and [`docs/DETAIL.md`](docs/DETAIL.md) describe the implementation.

## Welcome

- Bug reports: DSH version, Node version, operating system, what you did, what happened, and the smallest log excerpt that shows it. Scrub personal data first.
- Compatibility fixes: a DSH release that changes the client DOM or the preset API, or a course/level/progress/exam plugin that should coexist with this one.
- Tests and docs: the Node checks and the browser fold fixture are small enough to extend.
- Accessibility and wording fixes that keep the argument intact.

Keep a pull request focused on one change. If it changes a claim in the blueprint, update `docs/INTENT.md` in the same pull request and add a `CHANGELOG.md` line. If the implementation and the blueprint disagree, the blueprint wins until it is changed.

## Out of scope

- Making courses, levels, progress tracking or exams the default, or the only path, through this library.
- Copying a course plugin's state into this library. Two sources of truth are worse than one.
- Bundling a knowledge base. `materials` points at where a text lives; it does not copy it.
- A compatibility shim across preset ids. A session created under an older preset id is not resumed after upgrading.
- Making a particular viewer or export format a prerequisite for recording a learning event.

## Development

Requirements: Node ≥ 22.13 (`node:sqlite` is unflagged from 22.13) and a DSH installation for the drift check.

```
npm test
```

This runs `test/counts.mjs`: the nine always-on suites (`client-entry`, `contract`, `selfcheck`, `wirecheck`, `actions`, `views`, `migration-v4`, `continuity`, `library`), then a check that the test number in both READMEs matches what actually ran. It also runs `test/standard-drift.mjs` (the preset's plugin list against the installed `standard.patch.yml`; set `DSH_INSTALL_DIR` to the DSH install directory or `app.asar`, otherwise it reports SKIP and is not counted). No dependencies are installed.

`test/fold-fixture.html` is a browser fixture for the client half. It uses the host's real markup: `div[data-chat-flow]`, a `turn-trigger` row, the assistant's fixed reply, a nested process-group row, and a meow no-op negative case. Open it over a local HTTP server from the package root so `../client.js` resolves; the page reports PASS/FAIL and a per-check list.

The optional integration checks are `node test/installed.mjs` and `node test/browser.mjs`. Use Node 24 with `DSH_EXE` set to the desktop executable for the installed-host check. For the browser fixture, set `INQUIRY_BROWSER_DEPS` to a directory containing `node_modules` with React 18, React DOM 18, esbuild and playwright-core. Set `BROWSER_EXE` to Edge or Chrome. Set `INQUIRY_SHOTS` to a local output directory to regenerate `learning-view.png` from synthetic data. Review the image before copying it into `docs/`. Test packaged files from a clean extraction before tagging. Keep private session data outside the release.

## Commit hook

The repository ships `.githooks/pre-commit`. Enable it once per clone with `git config core.hooksPath .githooks`. It rejects new files above 20 KiB and warns for existing files over the limit. The browser-generated `docs/learning-view.png` has a separate 128 KiB limit.

## Language

The preset's own surface — display name, protocol, reflection and consolidation prompts, task-turn replies and tool descriptions — is **Chinese-first**. The READMEs are bilingual. English documentation is welcome; do not translate the preset prompts or protocol into English in a pull request unless the blueprint has first promised an English product surface.

## Privacy

Use synthetic data in issues, tests and screenshots. Never paste a real `learn.db`, `learn.db-wal`, `learn.db-shm`, or a session transcript. The library records the learner's exact words; treating that as public test data is a privacy leak even when the repository is private.

## License

MIT. By contributing, you agree that your contribution is released under the same license.
