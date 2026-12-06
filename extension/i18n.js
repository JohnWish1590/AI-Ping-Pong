(() => {
  "use strict";

  const LANG_STORAGE_KEY = "aiPingPongLang";
  const ALLOWED_PREFS = ["auto", "zh", "en"];

  const PLATFORM_LABELS = {
    zh: {
      chatgpt: "ChatGPT",
      gemini: "Gemini",
      doubao: "豆包",
      deepseek: "DeepSeek"
    },
    en: {
      chatgpt: "ChatGPT",
      gemini: "Gemini",
      doubao: "Doubao",
      deepseek: "DeepSeek"
    }
  };

  const MESSAGES = {
    zh: {
      appName: "AI 乒乓球",
      panelDocTitle: "AI 乒乓球",
      exportDocTitle: "导出讨论实录 · AI 乒乓球",

      // Panel topbar
      sidebarLeftTitle: "展开/收起左侧边栏",
      sidebarRightTitle: "展开/收起右侧边栏",
      selectLeftAria: "左侧模型",
      selectRightAria: "右侧模型",
      reloadLeftTitle: "刷新左侧",
      reloadRightTitle: "刷新右侧",
      openLeftTitle: "在新标签页打开左侧（用于登录或单独查看）",
      openRightTitle: "在新标签页打开右侧（用于登录或单独查看）",
      sendToLeftAria: "发往左侧",
      sendToRightAria: "发往右侧",
      btnSingle: "单条",
      btnFull: "完整",
      shareRLTitle: "把右侧最后一条回答填入左侧输入框（不自动发送）",
      fullRLTitle: "把右侧完整对话填入左侧输入框（不自动发送）",
      shareLRTitle: "把左侧最后一条回答填入右侧输入框（不自动发送）",
      fullLRTitle: "把左侧完整对话填入右侧输入框（不自动发送）",
      zoomGroupAria: "页面字号缩放",
      zoomSmTitle: "小号字（78%，同屏内容最多）",
      zoomMdTitle: "中号字（88%，分屏推荐）",
      zoomLgTitle: "大号字（100%，原始大小）",
      btnExport: "导出",
      btnExportTitle: "合并导出圆桌讨论实录（长图 PNG / PDF）",
      settingsBtnTitle: "设置与使用说明",
      settingsBtnAria: "设置与使用说明",
      splitterTitle: "拖动调整左右宽度，双击恢复 50/50",

      // Settings / Help popover
      popoverTitle: "设置与说明",
      langLabel: "语言",
      langGroupAria: "界面与引导语语言",
      langAuto: "跟随系统",
      langZh: "中文",
      langEn: "EN",
      langAutoHintZh: "当前自动匹配：简体中文",
      langAutoHintEn: "当前自动匹配：English",
      helpTip1: "• <b>← 单条 / ← 完整</b>：把右侧内容填入左侧输入框。",
      helpTip2: "• <b>单条 → / 完整 →</b>：把左侧内容填入右侧输入框。",
      helpTip3: "• 只填入目标输入框，<b>不会自动发送</b>；对面已有草稿时自动保护不覆盖。",
      helpTip4: "• 拖动中间分隔线可调左右比例，双击恢复 50/50。",

      // Panel dynamic / toasts
      sideLeft: "左侧",
      sideRight: "右侧",
      sideLeftCap: "左侧",
      sideRightCap: "右侧",
      toastRefreshing: "正在刷新 {platform}...",
      toastSidebarNotFound: "未找到 {platform} 侧边栏按钮，请直接点网页左上角开关",
      toastPageNotReady: "{platform} 页面尚未就绪，请稍后再试",
      toastEnsureBothPanes: "请先确保左右两个面板都已打开",
      toastExtractingSlow: "正在从{side} {platform} 提取并填入，请稍候…",
      toastSrcTimeout: "{sideCap} {platform} 面板响应超时；若页面仍在加载或未登录，请稍等或点 ↗ 登录、点 ↻ 刷新",
      toastReadFailed: "读取{side} {platform} 失败：{error}",
      unknownError: "未知错误",
      toastNoFullConv: "{side} {platform} 中没有可分享的完整对话{diag}",
      toastNoLastReply: "{side} {platform} 中没有找到可分享的最后一条 AI 回答{diag}",
      toastDstTimeout: "{sideCap} {platform} 面板响应超时；若尚未登录，请点 ↗ 在新标签页登录，再点 ↻ 刷新",
      toastInsertedOk: "已把{srcSide} {srcPlatform} 填入{dstSide} {dstPlatform} 输入框，请检查后按回车发送",
      toastDraftBlocked: "{side} {platform} 输入框已有草稿，已停止，避免覆盖",
      toastNoInput: "未找到{side} {platform} 输入框，请确认已登录并处于对话页",
      toastInsertFailed: "填入{side} {platform} 失败，请重试",
      toastShareFailed: "分享失败：{error}",
      toastExportGathering: "正在抓取各栏对话与图片，整理圆桌记录…",
      toastExportRetrying: "检测到页面正在收尾渲染，等待 1 秒后自动复抓…",
      toastExportEmpty: "当前没有可导出的对话内容，请先与 AI 对话后再试",
      toastExportReady: "已整理 {count} 条发言，正在打开导出预览页",
      toastExportReadyOne: "已整理 1 条发言，正在打开导出预览页",
      toastExportFailed: "整理导出失败：{error}",
      forwardedPlaceholder: "（向 {platform} 转发讨论）",

      // Export page toolbar & content
      exportToolbarTitle: "圆桌导出预览",
      exportTitlePlaceholder: "输入讨论标题…",
      exportTitleAria: "讨论标题",
      toggleCompact: "去空行",
      toggleCompactTitle: "自动压缩正文多余空行，排版更紧凑",
      toggleReplies: "引用条",
      toggleRepliesTitle: "显示每条回应顶部的来源引用条",
      themeGroupAria: "导出配色",
      themeLight: "浅色",
      themeDark: "深色",
      btnCopyPng: "复制长图",
      btnCopyPngTitle: "生成高清长图并复制到剪贴板，可直接 Ctrl+V 发微信电脑版或微博",
      btnDownloadPng: "下载 PNG",
      btnDownloadPngTitle: "下载高清长图 PNG 文件",
      btnPrintPdf: "导出 PDF",
      btnPrintPdfTitle: "调用浏览器打印并另存为 PDF",
      defaultSheetTitle: "多 AI 圆桌讨论实录",
      topicSheetTitle: "{topic} · 多 AI 圆桌讨论",
      sheetFooter: "由 AI 乒乓球 · 多 AI 圆桌讨论工具整理",
      emptyTitle: "暂无可导出的讨论内容",
      emptyHint: "请回到「AI 乒乓球」双栏页面，与 AI 对话后再点击右上角「导出」。",
      pillAll: "全部",
      pillAllTitle: "显示全部模型与提问的完整圆桌记录",
      pillFilterTitle: "筛选：只看 {platform} 的发言（再次点击恢复全部）",
      pillJumpTitle: "跳到 {platform} 最近说的一句话",
      toastNoKeptForModel: "未找到该模型的保留发言",
      captureCountOk: "{platform}({count}条)",
      captureCountZero: "{platform}(未检测到对话)",
      captureBannerText: "本次抓取状态：{parts}。若某模型未抓取到，请切回双栏页打开对应历史对话后再点导出。",
      metaSummary: "{count} 条发言{filtered} · {date}",
      metaSummaryOne: "1 条发言{filtered} · {date}",
      metaSummaryNoFilter: "{count} 条发言 · {date}",
      metaSummaryNoFilterOne: "1 条发言 · {date}",
      metaFilteredSuffix: "（已筛选）",
      badgeSkipped: "跳过",
      speakerMe: "我",
      speakerAskTo: "提问给 {platform}",
      ctrlKeep: "保留",
      ctrlMoveUp: "上移",
      ctrlMoveDown: "下移",
      replyVerbUser: "引用",
      replyVerbAssistant: "回应",
      replyLabel: "↪ {verb} {ref}{platform}",
      replySnippet: " · 「{snippet}」",
      imgAltFallback: "讨论图片",
      errNoExportableItems: "当前视图下没有可导出的发言",
      errPngTooTall: "对话过长超出单张长图高度上限，建议使用「导出 PDF」保存完整记录",
      errPngFailed: "生成长图失败",
      defaultFilename: "AI乒乓球讨论",
      toastPngCopied: "长图已复制！切到微信电脑版或微博按 Ctrl+V 即可发送",
      toastCopyFailed: "复制失败：{error}",
      toastCopyFallback: "请改用「下载 PNG」",
      toastPngDownloaded: "长图 PNG 已开始下载"
    },
    en: {
      appName: "AI Ping Pong",
      panelDocTitle: "AI Ping Pong",
      exportDocTitle: "Export Transcript · AI Ping Pong",

      // Panel topbar
      sidebarLeftTitle: "Toggle left sidebar",
      sidebarRightTitle: "Toggle right sidebar",
      selectLeftAria: "Left AI platform",
      selectRightAria: "Right AI platform",
      reloadLeftTitle: "Reload left pane",
      reloadRightTitle: "Reload right pane",
      openLeftTitle: "Open left pane in a new tab (for sign-in or full view)",
      openRightTitle: "Open right pane in a new tab (for sign-in or full view)",
      sendToLeftAria: "Send to left",
      sendToRightAria: "Send to right",
      btnSingle: "Last",
      btnFull: "Full",
      shareRLTitle: "Insert the right pane's latest reply into the left input (does not auto-send)",
      fullRLTitle: "Insert the right pane's full transcript into the left input (does not auto-send)",
      shareLRTitle: "Insert the left pane's latest reply into the right input (does not auto-send)",
      fullLRTitle: "Insert the left pane's full transcript into the right input (does not auto-send)",
      zoomGroupAria: "Page zoom scale",
      zoomSmTitle: "Small (78%, fits more content)",
      zoomMdTitle: "Medium (88%, recommended for split view)",
      zoomLgTitle: "Large (100%, original size)",
      btnExport: "Export",
      btnExportTitle: "Merge and export roundtable transcript (PNG / PDF)",
      settingsBtnTitle: "Settings & Help",
      settingsBtnAria: "Settings & Help",
      splitterTitle: "Drag to resize panes; double-click to reset 50/50",

      // Settings / Help popover
      popoverTitle: "Settings & Help",
      langLabel: "Language",
      langGroupAria: "Interface and relay prompt language",
      langAuto: "Auto",
      langZh: "中文",
      langEn: "EN",
      langAutoHintZh: "Detected system language: 中文",
      langAutoHintEn: "Detected system language: English",
      helpTip1: "• <b>← Last / ← Full</b>: Insert right pane content into the left input box.",
      helpTip2: "• <b>Last → / Full →</b>: Insert left pane content into the right input box.",
      helpTip3: "• Draft-only insertion (<b>never auto-sends</b>); stops if the target input already has a draft.",
      helpTip4: "• Drag the center divider to resize panes, or double-click to reset 50/50.",

      // Panel dynamic / toasts
      sideLeft: "left",
      sideRight: "right",
      sideLeftCap: "Left",
      sideRightCap: "Right",
      toastRefreshing: "Reloading {platform}...",
      toastSidebarNotFound: "Sidebar button not found in {platform}; use its top-left toggle directly",
      toastPageNotReady: "{platform} is not ready yet. Please try again in a moment",
      toastEnsureBothPanes: "Please make sure both panes are open first",
      toastExtractingSlow: "Extracting from {side} {platform} and inserting…",
      toastSrcTimeout: "{sideCap} {platform} timed out. If it's loading or signed out, wait or click ↗ to sign in and ↻ to reload",
      toastReadFailed: "Failed to read {side} {platform}: {error}",
      unknownError: "Unknown error",
      toastNoFullConv: "No conversation found to share in {side} {platform}{diag}",
      toastNoLastReply: "No latest AI reply found to share in {side} {platform}{diag}",
      toastDstTimeout: "{sideCap} {platform} timed out. If not signed in, click ↗ to sign in in a new tab, then click ↻ to reload",
      toastInsertedOk: "Inserted from {srcSide} {srcPlatform} into {dstSide} {dstPlatform}. Review and press Enter to send",
      toastDraftBlocked: "Draft detected in {side} {platform} input; stopped to avoid overwriting",
      toastNoInput: "Input box not found in {side} {platform}. Make sure you're signed in on a chat page",
      toastInsertFailed: "Failed to insert into {side} {platform}. Please try again",
      toastShareFailed: "Share failed: {error}",
      toastExportGathering: "Collecting messages and images for roundtable export…",
      toastExportRetrying: "Waiting 1s for page rendering to settle, then retrying…",
      toastExportEmpty: "No messages to export yet. Start a conversation first",
      toastExportReady: "Prepared {count} messages. Opening export preview",
      toastExportReadyOne: "Prepared 1 message. Opening export preview",
      toastExportFailed: "Export failed: {error}",
      forwardedPlaceholder: "(Forwarded discussion to {platform})",

      // Export page toolbar & content
      exportToolbarTitle: "Export Preview",
      exportTitlePlaceholder: "Enter discussion title…",
      exportTitleAria: "Discussion title",
      toggleCompact: "Compact",
      toggleCompactTitle: "Remove excessive blank lines for tighter layout",
      toggleReplies: "Quotes",
      toggleRepliesTitle: "Show reply source badges at the top of responses",
      themeGroupAria: "Card theme",
      themeLight: "Light",
      themeDark: "Dark",
      btnCopyPng: "Copy PNG",
      btnCopyPngTitle: "Render a high-res long PNG and copy it to your clipboard",
      btnDownloadPng: "Save PNG",
      btnDownloadPngTitle: "Download high-res long PNG image",
      btnPrintPdf: "Export PDF",
      btnPrintPdfTitle: "Open browser print dialog to Save as PDF",
      defaultSheetTitle: "Multi-AI Roundtable Transcript",
      topicSheetTitle: "{topic} · Multi-AI Roundtable",
      sheetFooter: "Compiled by AI Ping Pong · Multi-AI Roundtable",
      emptyTitle: "Nothing to export yet",
      emptyHint: 'Return to the "AI Ping Pong" split workspace, chat with AIs, then click "Export".',
      pillAll: "All",
      pillAllTitle: "Show all platforms and prompts in the full roundtable",
      pillFilterTitle: "Filter: show only {platform} replies (click again to reset)",
      pillJumpTitle: "Jump to the latest reply from {platform}",
      toastNoKeptForModel: "No kept replies found for this platform",
      captureCountOk: "{platform} ({count})",
      captureCountZero: "{platform} (none detected)",
      captureBannerText: "Capture status: {parts}. If a platform is missing, open its thread in the workspace and export again.",
      metaSummary: "{count} messages{filtered} · {date}",
      metaSummaryOne: "1 message{filtered} · {date}",
      metaSummaryNoFilter: "{count} messages · {date}",
      metaSummaryNoFilterOne: "1 message · {date}",
      metaFilteredSuffix: " (filtered)",
      badgeSkipped: "Skip",
      speakerMe: "Me",
      speakerAskTo: "To {platform}",
      ctrlKeep: "Keep",
      ctrlMoveUp: "Move up",
      ctrlMoveDown: "Move down",
      replyVerbUser: "Quoting",
      replyVerbAssistant: "Reply to",
      replyLabel: "↪ {verb} {ref}{platform}",
      replySnippet: ' · "{snippet}"',
      imgAltFallback: "Discussion image",
      errNoExportableItems: "No messages to export in the current view",
      errPngTooTall: 'Discussion exceeds the single-PNG height limit. Use "Export PDF" to save the full transcript',
      errPngFailed: "Failed to generate PNG image",
      defaultFilename: "AI-Ping-Pong-Discussion",
      toastPngCopied: "Long PNG copied! Press Ctrl+V / Cmd+V to paste",
      toastCopyFailed: "Copy failed: {error}",
      toastCopyFallback: 'Please use "Save PNG" instead',
      toastPngDownloaded: "Long PNG download started"
    }
  };

  function detectSystemLang(uiLang) {
    let raw = uiLang;
    if (raw === undefined || raw === null) {
      if (typeof chrome !== "undefined" && chrome.i18n && typeof chrome.i18n.getUILanguage === "function") {
        try {
          raw = chrome.i18n.getUILanguage();
        } catch (_) {
          raw = "";
        }
      }
      if (!raw && typeof navigator !== "undefined") {
        raw = navigator.language || (Array.isArray(navigator.languages) ? navigator.languages[0] : "") || "";
      }
    }
    const norm = String(raw || "").trim().toLowerCase();
    return norm.startsWith("zh") ? "zh" : "en";
  }

  function normalizePref(pref) {
    return ALLOWED_PREFS.includes(pref) ? pref : "auto";
  }

  function resolveLang(pref, uiLang) {
    const clean = normalizePref(pref);
    if (clean === "zh") return "zh";
    if (clean === "en") return "en";
    return detectSystemLang(uiLang);
  }

  function getPlatformLabel(platformId, lang) {
    const table = PLATFORM_LABELS[lang === "zh" ? "zh" : "en"];
    return (table && table[platformId]) || platformId;
  }

  function t(lang, key, params) {
    const l = lang === "zh" ? "zh" : "en";
    let str = (MESSAGES[l] && MESSAGES[l][key]) || MESSAGES.en[key] || key;
    if (params && typeof params === "object") {
      str = str.replace(/\{(\w+)\}/g, (_, name) =>
        params[name] !== undefined && params[name] !== null ? String(params[name]) : ""
      );
    }
    return str;
  }

  function applyDomTranslations(lang, root = document) {
    if (!root) return;
    if (root === document && document.documentElement) {
      document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    }
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(lang, el.dataset.i18n);
    });
    root.querySelectorAll("[data-i18n-html]").forEach((el) => {
      el.innerHTML = t(lang, el.dataset.i18nHtml);
    });
    root.querySelectorAll("[data-i18n-title]").forEach((el) => {
      el.title = t(lang, el.dataset.i18nTitle);
    });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.placeholder = t(lang, el.dataset.i18nPlaceholder);
    });
    root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      el.setAttribute("aria-label", t(lang, el.dataset.i18nAria));
    });
    root.querySelectorAll("[data-i18n-alt]").forEach((el) => {
      el.setAttribute("alt", t(lang, el.dataset.i18nAlt));
    });
  }

  function loadLangPref() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(LANG_STORAGE_KEY, (data) => {
          resolve(normalizePref(data && data[LANG_STORAGE_KEY]));
        });
      } catch (_) {
        resolve("auto");
      }
    });
  }

  function saveLangPref(pref) {
    const clean = normalizePref(pref);
    try {
      chrome.storage.local.set({ [LANG_STORAGE_KEY]: clean });
    } catch (_) {}
    return clean;
  }

  globalThis.AiPingPongI18n = {
    LANG_STORAGE_KEY,
    ALLOWED_PREFS,
    MESSAGES,
    detectSystemLang,
    normalizePref,
    resolveLang,
    getPlatformLabel,
    t,
    applyDomTranslations,
    loadLangPref,
    saveLangPref
  };
})();
