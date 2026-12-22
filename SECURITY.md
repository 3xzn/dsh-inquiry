# Security

中文摘要：学习库是本机 SQLite，不加密；插件本身不出网，但会话会发给 DSH 配置的模型提供方；删除不可逆；漏洞请走私密渠道，不要贴真实学习库或会话原文。

## Scope

问学 is a DeepSeek Harness (DSH) plugin. The preset writes a local SQLite library. The host exposes read tools in all modes and routes for the client. The client renders feedback, views and folded task turns. The plugin includes no telemetry.

## Data and privacy

- The library is `$DSH_HOME/storages/dsh-inquiry/learn.db` (SQLite, WAL mode, `user_version = 6`). It records learning events, understanding lines, addressable grounds, a learner portrait, method cases, materials and session bookkeeping, including saved quotations, answer records and message identifiers. The source endpoint resolves visible message text from DSH session history on demand.
- It is **not encrypted**. Anyone with file-system access to the library directory, its backups, or the machine account can read it. Protect the library and its backups with OS file permissions.
- The graph and source endpoints share the DSH origin. Other plugins on that origin may have access. An owner check runs when the host supplies a peer. A desktop resource request can arrive without a peer. Install only trusted plugins and keep the host private.
- Client requests use the DSH host origin. Recalled context and reflection tasks may send stored content through DSH. The conversation still goes to the model provider configured in DSH, under that provider's retention policy. DSH credentials are managed by DSH, not by this plugin.
- Deleting the directory erases the learning memory irreversibly; the plugin recreates an empty one on next use. `inquiry_forget` deletes one record and reports the id and any references it cleared. Some deletions are blocked to preserve references and revision history.
- The library runs in WAL mode. Back up the whole directory, including `-wal` and `-shm`; copying `learn.db` alone can lose recent writes.
- All workspaces share one library by default. A request to skip recording is an instruction to the agent. For sensitive material, consider the host conversation history, provider retention, database backups and exported notes independently.
- Feedback history lives in `line_feedback`. Withdrawing a verdict retains its history. Removing a line clears that history from the active library. Exported notes and backups remain separate copies.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on this repository. If it is not enabled, open an issue titled `security contact request` **without details** and wait for a private channel.

Do not include a real learning library, `-wal`/`-shm` files, a session transcript, or personal data in a public issue. A minimal reproduction with synthetic data is enough.

## Supported versions

Security fixes target the latest 1.x release.
