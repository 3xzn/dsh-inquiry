# Inquiry in dsh-Go

[中文](GO.md) · [Guide](GUIDE.en.md)

Where GitHub installation is supported, install `github:3xzn/dsh-inquiry` on the DSH engine that runs the conversation. Enable it, restart the engine if prompted and select **Inquiry** in a new session. To continue a desktop lesson, connect to that host. A local phone engine has its own library. Avoid syncing open SQLite files. Other agent engines do not load DSH presets.

Alternatively, use `dsh plugin --profile web add /absolute/path/to/dsh-inquiry` from the local engine terminal on supported systems such as Android. Keep the full package at that location. For SSH, run on the host and select the actual profile. The upstream [host matrix](https://github.com/ccch1mneyyy/dsh-Go/blob/6887ed0eb319a85e6316b33834aa3fe3e88939b0/docs/plugins/en/hosts.md) excludes local third-party installation on HarmonyOS. Connect to a configured host instead. On-device iOS installation is unverified.

1. With a compatible bridge, open **Inquiry** near the composer, in the session or under Features. Choose pending or recent work, this conversation or all. Lists show up to ten entries. Clients advertising form and text input support also get keyword search.
2. Select a record to inspect its status, grounds and remaining issues. Continue inserts an editable draft. Check the excerpts before sending, especially across sessions. Try “Let me retry first. Give one hint only if I get stuck.”
3. Use Learning view in full DSH Web for original replies and longer lists. On narrow screens tap **Rate** or the count (e.g. 2/3) to open the feedback sheet.

## Give feedback in the native app

- Open **Inquiry · Review** from an AI reply's menu. Tap **Understood** or **Unclear** on each explanation. There are four per page. If only the second step is unclear, mark just that step.
- **Endorse / Disagree** rates the whole reply independently. Tap a checked option again to undo it. If another client made a change, check the refreshed state before retrying.
- If the menu is missing or opens the general panel, use **Inquiry → Recent** and select the explanation. Each eligible explanation needs an explicit learner question linked to a saved answer. Retry after reflection finishes. Inferred questions and superseded explanations are excluded.
- When the native strip or panel is subscribed to this session, Inquiry prompts the agent to offer a walkthrough after answering, once per host library. If a desktop and phone share the same chat, the sender's device is ambiguous. **Ask for a walkthrough** in the panel also prepares a draft you can send anytime.

A local DSH engine needs the `dshGo` bridge service for native slots. SSH needs a compatible bridge on the remote host and reachable routes. Use conversation tools over DSH Remote relay. Full Web availability depends on the host and transport. No new network service is required.

Keep `homeDir` identical on `inquiry-memory-host`, `inquiry-memory-go` and the preset's `inquiry-memory`. Browsing uses an existing schema 6 library read-only. Tapping a feedback choice opens a short-lived writer with no initialization or migrations. Back up and upgrade older libraries in Inquiry mode. The strip checks for changes about every 20 seconds while subscribed. Filters reset on restart and can be shared by clients in the same session. They do not isolate permissions.

Targets [dsh-Go 2.3.0 native slots](https://github.com/ccch1mneyyy/dsh-Go/tree/6887ed0eb319a85e6316b33834aa3fe3e88939b0/docs/plugins/en). `node test/go.mjs` checks manifest, layouts, scope, forms, languages and drafts against a simulated bridge and temporary library.

## Physical device check

- 2026-12-23: the panel and status strip work on Android 13 with dsh-Go 2.3.0.
- 2026-12-29: 1.7.0-rc.1 passed the upstream 2.3.0 native bridge checks on Windows, including first open, reply and line feedback, undo, stale controls and session mismatch. No phone was attached for this run. Native onboarding and feedback still need a device check.

### 2026-12-29 · Android 13 / dsh-Go 2.3.3

On an OPPO PHJ110, Relay connected to Windows NEXT (DSH 0.3.0-rc.3) and allowed selecting Inquiry. Native panels used a separate USB and SSH connection to an isolated Beta Web host (DSH 0.4.0-alpha.1, private Inquiry 1.8.0-rc.1.dsh04alpha1, upstream bridge 0.5.0 at 8d197d8). Anonymous manifest and view requests returned 401, authenticated requests returned 200. The forwarding-only SSH endpoint did not support the separate Agent engine probe.

Marking a synthetic line as not understood changed its v7 status from confirmed to rejected. The answer stayed accepted. The pending count went from zero to one. Reopening from the strip, copying and drafting a follow-up worked. No message was sent. All four bridge and live tests passed. The temporary services were stopped. Daily library access from the phone, persistent remote panels and cloud replies remain untested.
