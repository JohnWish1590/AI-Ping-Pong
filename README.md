# AI Ping Pong

**English** | [简体中文](README.zh-CN.md)

Use two AI web apps side by side inside a single Chrome / Edge tab, relay either the latest reply or the full loaded conversation into the other pane's input box with one click, and export multi-AI roundtable transcripts as PNG or PDF.

## Recommended: Chrome / Edge Extension (v0.5.0)

The extension runs inside your regular Chrome / Edge browser profile and reuses your existing website sessions (user feedback confirmed Gemini sign-in works after signing into Gemini in a normal browser tab; availability still depends on account security checks, browser settings, network, and future website changes). No Node.js, Electron, API keys, or external backend required. Verified on Windows; macOS/Linux have not been regression-tested in this release.

### Installation

1. Click **Code → Download ZIP** on this repository, extract it to a permanent folder, and locate the `extension` folder.
2. Open `chrome://extensions/` in Chrome (or `edge://extensions/` in Edge).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `extension` folder.
5. Click the **AI Ping Pong** toolbar icon (or press `Alt + Shift + P`) to open the split workspace tab.

Before first use, sign in to the AI websites you need in regular browser tabs, then reload the panes in the workspace. If `Alt + Shift + P` conflicts with another shortcut, adjust it in Chrome's extension shortcuts page. Historical `.exe` files under GitHub Releases belong to the legacy Electron desktop build and **do not include 0.4.x / 0.5.x extension features**.

When updating: save any unsent drafts and exports first, update the files in your existing folder, click **Reload** on the extensions page, and refresh the split workspace tab (`v0.5.0` should appear in the Settings & Help popover). Refreshing the workspace clears cached background panes and the in-session relay log.

### Features

- **Full English & Chinese Bilingual Support (v0.5.0)**:
  - **English by default** on all non-Chinese browsers/systems; automatically switches to Chinese only on Chinese system locales (`zh*`).
  - **3-mode language switcher** (**`Auto | 中文 | EN`**) inside the top-right **Settings & Help** popover (and on the Export Preview toolbar), synced in real time across workspace and export preview tabs.
  - Switches the entire UI, toast notifications, platform labels (`Doubao` / `豆包`), **left/right relay prompt templates**, full-transcript role prefixes (`User:` / `Assistant:` vs `用户：` / `AI：`), trimmed-length notices, Export Preview cards, PNG long-image canvas, and default download filenames.
  - Chrome extension metadata (`name`, `description`, toolbar tooltip, shortcut description) is localized via `_locales/en`, `_locales/zh_CN`, and `_locales/zh_TW`.
- **Mix & Match Four AI Platforms**: Independent left/right dropdowns for **ChatGPT, Gemini, Doubao, and DeepSeek**, preserving created panes as you switch platforms within the same workspace session. (Selections choose the website platform; specific underlying models are controlled inside each site.)
- **Four-Way Equal Relay**:
  - `← Last` / `Last →`: Extracts only the latest AI reply from one side and inserts it into the other side's input box.
  - `← Full` / `Full →`: Extracts the currently loaded conversation transcript and inserts it into the other side's input box.
  - **Draft-only (never auto-sends)**: You always review and press Enter manually. If the target input already contains text, insertion stops to prevent overwriting your draft.
- **Compact 44px Single-Row Top Bar**:
  - Per-pane **sidebar toggle** buttons, **reload (`↻`)**, and **open in new tab (`↗`)**;
  - Three-step page zoom (**`A` / `A` / `A`** for 78% / 88% / 100%, saved automatically; scales entire embedded pages and responsive layouts);
  - **Export** button to merge multi-AI conversations into a single roundtable timeline;
  - Draggable center divider (double-click to reset 50/50).

Single-reply relay does not clear existing context in the target thread; relaying transfers text only (no images or attachments). Website-owned UI language inside each embedded site remains controlled by that site.

### Export Preview & Long PNG / PDF

- Collects currently created panes in the workspace (including panes hidden after switching platforms); does not read your full account history or recover panes closed before a refresh.
- Labels each turn by platform (`Me · To <Platform>` for your prompts) and automatically folds detected cross-pane forwards (recognizing both English and Chinese relay templates) into lightweight reply badges. Because heuristic matching can misclassify edge cases, you can toggle **Keep**, reorder cards (`↑` / `↓`), or edit the title before exporting.
- Preserves standard HTML tables as bordered tables across Preview, Print-to-PDF, and 2x PNG long images, with a **Compact** toggle (on by default) to remove excess blank lines and **word-aware English line wrapping** on PNG canvas.
- Interactive platform pills at the top let you filter to a single AI's replies or click `↓` to jump to its latest kept reply. PNG and PDF exports follow your current filter and Keep settings.
- Supports **Copy PNG** (paste anywhere via `Ctrl+V` / `Cmd+V`), **Save PNG**, and browser **Export PDF** (Save as PDF via Print dialog) in Light or Dark card themes.

During capture, if a pane appears to be streaming or a visible pane returns empty, the extension waits ~1.2s and retries once automatically. Message timestamps reflect the **local observation time** when the extension saw a message appear, not server-side timestamps. See [KNOWN-ISSUES.md](KNOWN-ISSUES.md) for full caveats and troubleshooting.

## Data, Permissions & Limitations

- Uses each AI provider's official web interface directly—no API keys needed. Account access, regional availability, and usage limits are governed by each provider.
- The extension has no custom upload backend or analytics and does not read passwords or site cookies directly. Web traffic, prompts sent to AIs, and remote image fetches go to the respective websites/image hosts.
- To display websites side by side in iframes, `declarativeNetRequest` strips `X-Frame-Options`, `Content-Security-Policy`, and `Content-Security-Policy-Report-Only` on `sub_frame` requests matching the four supported AI domains (see [extension/rules/frame-rules.json](extension/rules/frame-rules.json)). This applies to matching subframes beyond this extension's own panes and relaxes those sites' subframe security headers; top-level tabs and other domains are untouched.
- `chrome.storage.local` stores platform selections, zoom scale, language preference (`auto` / `zh` / `en`), the latest export draft (which may contain conversation text and images), and a local message-observation timestamp index (keys include platform, role, and normalized message prefix). Uninstalling the extension removes its local storage without deleting website histories or downloaded files.
- Full-transcript relay reads only messages currently loaded in the page DOM and trims beyond 120,000 characters (keeping the newest portion).
- Frontend updates on any of the four AI websites may require selector updates for sidebar toggles, extraction, or input insertion.

See [KNOWN-ISSUES.md](KNOWN-ISSUES.md), [CHANGELOG.md](CHANGELOG.md), [RELEASE-NOTES-0.5.0.md](RELEASE-NOTES-0.5.0.md), and [VALIDATION-0.5.0.md](VALIDATION-0.5.0.md) for details.

## Legacy Desktop Build (Electron) & Offline Checks

Early Electron desktop files (`main.js` / `index.html`) remain in the repository root for historical reference, but Google blocks sign-in inside embedded Electron/WebView contexts; the browser extension in `extension/` is the active mainline. `npm start` and `npm run build:portable` target only the legacy desktop app and do not package `extension/`.

The extension uses plain HTML/CSS/JS with no build step. If Node.js is installed, you can run offline configuration and simulated logic checks without `npm install` or external accounts:

```bash
node scripts/verify-extension.cjs
```

## Credits & License

The legacy desktop prototype was adapted from [mananmaroo/ai-bridge](https://github.com/mananmaroo/ai-bridge) and retains the original [MIT License](LICENSE). Research on browser split-pane embedding referenced [Panelize](https://github.com/Manho/Panelize). This project is not affiliated with OpenAI, Google, ByteDance, or DeepSeek.
