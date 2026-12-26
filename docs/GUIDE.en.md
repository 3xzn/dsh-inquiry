# Using Inquiry in DeepSeek Harness

[Overview](../README.md) · [Data and behavior](DETAIL.en.md) · [中文](GUIDE.md)

In any mode, try asking “Check the Inquiry manual. How can I find the original reply behind an explanation? Could I explore related questions on a clickable map?” With `inquiry_help` the agent can consult the [manual](AGENT.en.md) and [guide to ecosystem projects](COMPANIONS.en.md) without opening your library.

## Your first conversation

1. In DeepSeek Harness (DSH), open **Plugins → Add plugin**. Enter `github:3xzn/dsh-inquiry` and choose **Install**. For a local copy, enter the absolute path to the cloned directory.
2. Choose **Enable now** or restart DSH when prompted. Start a new session in **求索模式 · Inquiry**. The preset has one shared bilingual name. Older installations may still display **求索模式**.
3. Start with something that matters to you. In a second session, try picking up from the same question.

If you prefer an agent to install it, send this in Standard mode.

> Use plugin_manager install_bundle with target github:3xzn/dsh-inquiry. Check whether Inquiry is enabled and tell me whether DSH needs a restart.

For a first test, try this pair of messages in two sessions.

> I hear a slow pulse when two strings are nearly in tune. Let me try to explain it. If I get stuck, give me one hint. Save the point where I get stuck.

> Can we pick up where we left off with tuning? Show me what I tried before the hint. Let me decide whether to go into wave interference.

Check the explanation against your own recollection. If the agent guessed wrong, give it an exact phrase or ask it to look up the original. To try another approach, say “Start fresh. Explain it directly this time.” Starting fresh suppresses matching resume suggestions. Your portrait and language preferences can still apply.

Try “Something feels off, but I can’t phrase it. Help me find the question.” In Learning view expand **Put it in my words** on an inferred question. Edit the draft and copy it into chat. See [question coaching](PRACTICE.en.md).

Try “Map my tuning questions. Which explanations rely on the same premise? What would change if it failed?” The agent can use `inquiry_review` across modes. See [review methods](PRACTICE.en.md).

## Installation troubleshooting · Missing local archive

If the first fatal error is `ENOENT … stat … dsh-orb-0.0.0.tgz` and the direct dependency belongs to `profiles\desktop`, the installer cannot find an existing desktop dependency. Inquiry declares only a peer on `@deepseek-ai/dsh-llm`. Changing the Inquiry download location can still hit the same error.

These read-only PowerShell checks report file existence and locations of references. Adjust the paths to your log and DSH home.

```powershell
$profileDir = Join-Path $HOME '.dsh\profiles\desktop'
Test-Path -LiteralPath 'E:\dsh-orb-cordis\dsh-orb-0.0.0.tgz' -PathType Leaf
foreach ($file in 'package.json','pnpm-lock.yaml') {
    $path = Join-Path $profileDir $file
    if (Test-Path -LiteralPath $path) {
        Select-String -LiteralPath $path -SimpleMatch 'dsh-orb' |
            Select-Object Path, LineNumber
    }
}
```

1. Check the drive. If keeping that plugin, restore the same trusted archive at its expected path or repair the reference through its installer. Do not substitute a renamed package.
2. If retiring it, back up the profile and plugin data first, then uninstall that plugin through DSH. Disabling it can leave the dependency in place. If uninstalling is blocked too, ask its maintainer to repair the reference. Preserve the profile, learning data and lockfile.
3. Retry `github:3xzn/dsh-inquiry`. Recheck the first remaining error. If downloads still fail, investigate GitHub connectivity, proxy and certificate configuration separately. The `store-dir` warning, upgrade notice and subsequent `UND_ERR_DESTROYED` do not explain a missing local archive. Keep certificate verification enabled.
4. Enable Inquiry, start a session and ask “Use inquiry_help to show how to revisit just one unclear part of a reply.” Check the preset and Learning view too.

## Language

The sidebar and learning view follow the DSH interface language. Change it under DSH’s general settings. A language change keeps the current search and filters. DSH may cache the sidebar label until the page reloads.

The host reads its language when the plugin loads. Restart DSH after a language change to refresh the teaching protocol, tool definitions, task prompts and generated notes. An explicit `locale` of `en` or `zh` on the host and preset takes precedence over the `DSH_INQUIRY_LOCALE` environment variable, then DSH’s language preference, then the host system locale. If the browser and host use different system languages, select a language explicitly in DSH. Other interface languages fall back to English.

You can ask for a different language in conversation. For example, “Explain this in Spanish and keep the English names of the operations.” A saved language preference concerns replies. It leaves interface controls, quotes, topic names and previous records intact. Searching for an English term does not translate stored text.

## Find the exact step

Open **Learning view** in the sidebar. Use **Refresh** after new records are written.

| What you want | Where to look |
| --- | --- |
| The question you remember by a few words | Enter space-separated words in search. All must match. It searches the library’s excerpts and structured fields. |
| One topic across many sessions | Search **Tags**. Add a second tag to require both. A ⁺ marks an inferred tag. Remove one with its × button. |
| One conversation or curated group | Search **Scope** by topic or session ID, or choose a question set when available. |
| A compact overview | **Map** counts each item under one primary tag. The other grouping options are disabled while they would give the same result. |
| Competing explanations | Select **Index** and group by **Topic**. Expand the entry. **Argument** shows how the grounds support each result. |
| What happened before a hint | Choose **Origins**, then **Show original exchange**. Check the match label before relying on a quotation. |
| A comparison of premises | Select **Grounds** under **Show only**. Add **Question**, **Reasoning** or **Result** as needed. Choosing a view clears that selection. |
| A gap to work on | Use **To revisit**. Select an object to narrow the results further. Clear the temporary filters when finished. |

**Endorse** and **Disagree** concern a reply. **Understanding** opens separate feedback for explanations linked to questions you asked. Click your choice again to withdraw it. When a message lacks a reliable link, look up the record in Learning view.

## Memory, cost and maintenance

Ask what the agent recorded about a teaching approach and under what conditions it helped. Correct outdated judgments. Ask the agent to save a question set and export a Markdown note if you want to keep a snapshot. Removing a set leaves the questions in place.

The host and preset must point to the same `homeDir`. It defaults to `$DSH_HOME/storages/dsh-inquiry/`. The following settings belong to the preset.

| Setting | Default | Effect |
| --- | --- | --- |
| `reflect` | `true` | Fill gaps after substantive turns |
| `reflectEveryTurns` | `2` | Turns before a reflection can run |
| `reflectCooldownMs` | `60000` | Minimum interval between reflections |
| `dream` | `true` | Review the portrait and teaching cases while idle |
| `dreamIdleMs` | `10800000` | Three hours of inactivity before review |
| `avoidPeakHours` | `true` | Postpone automatic review during peak hours |

Both tasks use extra model calls. Set `reflect` and `dream` to `false` to disable automatic calls. In an idle main session, run `/inquiry-reflect` or `/inquiry-dream` manually with an optional focus. Expand the folded turn to inspect it.

## Upgrade and recovery

Close DSH. Back up the plugin and the entire learning directory outside the repository, including `learn.db`, any `-wal` and `-shm` files, snapshots and notes. For a DSH-managed copy, uninstall the old version in Plugins and install again. For a development link, update the linked checkout. Restart DSH and check an existing question, its feedback and a cross-disciplinary search. Version 1.3 keeps schema 6.

For rollback, save the newer directory separately, then restore the older plugin and its matching backup together. Mixing SQLite sidecars from different snapshots can corrupt the restored data. Changes after the backup remain only in the newer copy.

The local library is plaintext and shared across workspaces. Other modes and trusted same-origin plugins can read learning data. Context sent to a model may reach its provider. Read [Security and privacy](../SECURITY.md) before saving or sharing sensitive material.
