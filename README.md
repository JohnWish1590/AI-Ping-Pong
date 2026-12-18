# AI Ping Pong

**English** | [简体中文](README.zh-CN.md) | [Live Showcase & Interactive Animation](https://johnwish1590.github.io/AI-Ping-Pong/) | [v0.7.3 Release](https://github.com/JohnWish1590/AI-Ping-Pong/releases/tag/v0.7.3)

Use two AI web apps side by side inside a single Chrome / Edge tab, relay either the latest reply or the full loaded conversation into the other pane's input box with one click, and export multi-AI roundtable transcripts as PNG or PDF.

[![AI Ping Pong Interactive Showcase](docs/promo/en-nightfall-menu.png)](https://johnwish1590.github.io/AI-Ping-Pong/)

> **[Watch the 24s interactive bilingual animation & explore all three themes →](https://johnwish1590.github.io/AI-Ping-Pong/)** (also available as a [standalone fullscreen player](https://johnwish1590.github.io/AI-Ping-Pong/promo/)).

## Recommended: Chrome / Edge Extension (v0.7.3)

The extension runs inside your regular Chrome / Edge browser profile and reuses your existing website sessions (user feedback confirmed Gemini sign-in works after signing into Gemini in a normal browser tab; availability still depends on account security checks, browser settings, network, and future website changes). No Node.js, Electron, API keys, or external backend required. Verified on Windows; macOS/Linux have not been regression-tested in this release.

### Installation

Use Chromium 128 or later. Download **`AI-Ping-Pong-0.7.3-extension.zip`** from the [v0.7.3 GitHub Release](https://github.com/JohnWish1590/AI-Ping-Pong/releases/tag/v0.7.3), extract it to a permanent folder, and load the folder containing `manifest.json`. The ChatGPT history fix requires v0.7.3 or later. For a source checkout, follow the steps below. Save drafts and important exports before upgrading.

1. Click **Code → Download ZIP** on this repository, extract it to a permanent folder, and locate the `extension` folder.
2. Open `chrome://extensions/` in Chrome (or `edge://extensions/` in Edge).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `extension` folder.
5. Click the **AI Ping Pong** toolbar icon (or press `Alt + Shift + P`) to open the split workspace tab.

Before first use, sign in to the AI websites you need in regular browser tabs, then reload the panes in the workspace. If `Alt + Shift + P` conflicts with another shortcut, adjust it in Chrome's extension shortcuts page. Historical `.exe` files under GitHub Releases belong to the legacy Electron desktop build and **do not include current extension features**.

Save any unsent drafts and exports first, update the files in your existing folder, click **Reload** on the extensions page, and refresh the split workspace tab (`v0.7.3` should appear in the Settings & Help popover). Refreshing the workspace clears cached background panes and the in-session relay log.

### Choose your workspace

Open **Settings & Help → Appearance** in either the workspace or the export preview. The extension remembers your choice on this device and updates open tabs without reloading the AI pages.

- **Porcelain** puts the relay controls in a light toolbar and the export controls on the right.
- **Nightfall** is the default. It pairs a dark toolbar with white panes and a left-hand export sidebar.
- **Ink & Paper** puts the controls between the two panes. Drag the small handle between the button pairs to resize. Export previews use a serif heading and a paper-style layout.

| Nightfall | Porcelain | Ink & Paper |
| :---: | :---: | :---: |
| ![Nightfall](docs/promo/en-nightfall-menu.png) | ![Porcelain](docs/promo/en-porcelain-menu.png) | ![Ink & Paper](docs/promo/en-ink-menu.png) |

Both platform menus follow the workspace style. Click the platform name to see all four services. A check marks the current choice. Use ↑ / ↓ to browse, Home / End to jump, Enter or Space to confirm, and Esc to cancel. Browsing the list leaves your chats and drafts in place. The menus respect your device's reduced motion setting.

The new paddle and speech bubble icon identifies **AI Ping Pong** in both languages. The browser controls the name in its extensions manager. Choose the interface language separately inside the extension.

### Features

- **English and Chinese**:
  - **English by default** on all non-Chinese browser interfaces; automatically switches to Chinese only on Chinese browser locales (`zh*`).
  - **3-mode language switcher** (**`Auto | 中文 | EN`**) inside the top-right **Settings & Help** popover (and in Export Preview settings), synced in real time across workspace and export preview tabs.
  - Switches the entire UI, toast notifications, platform labels (`Doubao` / `豆包`), **left/right relay prompt templates**, full-transcript role prefixes (`User:` / `Assistant:` vs `用户：` / `AI：`), trimmed-length notices, Export Preview cards, PNG long-image canvas, and default download filenames.
  - Chrome extension metadata (`name`, `description`, toolbar tooltip, shortcut description) is localized via `_locales/en`, `_locales/zh_CN`, and `_locales/zh_TW`.
- **Mix & Match Four AI Platforms**: Independent left/right dropdowns for **ChatGPT, Gemini, Doubao, and DeepSeek**, preserving created panes as you switch platforms within the same workspace session. (Selections choose the website platform; specific underlying models are controlled inside each site.)
- **Four-Way Equal Relay**:
  - `← Last` / `Last →`: Extracts only the latest AI reply from one side and inserts it into the other side's input box.
  - `← Full` / `Full →`: Extracts the currently loaded conversation transcript and inserts it into the other side's input box.
  - To relay a ChatGPT conversation started in a regular tab, open it from the ChatGPT sidebar in the workspace. Once the text loads, use Last or Full without sending a new message.
  - **Draft-only (never auto-sends)**: You always review and press Enter manually. If the target input already contains text, insertion stops to prevent overwriting your draft.
- **Workspace tools**:
  - Per-pane **sidebar toggle** buttons, **reload (`↻`)**, and **open in new tab (`↗`)**;
  - Three-step page zoom (**`A` / `A` / `A`** for 78% / 88% / 100%, saved automatically; scales entire embedded pages and responsive layouts);
  - **Export** button to merge multi-AI conversations into a single roundtable timeline;
  - Draggable center divider (double-click to reset 50/50).

Single-reply relay does not clear existing context in the target thread; relaying transfers text only (no images or attachments). Website-owned UI language inside each embedded site remains controlled by that site.

An empty or pending reply stops the relay. The extension reads back the draft and warns on mismatches without automatically retrying. Transfers above 120,000 characters require confirmation. Full mode offers to skip previously inserted blocks matched in this workspace. Cancel that prompt to keep the original text. On narrow screens, use Settings for zoom, refresh and open in tab. Focus the divider and use the arrow keys or Home to resize or reset. Reload checks for existing text first.

### Export Preview & Long PNG / PDF

- If you switched platforms, choose which conversations to include. Only the two visible panes start selected. Recent, empty or unfinished captures get one automatic recheck after about one second. You can retry an affected pane separately.
- Each card identifies its side, provider and time source. The order combines page sequence, references and available timestamps. A matched forward can become a reply badge. Added questions remain in the timeline.
- Filter by provider, jump to its latest kept reply, or return to All to reorder. Preview, Copy PNG, Save PNG and Print to PDF use only kept items in the current filter. References outside that selection are suppressed. Review your own title and quotations inside the answers before sharing.
- Use the speaker and layout controls beside the transcript or above it in narrow windows. The light/dark paper setting is independent of Appearance. Use Settings & Help to change the language and workspace style. Native tables keep their rows and columns. Code blocks retain indentation. For very long discussions, use Print to PDF.

## Data, Permissions & Limitations

- Provider sessions, account restrictions and quotas still apply. The extension has no upload service or analytics. Remote images are requested from their hosts. A website can see and may save text in its composer before you send it.
- [Session rules](extension/rules/frame-rules.json) apply only to extension-initiated subframes of listed HTTPS hosts in workspace tabs. They remove X-Frame-Options and, when frame-ancestors matches, the whole CSP header. This may relax other policies in that header. Report-only headers are left intact. Panes receive no extra clipboard or microphone delegation.
- Preferences, up to 600 hashed time entries and up to five recent previews with their edits are stored locally. Drafts may include text and images. New previews over 24 hours old are pruned at startup, when opening the workspace or saving a draft. A legacy preview remains until cleared. Settings → Clear local discussions removes local previews, observation times and the relay cache, leaving provider histories and downloaded files intact.
- Read [known issues](KNOWN-ISSUES.md), [changes](CHANGELOG.md), [release notes](RELEASE-NOTES-0.7.3.md) and [validation](VALIDATION-0.7.3.md). This update was tested with simulated sites in isolated Chromium. Real sign-in and live sending were not repeated.

## Legacy Desktop Build (Electron) & Offline Checks

Early Electron desktop files (`main.js` / `index.html`) remain in the repository root for historical reference, but Google blocks sign-in inside embedded Electron/WebView contexts; the browser extension in `extension/` is the active mainline. `npm start` and `npm run build:portable` target only the legacy desktop app and do not package `extension/`.

The extension uses plain HTML/CSS/JS with no build step. If Node.js is installed, you can run offline configuration and simulated logic checks without `npm install` or external accounts:

```bash
node scripts/verify-extension.cjs
```

## Credits & License

The legacy desktop prototype was adapted from [mananmaroo/ai-bridge](https://github.com/mananmaroo/ai-bridge) and retains the original [MIT License](LICENSE). Research on browser split-pane embedding referenced [Panelize](https://github.com/Manho/Panelize). This project is not affiliated with OpenAI, Google, ByteDance, or DeepSeek.
