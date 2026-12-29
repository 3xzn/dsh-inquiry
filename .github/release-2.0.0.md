问学 2.0 换用新版问学内核 Inquiry Core。新学习库默认使用 v7，记录协议仍为 0.6。反馈、原文依据与修订历史由内核统一保存。求索模式已适配 DSH 0.4 的进度更新和子代理工具。

**安装**　使用 [dsh-inquiry@2.0.0](https://www.npmjs.com/package/dsh-inquiry/v/2.0.0) 或下方同名 tgz。安装包已包含按 MIT 许可分发的内核运行时，内核仓库暂未公开。GitHub 自动生成的源码归档不含内核运行时。需要 Node.js 24+ 和 DSH 0.4.0-rc.1 至 0.4.x。dsh-Go 原生面板需另装桥接。

**旧库升级**　请先停止写入并备份，按[迁移与回退说明](https://github.com/3xzn/dsh-inquiry/blob/a72bb81f903fcb87238e4a38ee1c69f0f51cf7c8/docs/CORE.md)在副本上迁移 v6。启动不会自动升级。已经写入的 v7 库请勿用旧库覆盖。

Inquiry 2.0 ships the new Inquiry Core runtime and uses schema v7 for new libraries. Use the npm package or attached tarball. Both include the MIT runtime. The Core repository remains private. Back up and migrate existing v6 libraries offline before switching.

[中文说明](https://github.com/3xzn/dsh-inquiry/blob/a72bb81f903fcb87238e4a38ee1c69f0f51cf7c8/README.zh-CN.md) · [English README](https://github.com/3xzn/dsh-inquiry/blob/a72bb81f903fcb87238e4a38ee1c69f0f51cf7c8/README.md) · [dsh-Go](https://github.com/3xzn/dsh-inquiry/blob/a72bb81f903fcb87238e4a38ee1c69f0f51cf7c8/docs/GO.md)
