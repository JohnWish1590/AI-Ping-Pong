# AI Ping Pong 0.6.0

[English guide](README.md) · [中文说明](README.zh-CN.md) · [Validation](VALIDATION-0.6.0.md)

## Browser extension

Load the extracted folder containing `manifest.json` in Chrome or Edge 128+. Save drafts before reloading an existing installation. The standalone extension ZIP contains the extension and license. The legacy Electron executable is unchanged.

- Relay checks for an unfinished answer, a switched conversation, an existing draft and incomplete insertion. You still send manually. Full transfers let you decide whether to omit known duplicates.
- Choose background conversations explicitly. A delayed reply triggers a targeted recheck. Preview edits are saved per export. Filtered or excluded source snippets no longer appear in the exported reply badges.
- Wide PNG tables, code indentation and inline images get separate handling. Check the per-pane capture summary for missing images.
- The toolbar adapts to narrow windows. The divider supports dragging and keyboard control. Settings includes local cleanup.
- Embedding rules are scoped to workspace tabs and the extension initiator. Some embedded pages may still rely on relaxed CSP headers. Review [known issues](KNOWN-ISSUES.md) before use.

## 浏览器扩展

升级前请保存草稿和重要导出。原目录加载的扩展可在管理页重新加载后刷新工作台，打开齿轮检查 v0.6.0。独立包请先解压，再选择直接包含 `manifest.json` 的文件夹。无需安装 Electron。

- 互传核对最新回答和目标草稿。只填不发，嵌套全文可选省略。
- 导出前选择后台会话，预览按份保存。取消保留、筛选与引用范围一致。注意核对自拟标题和原文中的引述。
- 宽表、代码、图片和迟到回答分别处理，状态按栏展示。窄窗口的次要工具移入设置。
- 嵌入权限限定在工作台，增加本地记录清理。新旧版本差异及限制见 [更新日志](CHANGELOG.md) 和 [已知问题](KNOWN-ISSUES.md)。

本次只在隔离浏览器验证模拟页面。真实网站的登录、输入框内部状态和消息提交仍需单独验收。
