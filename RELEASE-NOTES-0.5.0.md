# AI Ping Pong 0.5.0

Date / 日期：2026-12-06。Current mainline is the Chrome / Edge extension (`extension/`). See [README.md](README.md) (English) or [README.zh-CN.md](README.zh-CN.md) (简体中文). This release note covers extension source changes and does not represent a Web Store listing or a new Windows `.exe`.

## Highlights / 主要更新

- **Full English & Chinese Bilingual Support (English default outside Chinese systems)** / **中英文完整双语（非中文系统默认英语）**：
  - Automatically displays English unless the browser/system locale starts with `zh`; adds a 3-mode segmented switcher (**`Auto | 中文 | EN`** / **`跟随系统 | 中文 | EN`**) in the top-right Settings & Help click popover and on the Export Preview toolbar, synced in real time across tabs.
  - Localizes Chrome extension metadata (`name`, `description`, toolbar tooltip, shortcut description) via `_locales/en` (`default_locale`), `_locales/zh_CN`, and `_locales/zh_TW`.
- **Bilingual Relay Prompts & Transcript Labels** / **互传引导语与角色标签双语化**：
  - Single-reply and full-transcript relay instructions, `---TRANSCRIPT---` / `---对话记录---` headers, `User:` / `Assistant:` vs `用户：` / `AI：` role prefixes, trimmed-length notices, and `Doubao` / `豆包` labels all follow the active language.
  - Export deduplication / relay folding recognizes both English and Chinese prompt templates seamlessly, even if language is toggled mid-session.
- **Bilingual Export Preview & Word-Aware English Canvas Wrapping** / **导出预览与 PNG 长图双语及英文按词折行**：
  - Preview UI, Canvas PNG rendering (headers, badges, quotes, footer, filename), and toasts follow the active language.
  - Canvas `wrapLines` now wraps English at word boundaries (falling back to character breaks only for overlong single tokens like URLs) while preserving per-character wrapping for Chinese.
- **Bilingual Repository Docs** / **仓库双语文档**：
  - Added English primary [README.md](README.md) paired with [README.zh-CN.md](README.zh-CN.md).

## Upgrade Reminder / 升级提醒

Save unsent drafts and exports before updating files in your unpacked extension folder, click **Reload** in `chrome://extensions/`, and refresh the split workspace tab (`v0.5.0` appears in the Settings & Help popover).

## Known Limitations & Validation / 已知限制与验证

- Static syntax checks and 14 offline simulated checks passed (`node scripts/verify-extension.cjs`). No live sign-in, external AI messaging, or cross-OS regression was run for this release.
- See [KNOWN-ISSUES.md](KNOWN-ISSUES.md) and [VALIDATION-0.5.0.md](VALIDATION-0.5.0.md).
