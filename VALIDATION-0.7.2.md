# 0.7.2 验证记录

2026-12-18 · Windows · Chromium 143.0.7499.4 · 隔离配置与模拟网页

```powershell
node scripts/verify-extension.cjs
python -X utf8 scripts/verify-browser.py
python -X utf8 scripts/verify-browser.py dist/AI-Ping-Pong-0.7.2-extension.zip
```

- 用 0.7.1 ZIP 在右栏 ChatGPT 末尾加入隐藏空消息，点击「← 完整」可复现「还没有完整的 AI 回答，请等生成结束」。
- 0.7.2 的 18 组离线检查通过。源码和 ZIP 均通过 64 个 ChatGPT 历史对话用例，覆盖 8 种可转发场景和 8 种应暂停场景，每种分别测试两个方向和两种转发模式。
- 两次浏览器回归均通过四平台 48 个中英文模拟互传场景、草稿保护、切换平台、导出及菜单检查。
- 另用 ZIP 从右侧 ChatGPT 向左侧 Gemini 转发模拟的 100 轮历史对话。核对了完整模式的 200 条消息标识及顺序、单条模式只含最后一条回答、目标草稿未被覆盖。
- ZIP 内 25 个文件与源码一致，大小 94,588 字节。SHA-256 为 `19a1a4c0f34501ea6b9f91b0793d62f2f8ad0b7c9e423f764f517f069d8e1f14`。

未连接真实账号、读取原对话或向外部平台发送消息。截图无法确定原页面具体触发了哪种误判。完整转发仅覆盖当前页面已加载的文字，仍受原有长度限制。
