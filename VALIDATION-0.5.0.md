# 0.5.0 检查记录

日期：2026-12-06。环境：Windows / PowerShell，Node.js 24.13.1。检查对象为本仓库浏览器扩展源码（`extension/`）与配套文档。

## 已执行并通过

```powershell
node --check extension/i18n.js
node --check extension/background.js
node --check extension/content-script.js
node --check extension/panel.js
node --check extension/export.js
node scripts/verify-extension.cjs
```

5 个扩展脚本的 `node --check` 全部通过；离线脚本输出 **14 组检查通过**：

1. 5 个扩展 JavaScript 脚本语法解析。
2. `manifest.json`、`package.json`、`package-lock.json` 两处版本与 `panel.html` 版本号一致（`0.5.0`）。
3. `manifest.json` 设 `default_locale: "en"`，所有 `__MSG_*__` 键在 `_locales/en`、`_locales/zh_CN`、`_locales/zh_TW` 中均存在；引用资源存在，响应头规则 ID 唯一且限定 `sub_frame`，权限不变。
4. `panel.html`、`export.html` 的本地脚本、样式和图标引用均存在。
5. `i18n.js` 默认语言解析验证：`zh` / `zh-CN` / `zh-TW` / `zh-HK` / `zh_SG` 匹配 `zh`，非中文语言（`en` / `en-US` / `ja` / `ko` / `fr-FR` / 空字符串等）全部匹配 `en`；手动切换覆盖系统语言；中英文词典键完全一致；`doubao` 标签双语切换正常。
6. 模拟 HTML 表格提取保留表头与行列并压缩单元格空白。
7. ChatGPT 模拟 DOM：英/中文单条与完整提取（`User:` / `Assistant:` 与 `用户：` / `AI：`）。
8. Gemini 模拟 DOM：同上。
9. 豆包模拟 DOM：同上。
10. DeepSeek 模拟 DOM：同上。
11. 草稿保护、`NOINPUT` 及英/中文单条与完整互传引导语验证。
12. 四平台导出合并保留全部平台与可用时间戳。
13. 转发折叠同时识别英文单条、英文完整与中文完整三种引导语并保留来源引用。
14. 导出预览去空行、表格块、平台筛选，以及 Canvas `wrapLines` 英文按单词折行、超长 URL 防溢出折行。

另执行本地文档链接校验与暂存区路径/凭据启发式扫描，排除 `node_modules/`、`dist/`、`user-data/` 和 `extension/_metadata/`。

## 检查不覆盖的范围

- 真实 Chrome / Edge 浏览器中加载 `_locales` 与工作台顶栏、设置浮层的实际像素排版及窄屏表现。
- 四家 AI 网站最新线上 DOM、真实账号登录、验证码及真实互传发送测试。
- 浏览器实际 Canvas 渲染与字体度量、PNG 剪贴板写入、PDF 打印分页与跨操作系统（macOS / Linux）回归。

遗留限制见 [KNOWN-ISSUES.md](KNOWN-ISSUES.md)。
