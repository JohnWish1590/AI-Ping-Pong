(() => {
  "use strict";

  const HOST_ORIGIN = "chrome-extension://" + chrome.runtime.id;

  // Only activate when running as a direct child iframe of our AI 乒乓球 panel page.
  if (window.self === window.top) return;
  if (window.parent !== window.top) return;
  try {
    const origins = window.location.ancestorOrigins;
    if (origins && origins.length > 0 && origins[0] !== HOST_ORIGIN) {
      return;
    }
  } catch (_) {
    // Fallback: postMessage origin check below still enforces HOST_ORIGIN strictly.
  }

  function detectPlatform() {
    const host = (window.location.hostname || "").toLowerCase();
    if (host === "chatgpt.com" || host === "chat.openai.com") return "chatgpt";
    if (host === "gemini.google.com") return "gemini";
    if (host === "www.doubao.com" || host === "doubao.com") return "doubao";
    if (host === "chat.deepseek.com") return "deepseek";
    return "";
  }

  function isVisible(el) {
    if (!el) return false;
    try {
      const style = window.getComputedStyle(el);
      if (style) {
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
          return false;
        }
        if (style.display === "contents") {
          return el.childElementCount > 0 || (el.textContent || "").trim().length > 0;
        }
      }
    } catch (_) {}
    // If the entire iframe is currently collapsed/0-sized, fall back to style-only visibility.
    if (window.innerWidth === 0 || window.innerHeight === 0) {
      return true;
    }
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function queryAllDeep(selector, root = document) {
    const results = [];
    const seen = new Set();

    function walk(node) {
      if (!node || !node.querySelectorAll) return;
      try {
        const found = node.querySelectorAll(selector);
        for (const el of found) {
          if (!seen.has(el)) {
            seen.add(el);
            results.push(el);
          }
        }
      } catch (_) {}

      if (results.length) return;
      let all = [];
      try {
        all = node.querySelectorAll("*");
      } catch (_) {
        all = [];
      }
      for (const el of all) {
        if (el.shadowRoot) {
          walk(el.shadowRoot);
        }
      }
    }

    walk(root);
    return results;
  }

  function pickVisible(selector) {
    return queryAllDeep(selector).find(isVisible) || null;
  }

  function keepOutermost(nodes) {
    const candidates = new Set(nodes);
    return nodes.filter(el => {
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        if (candidates.has(parent)) return false;
      }
      return true;
    });
  }

  function readNodeText(el, platform) {
    if (!el) return "";
    const selector = {
      chatgpt: CHATGPT_BODY_SEL,
      gemini: "message-content, .markdown-main-panel, .model-response-text, .markdown",
      doubao: '[data-testid="message_text_content"]',
      deepseek: ".ds-markdown"
    }[platform];
    const visible = platform === "chatgpt" ? isChatGptVisible : isVisible;
    const parts = selector ? keepOutermost(Array.from(el.querySelectorAll?.(selector) || [])).filter(visible) : [];
    const roots = parts.length ? parts : [el];
    return roots.map((node) => (node.innerText ?? node.textContent ?? node.shadowRoot?.textContent ?? "").trim())
      .filter(Boolean).join("\n\n");
  }

  function isRenderable(el) {
    if (!el) return false;
    try {
      const style = window.getComputedStyle(el);
      if (style && (style.display === "none" || style.visibility === "hidden")) {
        return false;
      }
    } catch (_) {}
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function elementLabelText(el) {
    if (!el) return "";
    return [
      el.getAttribute("aria-label") || "",
      el.getAttribute("title") || "",
      el.getAttribute("data-testid") || "",
      el.innerText || ""
    ]
      .join(" ")
      .trim();
  }

  function findSidebarButton(platform) {
    const inTopLeft = (el, maxLeft = 360, maxTop = 100, allowZeroOpacity = false) => {
      if (!(allowZeroOpacity ? isRenderable(el) : isVisible(el))) return false;
      const r = el.getBoundingClientRect();
      return r.top >= -5 && r.top <= maxTop && r.left >= -5 && r.left <= maxLeft;
    };

    const pickBySelectors = (selectors, opts = {}) => {
      const { constrainTopLeft = false, allowZeroOpacity = false, excludeRe = null } = opts;
      for (const sel of selectors) {
        const list = queryAllDeep(sel).filter((el) => {
          const ok = constrainTopLeft
            ? inTopLeft(el, 360, 100, allowZeroOpacity)
            : allowZeroOpacity
              ? isRenderable(el)
              : isVisible(el);
          if (!ok) return false;
          if (excludeRe && excludeRe.test(elementLabelText(el))) return false;
          return true;
        });
        if (list.length > 0) return list[0];
      }
      return null;
    };

    if (platform === "chatgpt") {
      // ChatGPT's collapsed sidebar button often sits at opacity:0 until hover over the top-left logo.
      const excludeModalRe = /搜索|search|分享|share|设置|setting/i;
      return (
        pickBySelectors(
          [
            'button[data-testid="close-sidebar-button"]',
            'button[data-testid="open-sidebar-button"]',
            'button[aria-controls*="sidebar"]',
            'button[aria-label*="关闭侧边栏"]',
            'button[aria-label*="打开侧边栏"]',
            'button[aria-label*="侧边栏"]',
            'button[aria-label*="Close sidebar" i]',
            'button[aria-label*="Open sidebar" i]',
            'button[aria-label*="Toggle sidebar" i]',
            'button[aria-label*="sidebar" i]'
          ],
          { allowZeroOpacity: true, excludeRe: excludeModalRe }
        ) || null
      );
    }

    if (platform === "gemini") {
      return (
        pickBySelectors([
          'button[data-test-id="side-nav-menu-button"]',
          'button[aria-label*="边栏"]',
          'button[aria-label*="主菜单"]',
          'button[aria-label*="Main menu" i]',
          'button[aria-label*="sidebar" i]'
        ])
      );
    }

    if (platform === "doubao") {
      return pickBySelectors([
        'button[data-testid="siderbar_close_btn"]',
        'button[data-testid="siderbar_open_btn"]',
        'button[aria-label*="侧栏"]',
        'button[aria-label*="侧边栏"]',
        'button[aria-label*="sidebar" i]'
      ]);
    }

    if (platform === "deepseek") {
      const excludeRe = /搜索|search|新对话|new chat/i;
      const explicit = pickBySelectors(
        [
          'button[aria-label*="侧边栏"]',
          'button[aria-label*="边栏"]',
          'button[title*="侧边栏"]',
          'button[title*="sidebar" i]',
          'button[aria-label*="sidebar" i]',
          '[role="button"][aria-label*="侧边栏"]',
          '[role="button"][aria-label*="sidebar" i]'
        ],
        { constrainTopLeft: true, excludeRe }
      );
      return explicit;
    }

    return null;
  }

  function clickElementCleanly(button) {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const pointerOpts = {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: 0,
      pointerType: "mouse",
      isPrimary: true
    };
    const mouseOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 };
    button.dispatchEvent(new PointerEvent("pointerover", pointerOpts));
    button.dispatchEvent(new MouseEvent("mouseover", mouseOpts));
    button.dispatchEvent(new PointerEvent("pointerdown", pointerOpts));
    button.dispatchEvent(new MouseEvent("mousedown", mouseOpts));
    button.dispatchEvent(new PointerEvent("pointerup", pointerOpts));
    button.dispatchEvent(new MouseEvent("mouseup", mouseOpts));
    button.click();
  }

  function toggleSidebar(platform) {
    const button = findSidebarButton(platform);
    if (button) {
      clickElementCleanly(button);
      return true;
    }
    return false;
  }

  const CHATGPT_USER_SEL =
    '[data-message-author-role="user"], [data-turn="user"], [data-user-message-bubble]';
  // Restored chats can put both speakers in one virtual row without author attributes.
  const CHATGPT_PROMPT = '[class~="group/user-message"]';
  const CHATGPT_ROW = `.thread-scroll-container [data-virtualized-turn]:has(${CHATGPT_PROMPT})`;
  const CHATGPT_ROW_BODY = `${CHATGPT_ROW} [dir="auto"]:not(:is(${CHATGPT_PROMPT}, .turn-action-controls, button, pre, code) *)`;
  const CHATGPT_REPLY_CONTROLS = `.turn-action-controls:not(${CHATGPT_PROMPT} *):has(button)`;
  const CHATGPT_BODY_SEL = '.markdown, [class*="MarkdownRoot-"]';
  const CHATGPT_EXCLUDED = 'aside, nav, [hidden], [inert], [aria-hidden="true"], [role="dialog"]';
  const CHATGPT_ACTION_SEL = [
    'button[data-testid="copy-turn-action-button"]', 'button[data-testid="good-response-turn-action-button"]',
    'button[data-testid="bad-response-turn-action-button"]', 'button[aria-label="复制"]', 'button[aria-label="Copy" i]'
  ].join(", ");

  function isChatGptVisible(el) {
    if (el.closest?.(CHATGPT_EXCLUDED)) return false;
    if (!el.checkVisibility) return true;
    if (el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      // Chromium also reports empty, zero-height placeholders as visible.
      return el.getBoundingClientRect().height > 0 || Boolean(el.textContent?.trim());
    }
    // A display:contents wrapper has no box of its own, even when its children are visible.
    return getComputedStyle(el).display === "contents" && isVisible(el);
  }

  // Some restored replies have a body and a turn toolbar but no author attribute.
  // Only accept actions belonging to that same reply, never a code block or a previous turn.
  function chatGptTurnForAction(button, roleSelector) {
    if (button.closest(roleSelector + ", form, pre, code, " + CHATGPT_BODY_SEL) || !isChatGptVisible(button)) return null;
    for (let turn = button.parentElement; turn && !turn.matches("main, body, [role=main]"); turn = turn.parentElement) {
      if (Array.from(turn.querySelectorAll(roleSelector)).some(isChatGptVisible)) return null;
      if (Array.from(turn.querySelectorAll(CHATGPT_BODY_SEL)).some(isChatGptVisible)) return turn;
      if (turn.matches('article, section, [data-turn-id], [data-testid^="conversation-turn-"]')) break;
    }
    return null;
  }

  const CHATGPT_BOILERPLATE_RE =
    /^(显示更多|收起|展开|Show more|Show less|复制|已复制|Copy|Copied|编辑|Edit|分享|Share|朗读|Read aloud|ChatGPT\s*(可能会出错|can make mistakes)[\s\S]*)$/i;

  function cleanChatGptText(raw) {
    return String(raw || "")
      .replace(/^(ChatGPT\s*(说|said)\s*[:：]?\s*\n+)/i, "")
      .replace(/\n+(复制|已复制|Copy|Copied|回复不错|回复不好|朗读|分享|编辑|显示更多|收起)\s*$/gi, "")
      .replace(/\n*ChatGPT\s*(可能会出错|can make mistakes)[^\n]*$/i, "")
      .trim();
  }

  function hasNonButtonText(el) {
    if (!el) return false;
    try {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = (node.nodeValue || "").trim();
        if (!txt) continue;
        const p = node.parentElement;
        if (p && p.closest("button, script, style, svg, form, nav, [aria-hidden='true']")) continue;
        if (CHATGPT_BOILERPLATE_RE.test(txt)) continue;
        return true;
      }
    } catch (_) {
      return (el.innerText || "").trim().length > 0;
    }
    return false;
  }

  function isChatGptSidebarOrChrome(el) {
    if (!el || !el.matches) return true;
    if (el.matches("form, nav, header, footer, script, style, svg, button") || el.closest(CHATGPT_EXCLUDED)) return true;
    if (el.querySelectorAll && el.querySelectorAll('a[href*="/c/"]').length >= 2) return true;
    return false;
  }

  function extractChatGptBlockText(el) {
    if (!el || !isVisible(el)) return "";
    if (isChatGptSidebarOrChrome(el)) return "";

    // If this block wraps the composer, dive into its children and skip the composer branch.
    if (el.querySelector && el.querySelector("#prompt-textarea, form")) {
      const parts = [];
      for (const child of Array.from(el.children || [])) {
        if (!isVisible(child)) continue;
        if (child.matches && child.matches("form")) continue;
        if (child.querySelector && child.querySelector("#prompt-textarea")) {
          const nested = extractChatGptBlockText(child);
          if (nested) parts.push(nested);
          continue;
        }
        const sub = extractChatGptBlockText(child);
        if (sub) parts.push(sub);
      }
      return cleanChatGptText(parts.join("\n\n"));
    }

    if (!hasNonButtonText(el)) return "";

    // Prefer dedicated markdown body inside the turn if present.
    const body = el.querySelector
      ? el.querySelector(
          '[data-message-author-role="assistant"], .markdown, [class*="markdown" i], [class*="MarkdownRoot-"], [class*="prose"]'
        )
      : null;
    if (body && (body.innerText || "").trim().length > 0) {
      const cleaned = cleanChatGptText(readNodeText(el, "chatgpt"));
      if (cleaned && !CHATGPT_BOILERPLATE_RE.test(cleaned)) return cleaned;
    }

    const cleaned = cleanChatGptText(el.innerText || el.textContent || "");
    if (!cleaned || CHATGPT_BOILERPLATE_RE.test(cleaned)) return "";
    return cleaned;
  }

  function getPromptLocale(lang) {
    return lang === "zh" ? "zh" : "en";
  }

  function extractChatGptThreadByUserAnchors() {
    const userBubbles = keepOutermost(queryAllDeep(CHATGPT_USER_SEL)).filter(
      (el) => isChatGptVisible(el) && !el.closest("form")
    );
    if (!userBubbles.length) return null;

    const lastUser = userBubbles[userBubbles.length - 1];
    let branch = lastUser;

    // Walk up from the last user bubble until we reach the ancestor where a following sibling contains the assistant reply.
    for (let depth = 0; depth < 25 && branch && branch.parentElement; depth++) {
      const parent = branch.parentElement;
      if (parent === document.documentElement) break;

      const assistantSelector = '[data-turn="assistant"], [data-message-author-role="assistant"], .markdown, [class*="MarkdownRoot-"]';
      let found = false;
      for (let sib = branch.nextElementSibling; sib; sib = sib.nextElementSibling) {
        if (
          isVisible(sib) &&
          !isChatGptSidebarOrChrome(sib) &&
          !(sib.matches && sib.matches(CHATGPT_USER_SEL)) &&
          !(sib.querySelector && sib.querySelector(CHATGPT_USER_SEL))
        ) {
          if (!sib.matches(assistantSelector) && !sib.querySelector(assistantSelector)) continue;
          found = true;
          break;
        }
      }

      if (found) {
        // Found the exact conversation thread container (`parent`)!
        // Build full transcript in order from the first user-bubble child onward.
        const children = Array.from(parent.children || []);
        const firstUserIdx = children.findIndex(
          (ch) =>
            (ch.matches && ch.matches(CHATGPT_USER_SEL)) ||
            (ch.querySelector && ch.querySelector(CHATGPT_USER_SEL))
        );
        const items = [];
        for (let idx = Math.max(0, firstUserIdx); idx < children.length; idx++) {
          const ch = children[idx];
          if (!isVisible(ch) || isChatGptSidebarOrChrome(ch)) continue;
          const isUser =
            (ch.matches && ch.matches(CHATGPT_USER_SEL)) ||
            !!(ch.querySelector && ch.querySelector(CHATGPT_USER_SEL));
          if (isUser) {
            const uEl = ch.matches && ch.matches(CHATGPT_USER_SEL) ? ch : ch.querySelector(CHATGPT_USER_SEL);
            const uTxt = cleanChatGptText((uEl || ch).innerText || (uEl || ch).textContent || "");
            if (uTxt) {
              items.push({ role: "user", text: uTxt, el: ch });
            }
          } else {
            if (!ch.matches(assistantSelector) && !ch.querySelector(assistantSelector)) continue;
            const aTxt = extractChatGptBlockText(ch);
            items.push({ role: "assistant", text: aTxt, el: ch });
          }
        }

        return { items };
      }

      branch = parent;
      if (branch === document.body) break;
    }

    return null;
  }

  function collectRelay(platform, full, lang) {
    const items = collectRawMessageItemsSync(platform, !full);
    const last = items.at(-1);
    if (isPageStreaming(platform, last)) return { pending: true, text: "" };
    if (last?.role === "user" || (last && !last.text)) {
      return { pending: true, missing: platform === "chatgpt" ? last.role : null, text: "" };
    }
    if (!last) return { text: "" };
    const zh = lang === "zh";
    const records = [];
    let length = 0;
    let trimmed = false;
    for (let i = items.length - 1; i >= 0; i--) {
      const { role, text } = items[i];
      // An image-only prompt still blocks a stale reply, but has no text to forward.
      if (platform === "chatgpt" && role === "user" && !text) continue;
      const heading = !full ? "" : (role === "user" ? (zh ? "用户：" : "User:") : (zh ? "AI：" : "Assistant:")) + "\n";
      if (length + heading.length + text.length > 120000) {
        trimmed = true;
        if (!records.length) {
          const notice = zh ? "[……前文已裁剪……]\n" : "[...earlier text trimmed...]\n";
          const tail = text.slice(-(120000 - heading.length - notice.length)).replace(/^[\uDC00-\uDFFF]/, "");
          records.push({ role, heading, text: notice + tail });
        }
        break;
      }
      records.push({ role, heading, text });
      length += heading.length + text.length + 2;
      if (!full) break;
    }
    if (trimmed && records.length > 1 && records.at(-1).role === "assistant") records.pop();
    records.reverse();
    return { text: records.map((x) => x.heading + x.text).join("\n\n"), records, trimmed };
  }

  function extractConversation(platform, full, lang = "en") {
    return collectRelay(platform, full, lang).text;
  }

  function cleanPageTitle(platform) {
    const raw = (document.title || "").trim();
    const cleaned = raw
      .replace(/\s*[-|–—]\s*(ChatGPT|OpenAI|Google Gemini|Gemini|豆包|Doubao|DeepSeek).*$/i, "")
      .replace(/^(ChatGPT|Gemini|豆包|Doubao|DeepSeek)\s*$/i, "")
      .trim();
    return cleaned;
  }

  function resizeImageToDataUrl(imgOrBitmap, maxW = 1000) {
    const srcW = imgOrBitmap.naturalWidth || imgOrBitmap.width || 0;
    const srcH = imgOrBitmap.naturalHeight || imgOrBitmap.height || 0;
    if (srcW < 48 || srcH < 48) return null;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(imgOrBitmap, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL("image/jpeg", 0.86), width: w, height: h };
  }

  async function captureImageSafe(img) {
    const src = img.currentSrc || img.src || "";
    if (!src) return null;
    const alt = (img.alt || "").trim();

    if (src.startsWith("data:image/")) {
      try {
        const resized = resizeImageToDataUrl(img, 1000);
        if (resized) return { ...resized, alt };
      } catch (_) {}
      return {
        dataUrl: src,
        width: img.naturalWidth || img.width || 400,
        height: img.naturalHeight || img.height || 300,
        alt
      };
    }

    try {
      const resized = resizeImageToDataUrl(img, 1000);
      if (resized) return { ...resized, alt };
    } catch (_) {
      // Cross-origin canvas taint — try authenticated fetch from content script origin
    }

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      const resp = await fetch(src, { credentials: "include", signal: ctrl.signal });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      clearTimeout(timer);
      if (!blob.type || !blob.type.startsWith("image/")) return null;
      if (typeof createImageBitmap === "function") {
        const bmp = await createImageBitmap(blob);
        const resized = resizeImageToDataUrl(bmp, 1000);
        bmp.close();
        if (resized) return { ...resized, alt };
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("READ_FAIL"));
        reader.readAsDataURL(blob);
      });
      if (dataUrl.startsWith("data:image/")) {
        return {
          dataUrl,
          width: img.naturalWidth || img.width || 400,
          height: img.naturalHeight || img.height || 300,
          alt
        };
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  async function extractImagesFromElement(el, budgetRef) {
    if (!el || !el.querySelectorAll) return [];
    const imgs = queryAllDeep("img", el).filter((img) => {
      if (!isVisible(img)) return false;
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (w < 48 || h < 48) return false;
      if (img.closest && img.closest("button, nav, header, footer, [class*='avatar' i]")) return false;
      const meta = `${img.alt || ""} ${img.className || ""} ${img.getAttribute("data-testid") || ""}`;
      if (/avatar|favicon|emoji|profile-pic|user-icon/i.test(meta) && w < 120 && h < 120) return false;
      return true;
    });

    const uniqueImgs = [];
    const seenSrc = new Set();
    for (const img of imgs) {
      const src = img.currentSrc || img.src || "";
      if (!src || seenSrc.has(src)) continue;
      seenSrc.add(src);
      if (budgetRef.remaining <= 0) { budgetRef.skipped++; continue; }
      budgetRef.remaining--;
      uniqueImgs.push(img);
    }
    if (!uniqueImgs.length) return [];

    const results = await Promise.all(uniqueImgs.map((img) => captureImageSafe(img)));
    const out = results.filter(Boolean);
    budgetRef.failed += uniqueImgs.length - out.length;
    budgetRef.saved += out.length;
    return results.flatMap((data, i) => data ? [{ data, el: uniqueImgs[i] }] : []);
  }

  function compactWhitespace(str) {
    return String(str || "")
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function parseHtmlTable(tableEl) {
    const trs = Array.from(tableEl.querySelectorAll("tr")).filter((tr) => tr.closest("table") === tableEl);
    if (!trs.length) return null;

    const readRowCells = (tr) =>
      Array.from(tr.children)
        .filter((cell) => cell.tagName === "TH" || cell.tagName === "TD")
        .map((cell) => (cell.innerText || cell.textContent || "").replace(/\s+/g, " ").trim());

    let headers = [];
    const rows = [];
    trs.forEach((tr, idx) => {
      const cells = readRowCells(tr);
      if (!cells.some((c) => c.length > 0)) return;
      const isHeaderRow =
        (tr.parentElement && tr.parentElement.tagName === "THEAD") ||
        (idx === 0 && Array.from(tr.children).some((c) => c.tagName === "TH"));
      if (isHeaderRow && headers.length === 0) {
        headers = cells;
      } else {
        rows.push(cells);
      }
    });

    if (!headers.length && !rows.length) return null;
    if (!headers.length && rows.length > 1) {
      headers = rows.shift();
    }
    const colCount = Math.max(headers.length, ...rows.map((r) => r.length), 0);
    if (colCount === 0) return null;
    const padRow = (r) => {
      const copy = r.slice(0, colCount);
      while (copy.length < colCount) copy.push("");
      return copy;
    };
    return {
      type: "table",
      headers: headers.length ? padRow(headers) : [],
      rows: rows.map(padRow)
    };
  }

  function extractRichBlocks(el, platform, fallbackText, pictures) {
    const cleanFallback = compactWhitespace(fallbackText);
    if (!el || !el.querySelectorAll) {
      return cleanFallback ? [{ type: "text", text: cleanFallback }] : [];
    }

    const contentRoot = el;
    const tables = keepOutermost([...el.querySelectorAll("table, pre"), ...pictures.map(p => p.el)]).filter(isVisible);
    if (!tables.length) {
      return cleanFallback ? [{ type: "text", text: cleanFallback }] : [];
    }

    const tableSet = new Set(tables);
    const blocks = [];
    let textParts = [];

    const flushText = () => {
      let joined = compactWhitespace(textParts.join("\n"));
      if (platform === "chatgpt") joined = cleanChatGptText(joined);
      joined = compactWhitespace(joined);
      if (joined && !CHATGPT_BOILERPLATE_RE.test(joined)) {
        blocks.push({ type: "text", text: joined });
      }
      textParts = [];
    };

    const containsAnyTable = (node) => {
      if (!node || !node.contains) return false;
      for (const t of tables) {
        if (node.contains(t)) return true;
      }
      return false;
    };

    function walk(node) {
      if (!node) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const v = (node.nodeValue || "").trim();
        if (v) textParts.push(v);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (!isVisible(node)) return;
      if (node.matches && node.matches("button, form, nav, script, style, svg, [aria-hidden='true']")) return;
      if (node.querySelector && node.querySelector("#prompt-textarea")) return;

      if (tableSet.has(node)) {
        flushText();
        if (node.tagName === "IMG") {
          blocks.push({ type: "image", index: pictures.findIndex(p => p.el === node) });
          return;
        }
        if (node.tagName === "PRE") {
          blocks.push({ type: "code", text: (node.querySelector("code") || node).textContent });
          return;
        }
        const parsed = parseHtmlTable(node);
        if (parsed) blocks.push(parsed);
        return;
      }

      if (!containsAnyTable(node)) {
        const t = (node.innerText || node.textContent || "").trim();
        if (t) textParts.push(t);
        return;
      }

      for (const child of Array.from(node.childNodes || [])) {
        walk(child);
      }
    }

    walk(contentRoot);
    flushText();

    return blocks.length ? blocks : cleanFallback ? [{ type: "text", text: cleanFallback }] : [];
  }

  function isPageStreaming(platform, last) {
    if (platform === "chatgpt" && last?.el) {
      const streaming = '[data-is-streaming="true"], [data-streaming="true"]';
      if (last.el.closest(streaming) || Array.from(last.el.querySelectorAll?.(streaming) || []).some(isChatGptVisible)) return true;
    }
    return Array.from(document.querySelectorAll("button")).some((btn) => {
      if (!isVisible(btn) || btn.closest("nav, header")) return false;
      if (platform === "chatgpt") {
        if (btn.closest("pre, code") || !isChatGptVisible(btn)) return false;
        if (/^(?:composer-)?stop-(?:button|generating)$/.test(btn.getAttribute("data-testid") || "")) return true;
        return [btn.getAttribute("aria-label"), btn.getAttribute("title"), btn.innerText].some(
          label => /^(停止生成|停止回答|停止响应|Stop generating|Stop streaming|Stop response)(?:\s|$)/i.test(label?.trim() || "")
        );
      }
      const meta = [
        btn.getAttribute("data-testid") || "",
        btn.getAttribute("aria-label") || "",
        btn.getAttribute("title") || "",
        (btn.innerText || "").trim()
      ].join(" ");
      return /stop-button|stop-generating|停止生成|停止回答|停止响应|Stop generating|Stop streaming|Stop response/i.test(
        meta
      );
    });
  }

  /* ================= REAL-TIME MESSAGE TIMESTAMP TRACKER ================= */
  async function messageKey(platform, item, ordinal, route) {
    const identity = item.el?.closest("[data-message-id]")?.getAttribute("data-message-id") || ordinal;
    const bytes = new TextEncoder().encode(JSON.stringify([platform, route, identity, item.role, item.text]));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  }

  function collectRawMessageItemsSync(platform, lastOnly = false, afterNode = null) {
    let rawItems = [];

    const sites =
      platform === "chatgpt"
        ? [
            {
              u: `${CHATGPT_USER_SEL}, ${CHATGPT_ROW} ${CHATGPT_PROMPT}:not(:has([data-user-message-bubble]))`,
              a: `[data-message-author-role="assistant"], [data-turn="assistant"], ${CHATGPT_ROW_BODY}`
            },
            { u: '[data-message-author-role="user"]', a: '[data-message-author-role="assistant"]' },
            {
              u: '[data-testid^="conversation-turn-"][data-turn="user"], article[data-turn="user"]',
              a: '[data-testid^="conversation-turn-"][data-turn="assistant"], article[data-turn="assistant"]'
            },
            {
              u: ".thread-scroll-container [data-user-message-bubble]",
              a: '.thread-scroll-container [class*="MarkdownRoot-"]'
            },
            {
              u: '[data-testid^="conversation-turn-"] .whitespace-pre-wrap',
              a: '[data-testid^="conversation-turn-"] .markdown, [data-testid^="conversation-turn-"] [class*="markdown" i]'
            }
          ]
        : platform === "gemini"
          ? [
              { u: "user-query", a: "model-response" },
              { u: "user-query", a: "message-content" },
              { u: "user-query-content, .query-text", a: "response-container, .model-response-text, .markdown-main-panel" }
            ]
          : platform === "doubao"
            ? [{ u: '[data-testid="send_message"]', a: '[data-testid="receive_message"]' }]
            : [
                { u: "div._9663006", a: "div._4f9bf79" },
                {
                  u: 'div._9663006, [data-message-author-role="user"], [data-testid="user-message"], .user-message',
                  a: '[data-message-author-role="assistant"], .ds-markdown'
                }
              ];

    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const selector = s.u + ", " + s.a;
      const chatGptTurns = platform === "chatgpt" && i === 0;
      const nodes = Array.from(document.querySelectorAll(chatGptTurns ? selector + ", " + CHATGPT_ACTION_SEL : selector));
      if (!nodes.length) continue;
      const collected = [];
      for (let j = nodes.length - 1; j >= 0; j--) {
        let el = nodes[j];
        if (chatGptTurns && el.matches("button")) {
          if (el.closest(CHATGPT_ROW)) continue;
          el = chatGptTurnForAction(el, selector);
          if (!el || el === collected.at(-1)?.el) continue;
        }
        if (el === afterNode) return collected.reverse();
        if (el.parentElement?.closest(selector) || el.closest?.('nav, form, [inert], [aria-hidden="true"]')) continue;
        // A hidden ChatGPT placeholder must not mask a finished reply. Keep visible empty turns pending.
        if (platform === "chatgpt") {
          if (!isChatGptVisible(el)) continue;
        } else if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }) &&
                   getComputedStyle(el).display !== "contents" && (el.textContent || "").trim()) continue;
        const role = el.matches(s.u) ? "user" : "assistant";
        if (role === "assistant" && el.closest?.('user-query, [data-turn="user"], [data-message-author-role="user"]')) continue;
        if (chatGptTurns && role === "assistant" && el.matches(CHATGPT_ROW_BODY) && !el.matches('[data-message-author-role], [data-turn]')) {
          // The prompt has its own toolbar. Reply actions can fade out between hovers.
          const row = el.closest(CHATGPT_ROW);
          const controls = row.querySelector(CHATGPT_REPLY_CONTROLS);
          if (!controls || controls.closest(CHATGPT_EXCLUDED) || !controls.checkVisibility()) continue;
        }
        const picturePrompt = chatGptTurns && role === "user" && el.matches(CHATGPT_PROMPT) && !el.matches(CHATGPT_USER_SEL);
        const text = picturePrompt ? "" : readNodeText(el, platform);
        collected.push({ role, text: platform === "chatgpt" ? cleanChatGptText(text) : text, el });
        if (lastOnly && role === "assistant") return collected.reverse();
      }
      collected.reverse();
      if (collected.some((x) => x.role === "assistant")) return collected;
      if (!rawItems.length) rawItems = collected;
      if (platform === "chatgpt" && i === 0 && collected.length) break;
    }
    if (platform === "chatgpt" && !afterNode && document.querySelector?.(CHATGPT_USER_SEL)) {
      rawItems = extractChatGptThreadByUserAnchors()?.items || rawItems;
    }
    return rawItems;
  }

  let baselineUrl = "";
  let baselineNodes = new WeakSet();
  let latestNode = null;
  let latestOrdinal = 0;
  let observed = new WeakMap();
  let lastChange = 0;
  let timer;
  let scanPromise = Promise.resolve();
  const routeKey = () => location.origin + location.pathname + location.hash;

  function startTimestampObserver(platform) {
    const trigger = (mutations) => {
      if (!paneActive || !mutations.some(m => {
        const target = m.target.nodeType === Node.ELEMENT_NODE ? m.target : m.target.parentElement;
        return (m.type === "characterData" || m.addedNodes.length) &&
          !target?.closest('nav, aside, header, form, button, [contenteditable="true"], [role="textbox"]');
      })) return;
      lastChange = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (paneActive) scanPromise = scanTimes(platform).catch(() => {});
      }, 450);
    };
    new MutationObserver(trigger).observe(document.body || document.documentElement,
      { childList: true, subtree: true, characterData: true });
    setTimeout(() => { if (!baselineUrl) scanPromise = scanTimes(platform).catch(() => {}); }, 1100);
  }

  async function scanTimes(platform, items) {
    const route = routeKey();
    // Recheck the newest message while it streams, without rereading earlier bodies.
    const incremental = !items && route === baselineUrl && latestNode?.isConnected;
    if (!items) items = collectRawMessageItemsSync(platform, false, incremental ? latestNode : null);
    const offset = incremental ? latestOrdinal + 1 : 0;
    if (items.length >= 2) {
      latestNode = items.at(-2).el;
      latestOrdinal = offset + items.length - 2;
    } else if (!incremental) latestNode = null;
    const first = baselineUrl !== route;
    if (first) {
      baselineUrl = route;
      baselineNodes = new WeakSet(items.map(m => m.el));
      observed = new WeakMap();
    }
    const updates = {};
    // Only appended turns can be new. Prepending lazy history must not date it as today.
    if (!first) {
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (baselineNodes.has(item.el)) break;
        if (!item.text) continue;
        const prior = observed.get(item.el);
        const key = await messageKey(platform, item, offset + i, route);
        if (prior?.key === key) break;
        const ts = prior?.ts || lastChange || Date.now();
        observed.set(item.el, { ts, key });
        updates[key] = ts;
      }
    }
    if (Object.keys(updates).length) await chrome.runtime.sendMessage({ action: "TIMES", entries: updates });
  }

  async function extractStructuredMessages(platform) {
    const route = routeKey();
    const rawItems = collectRawMessageItemsSync(platform);
    const last = rawItems.at(-1);
    const streaming = isPageStreaming(platform, last) || last?.role === "user" || (last && !last.text);
    const captured = lastChange;
    const recent = Date.now() - captured < 550;
    await scanPromise;
    await scanTimes(platform, rawItems).catch(() => {});
    const times = await chrome.runtime.sendMessage({ action: "TIMES" }).catch(() => null);
    const imageBudget = { remaining: 10, saved: 0, skipped: 0, failed: 0 };
    const messages = await Promise.all(rawItems.map(async (item, idx) => {
      const pictures = item.el ? await extractImagesFromElement(item.el, imageBudget) : [];
      const blocks = extractRichBlocks(item.el, platform, item.text, pictures);
      const images = pictures.map(p => p.data);
      for (let i = 0; i < images.length; i++) {
        if (!blocks.some(b => b.type === "image" && b.index === i)) blocks.push({ type: "image", index: i });
      }
      const compactText = blocks
        .map((b) =>
          b.type === "table"
            ? [b.headers.join(" | "), ...b.rows.map((r) => r.join(" | "))].filter(Boolean).join("\n")
            : b.text
        )
        .filter(Boolean)
        .join("\n\n");
      const key = await messageKey(platform, item, idx, route);
      const pageTime = Date.parse(item.el?.querySelector("time[datetime]")?.getAttribute("datetime") || "");
      const fromSite = pageTime > 0 && pageTime <= Date.now();
      const timestamp = fromSite ? pageTime : times?.[key] || null;
      return {
        role: item.role,
        text: compactText || compactWhitespace(item.text),
        blocks, images, timestamp,
        timeSource: fromSite ? "site" : timestamp ? "observed" : "unknown"
      };
    }));
    if (routeKey() !== route) return { ok: false };
    return {
      ok: true, platform, title: cleanPageTitle(platform), url: window.location.href,
      streaming: Boolean(streaming || captured !== lastChange), recent, imageBudget, messages: messages.filter(m => m.text || m.images.length)
    };
  }

  function findInputElement(platform) {
    const sels =
      platform === "gemini"
        ? [
            'rich-textarea [contenteditable="true"][role="textbox"]',
            'rich-textarea [contenteditable="true"]',
            '[contenteditable="true"][aria-label*="Gemini"]',
            'div[contenteditable="true"][role="textbox"]'
          ]
        : platform === "doubao"
          ? [
              'div.tiptap.ProseMirror[contenteditable="true"]',
              'textarea[data-testid="chat_input_input"]',
              '[data-testid="chat_input"] textarea',
              "textarea#flow-end-textarea",
              'div[contenteditable="true"][role="textbox"]'
            ]
          : platform === "deepseek"
            ? ["textarea#chat-input", "#chat-input", 'textarea[placeholder*="DeepSeek"]', "textarea"]
            : ["#prompt-textarea", 'div[contenteditable="true"].ProseMirror', "textarea"];

    for (const sel of sels) {
      const candidates = Array.from(document.querySelectorAll(sel)).filter(isUsableEditor);
      if (candidates.length) return candidates.at(-1);
    }
    return queryAllDeep(sels.join(", ")).filter(isUsableEditor).at(-1) || null;
  }

  function isUsableEditor(el) {
    return el && (el.tagName === "TEXTAREA" || el.isContentEditable) && isVisible(el) &&
      !el.disabled && !el.readOnly && el.isConnected !== false &&
      !el.closest?.('nav, [inert], [hidden], [aria-hidden="true"], [aria-disabled="true"], [role="search"]') &&
      (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  }

  function getElementText(el) {
    if (!el) return "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      return (el.value || "").trim();
    }
    return (el.innerText || el.textContent || "").trim();
  }

  function relayPayload(text, full, lang) {
    const isZh = getPromptLocale(lang) === "zh";
    const prefix = full
      ? isZh
        ? "以下是另一位 AI 助手与用户的对话记录（保留较新部分），请在此基础上继续讨论或补充你的观点，无需从头解释：\n\n---对话记录---\n"
        : "Below is a conversation transcript between a user and another AI assistant (most recent part). Please continue the discussion or add your perspective from here without starting over:\n\n---TRANSCRIPT---\n"
      : isZh
        ? "请只针对以下这条最近的回答继续讨论，不要引入更早上下文：\n\n"
        : "Please continue the discussion based only on the latest reply below, without pulling in earlier context:\n\n";
    return prefix + text;
  }

  function sameDraft(el, payload) {
    const normalize = (s) => s.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").trim();
    if (!isUsableEditor(el)) return false;
    const compare = (s) => el.isContentEditable ? normalize(s).replace(/\n+/g, "\n") : normalize(s);
    return compare(getElementText(el)) === compare(payload);
  }

  function insertTextIntoInput(platform, text, full, lang = "en") {
    const payload = relayPayload(text, full, lang);
    const el = findInputElement(platform);
    if (!el) return "NOINPUT";
    if (getElementText(el)) return "DRAFT";
    if (el.maxLength >= 0 && payload.length > el.maxLength) return "LIMIT";
    el.focus();
    if (!isUsableEditor(el) || (el.getRootNode && el.getRootNode().activeElement !== el)) return "NOINPUT";
    if (getElementText(el)) return "DRAFT";

    if (el.tagName === "TEXTAREA" && typeof HTMLTextAreaElement !== "undefined") {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(el, payload);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      // A single paste lets rich editors handle paragraphs in one transaction.
      if (payload.length > 3000 && typeof DataTransfer !== "undefined") {
        const data = new DataTransfer();
        data.setData("text/plain", payload);
        const allowed = el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        if (!allowed || getElementText(el)) return sameDraft(el, payload) ? "OK" : "CHECK";
      }
      if (payload.length <= 3000 || !el.isContentEditable) {
        try { document.execCommand("insertText", false, payload); } catch (_) {}
      }
      if (!getElementText(el) && el.isContentEditable && isUsableEditor(el)) {
        el.innerText = payload;
        el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload }));
      }
    }
    return sameDraft(el, payload) ? "OK" : "CHECK";
  }

  const pageId = detectPlatform() ? crypto.randomUUID() : "";
  const pageKey = () => pageId + ":" + window.location.href;
  let paneActive = false;
  let paneVersion = -1;

  window.addEventListener("message", (event) => {
    if (event.origin !== HOST_ORIGIN || event.source !== window.parent) return;
    const msg = event.data;
    if (!msg || msg.source !== "ai-ping-pong-host") return;

    const platform = detectPlatform();
    if (!platform || msg.platform !== platform) return;
    if (msg.action === "RESET_TIMES") {
      clearTimeout(timer);
      observed = new WeakMap();
      latestNode = null;
      baselineUrl = "";
      lastChange = 0;
      scanPromise = scanTimes(platform).catch(() => {});
      return;
    }
    if (msg.action === "ACTIVE") {
      paneActive = msg.active;
      paneVersion = msg.version;
      return;
    }
    const reqId = msg.reqId;

    const reply = (result) => {
      try {
        window.parent.postMessage(
          {
            source: "ai-ping-pong-frame",
            reqId,
            platform,
            result
          },
          HOST_ORIGIN
        );
      } catch (_) {}
    };

    try {
      if (msg.action === "PING") {
        reply({ ok: true, platform, url: window.location.href, key: pageKey(),
          draft: Boolean(getElementText(findInputElement(platform))) });
      } else if (msg.action === "EXTRACT") {
        const result = collectRelay(platform, Boolean(msg.full), msg.lang);
        reply({ ok: true, ...result, key: pageKey() });
      } else if (msg.action === "EXTRACT_STRUCTURED") {
        extractStructuredMessages(platform)
          .then((res) => reply(res))
          .catch((err) => reply({ ok: false, error: err && err.message ? err.message : String(err) }));
      } else if (msg.action === "INSERT") {
        const current = () => msg.key === pageKey() && paneActive && msg.version === paneVersion;
        if (!current() || !msg.text || Date.now() > msg.expires) return reply({ ok: true, status: "STALE" });
        const status = insertTextIntoInput(platform, msg.text, msg.full, msg.lang);
        if (!["OK", "CHECK"].includes(status)) return reply({ ok: true, status });
        const payload = relayPayload(msg.text, msg.full, msg.lang);
        setTimeout(() => {
          const editor = findInputElement(platform);
          const good = current() && sameDraft(editor, payload);
          reply({ ok: true, status: good ? "OK" : "CHECK", actual: good ? getElementText(editor) : "" });
        }, 100);
      } else if (msg.action === "TOGGLE_SIDEBAR") {
        const toggled = toggleSidebar(platform);
        reply({ ok: true, toggled });
      } else {
        reply({ ok: false, error: "UNKNOWN_ACTION" });
      }
    } catch (err) {
      reply({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  });

  const currentPlatform = detectPlatform();
  if (currentPlatform) {
    try {
      window.parent.postMessage(
        {
          source: "ai-ping-pong-frame",
          type: "READY",
          platform: currentPlatform,
          url: window.location.href
        },
        HOST_ORIGIN
      );
    } catch (_) {}
    startTimestampObserver(currentPlatform);
  }
})();
