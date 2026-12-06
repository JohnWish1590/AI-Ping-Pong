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
    if (host === "www.doubao.com" || host === "doubao.com" || host.endsWith(".doubao.com")) return "doubao";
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
    return nodes.filter((el) => !nodes.some((parent) => parent !== el && parent.contains(el)));
  }

  function readNodeText(el, platform) {
    if (!el) return "";
    let target = el;
    if (platform === "doubao" && el.querySelector) {
      const inner = el.querySelector('[data-testid="message_text_content"]');
      if (inner) target = inner;
    } else if (platform === "gemini" && el.querySelector) {
      const inner = el.querySelector(
        "message-content, .markdown-main-panel, .model-response-text, .markdown"
      );
      if (inner && ((inner.innerText || inner.textContent || "").trim().length > 0)) {
        target = inner;
      }
    } else if (platform === "chatgpt" && el.querySelector) {
      const inner = el.querySelector('.markdown, [class*="MarkdownRoot-"]');
      if (inner && ((inner.innerText || inner.textContent || "").trim().length > 0)) {
        target = inner;
      }
    }
    let text = (target.innerText || target.textContent || "").trim();
    if (!text && target.shadowRoot) {
      text = (target.shadowRoot.textContent || "").trim();
    }
    return text;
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
        ]) ||
        pickBySelectors(['button[aria-label*="菜单"]', 'button[aria-label*="menu" i]'], {
          constrainTopLeft: true
        })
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
          'button[aria-label*="收起"]',
          'button[aria-label*="展开"]',
          'button[aria-label*="sidebar" i]',
          '[role="button"][aria-label*="侧边栏"]',
          '[role="button"][aria-label*="sidebar" i]'
        ],
        { constrainTopLeft: true, excludeRe }
      );
      if (explicit) return explicit;

      // Determine whether DeepSeek's sidebar is currently expanded.
      const sidebarOpen =
        queryAllDeep('a[href*="/a/chat/s/"]').some(isVisible) ||
        queryAllDeep("div, button, span").some(
          (el) =>
            el.children.length === 0 &&
            /^(开启新对话|New chat)$/i.test((el.textContent || "").trim()) &&
            isVisible(el)
        );

      const headerButtons = queryAllDeep('button, [role="button"]')
        .filter((el) => {
          if (!isVisible(el) || !el.querySelector("svg")) return false;
          if (excludeRe.test(elementLabelText(el))) return false;
          const r = el.getBoundingClientRect();
          if (r.top < 0 || r.top > 68 || r.width > 56 || r.height > 56) return false;
          return sidebarOpen ? r.left >= 140 && r.left <= 300 : r.left >= 0 && r.left <= 75;
        })
        .sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          return sidebarOpen ? rb.left - ra.left : ra.left - rb.left;
        });

      return headerButtons[0] || null;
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
    if (platform === "chatgpt") {
      // Native ChatGPT keyboard shortcut fallback: Ctrl+Shift+S (Cmd+Shift+S on macOS)
      const isMac = /Mac/i.test(navigator.platform || "");
      const evt = new KeyboardEvent("keydown", {
        key: "s",
        code: "KeyS",
        keyCode: 83,
        which: 83,
        ctrlKey: !isMac,
        metaKey: isMac,
        shiftKey: true,
        bubbles: true,
        cancelable: true
      });
      document.dispatchEvent(evt);
      window.dispatchEvent(evt);
      return true;
    }
    return false;
  }

  const CHATGPT_USER_SEL =
    '[data-message-author-role="user"], [data-turn="user"], [data-user-message-bubble]';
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
    if (el.matches("form, nav, header, footer, script, style, svg, button")) return true;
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
      const cleaned = cleanChatGptText(body.innerText);
      if (cleaned && !CHATGPT_BOILERPLATE_RE.test(cleaned)) return cleaned;
    }

    const cleaned = cleanChatGptText(el.innerText || el.textContent || "");
    if (!cleaned || CHATGPT_BOILERPLATE_RE.test(cleaned)) return "";
    return cleaned;
  }

  function extractChatGptTurnText(container) {
    return extractChatGptBlockText(container);
  }

  function getPromptLocale(lang) {
    return lang === "zh" ? "zh" : "en";
  }

  function extractChatGptThreadByUserAnchors(lang = "en") {
    const isZh = getPromptLocale(lang) === "zh";
    const userRolePrefix = isZh ? "用户：" : "User:";
    const aiRolePrefix = isZh ? "AI：" : "Assistant:";
    const userBubbles = keepOutermost(queryAllDeep(CHATGPT_USER_SEL)).filter(
      (el) => isVisible(el) && !el.closest("form, nav")
    );
    if (!userBubbles.length) return null;

    const lastUser = userBubbles[userBubbles.length - 1];
    let branch = lastUser;

    // Walk up from the last user bubble until we reach the ancestor where a following sibling contains the assistant reply.
    for (let depth = 0; depth < 25 && branch && branch.parentElement; depth++) {
      const parent = branch.parentElement;
      if (parent === document.documentElement) break;

      const assistantAfterLastUser = [];
      let sib = branch.nextElementSibling;
      while (sib) {
        if (
          isVisible(sib) &&
          !isChatGptSidebarOrChrome(sib) &&
          !(sib.matches && sib.matches(CHATGPT_USER_SEL)) &&
          !(sib.querySelector && sib.querySelector(CHATGPT_USER_SEL))
        ) {
          const txt = extractChatGptBlockText(sib);
          if (txt) assistantAfterLastUser.push(txt);
        }
        sib = sib.nextElementSibling;
      }

      if (assistantAfterLastUser.length > 0) {
        // Found the exact conversation thread container (`parent`)!
        // Build full transcript in order from the first user-bubble child onward.
        const children = Array.from(parent.children || []);
        const firstUserIdx = children.findIndex(
          (ch) =>
            (ch.matches && ch.matches(CHATGPT_USER_SEL)) ||
            (ch.querySelector && ch.querySelector(CHATGPT_USER_SEL))
        );
        const transcript = [];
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
              transcript.push(userRolePrefix + "\n" + uTxt);
              items.push({ role: "user", text: uTxt, el: ch });
            }
          } else {
            const aTxt = extractChatGptBlockText(ch);
            if (aTxt) {
              transcript.push(aiRolePrefix + "\n" + aTxt);
              items.push({ role: "assistant", text: aTxt, el: ch });
            }
          }
        }

        return {
          lastAnswer: assistantAfterLastUser[assistantAfterLastUser.length - 1],
          fullText: transcript.join("\n\n"),
          items
        };
      }

      branch = parent;
      if (branch === document.body) break;
    }

    return null;
  }

  function extractChatGptAssistantFallback() {
    // Anchor on the verified user bubble (`u=1`) and locate its following assistant sibling block.
    const thread = extractChatGptThreadByUserAnchors();
    if (thread && thread.lastAnswer) {
      return thread.lastAnswer;
    }

    // Fallback: Conversation turn containers that are NOT user turns.
    const turns = keepOutermost(
      queryAllDeep('[data-testid^="conversation-turn-"], main article, [role="article"]')
    ).filter(isVisible);

    const assistantTurns = turns.filter((el) => {
      if (el.getAttribute("data-turn") === "user") return false;
      if (el.querySelector && el.querySelector(CHATGPT_USER_SEL)) return false;
      if (el.querySelector && el.querySelector("#prompt-textarea, form textarea")) return false;
      return true;
    });

    for (let i = assistantTurns.length - 1; i >= 0; i--) {
      const txt = extractChatGptTurnText(assistantTurns[i]);
      if (txt.length > 0) return txt;
    }

    // Fallback: Anchor on the last visible assistant action button (thumbs up / down / read aloud / copy).
    const actionButtons = queryAllDeep("button").filter((btn) => {
      if (!isVisible(btn) || btn.closest("form, nav, header")) return false;
      const meta = [
        btn.getAttribute("data-testid") || "",
        btn.getAttribute("aria-label") || "",
        btn.getAttribute("title") || ""
      ].join(" ");
      return /good-response|bad-response|voice-play|copy-turn|thumb|回复不错|回复不好|好回复|差回复|好评|差评|赞|踩|朗读|播放|收听|复制|Good response|Bad response|Read aloud|Copy/i.test(
        meta
      );
    });

    for (let i = actionButtons.length - 1; i >= 0; i--) {
      let cur = actionButtons[i].parentElement;
      for (let steps = 0; cur && cur !== document.body && steps < 15; steps++) {
        if (isChatGptSidebarOrChrome(cur)) break;
        if (cur.querySelector && cur.querySelector(CHATGPT_USER_SEL)) break;
        const txt = extractChatGptBlockText(cur);
        if (txt.length >= 2) return txt;
        cur = cur.parentElement;
      }
    }

    return "";
  }

  function collectChatGptDebug() {
    try {
      const path = (window.location.pathname || "/").slice(0, 18);
      const uEls = queryAllDeep(CHATGPT_USER_SEL);
      const uVis = uEls.filter(isVisible).length;
      const a = queryAllDeep('[data-message-author-role="assistant"], [data-turn="assistant"]').length;
      const md = queryAllDeep('[class*="MarkdownRoot-"], .markdown, [class*="markdown" i]').length;
      let chain = "";
      if (uEls.length) {
        let p = uEls[uEls.length - 1];
        const hops = [];
        for (let i = 0; i < 10 && p && p.parentElement; i++) {
          const sibCount = p.parentElement.children ? p.parentElement.children.length : 0;
          hops.push(`${p.tagName.toLowerCase()}:${sibCount}`);
          p = p.parentElement;
        }
        chain = " ch=" + hops.join(">");
      }
      return `p=${path} u=${uEls.length}/${uVis} a=${a} md=${md}${chain}`;
    } catch (_) {
      return "";
    }
  }

  function extractLastAnswer(platform, lang = "en") {
    const trimPrefix =
      getPromptLocale(lang) === "zh" ? "[……更早回答已裁剪……]\n" : "[...earlier answer trimmed...]\n";
    const tiers =
      platform === "chatgpt"
        ? [
            '[data-message-author-role="assistant"]',
            '[data-turn="assistant"]',
            '[data-testid*="assistant"]',
            '[data-testid^="conversation-turn-"] .markdown',
            '[data-testid^="conversation-turn-"] [class*="markdown" i]',
            '[class*="MarkdownRoot-"]',
            ".markdown.prose",
            ".markdown"
          ]
        : platform === "gemini"
          ? [
              "model-response",
              "message-content",
              "response-container",
              "structured-content-container",
              ".model-response-text",
              ".markdown-main-panel",
              ".response-content",
              ".markdown"
            ]
          : platform === "doubao"
            ? [
                '[data-testid="receive_message"]',
                '[data-testid="message_text_content"]'
              ]
            : [
                ".ds-markdown",
                '[data-message-author-role="assistant"]',
                "div._4f9bf79"
              ];

    for (const selector of tiers) {
      let nodes = keepOutermost(queryAllDeep(selector));
      if (!nodes.length) continue;

      if (platform === "chatgpt") {
        nodes = nodes.filter(
          (el) =>
            !el.closest('[data-message-author-role="user"], [data-turn="user"], [data-user-message-bubble]') &&
            !el.closest("form, nav")
        );
      }

      const withText = nodes
        .map((el) => ({ el, visible: isVisible(el), text: readNodeText(el, platform) }))
        .filter((item) => item.text.length > 0);

      if (!withText.length) continue;

      const visibleItems = withText.filter((item) => item.visible);
      const pool = visibleItems.length ? visibleItems : withText;
      let answer = pool[pool.length - 1].text;
      if (platform === "chatgpt") answer = cleanChatGptText(answer);
      if (answer) {
        return answer.length > 120000 ? trimPrefix + answer.slice(-120000) : answer;
      }
    }

    if (platform === "chatgpt") {
      const fallback = extractChatGptAssistantFallback();
      if (fallback) {
        return fallback.length > 120000 ? trimPrefix + fallback.slice(-120000) : fallback;
      }
    }

    return "";
  }

  function extractConversation(platform, full, lang = "en") {
    const locale = getPromptLocale(lang);
    const isZh = locale === "zh";
    if (!full) {
      return extractLastAnswer(platform, locale);
    }

    const userRolePrefix = isZh ? "用户：" : "User:";
    const aiRolePrefix = isZh ? "AI：" : "Assistant:";
    const trimPrefix = isZh ? "[……更早对话已裁剪……]\n" : "[...earlier conversation trimmed...]\n";

    const sites =
      platform === "chatgpt"
        ? [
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

    let text = "";
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const els = queryAllDeep(s.u + ", " + s.a);
      if (els.length) {
        const seen = [];
        const out = [];
        els.forEach((el) => {
          for (let j = 0; j < seen.length; j++) {
            if (seen[j].contains(el)) return;
          }
          seen.push(el);
          const role = el.matches(s.u) ? userRolePrefix : aiRolePrefix;
          const chunk = readNodeText(el, platform);
          if (chunk) out.push(role + "\n" + chunk);
        });
        if (
          (platform === "doubao" || platform === "deepseek" || platform === "chatgpt") &&
          (!out.some((x) => x.startsWith(userRolePrefix)) || !out.some((x) => x.startsWith(aiRolePrefix)))
        ) {
          text = "";
          continue;
        }
        text = out.join("\n\n");
        if (text.length >= 20) break;
      }
    }
    if (!text && platform === "chatgpt") {
      const thread = extractChatGptThreadByUserAnchors(locale);
      if (thread && thread.fullText) {
        text = thread.fullText;
      }
    }
    if (!text && platform === "chatgpt") {
      const turns = keepOutermost(
        queryAllDeep('[data-testid^="conversation-turn-"], main article, [role="article"]')
      ).filter(isVisible);
      const out = [];
      for (const el of turns) {
        if (el.querySelector && el.querySelector("#prompt-textarea, form textarea")) continue;
        const isUser =
          el.getAttribute("data-turn") === "user" ||
          !!(el.querySelector && el.querySelector(CHATGPT_USER_SEL));
        const chunk = isUser
          ? cleanChatGptText(el.innerText || el.textContent || "")
          : extractChatGptTurnText(el);
        if (chunk) out.push((isUser ? userRolePrefix : aiRolePrefix) + "\n" + chunk);
      }
      text = out.join("\n\n");
    }
    return text.length > 120000 ? trimPrefix + text.slice(-120000) : text;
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
      clearTimeout(timer);
      if (!resp.ok) return null;
      const blob = await resp.blob();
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
    if (!el || !el.querySelectorAll || budgetRef.remaining <= 0) return [];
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
      if (uniqueImgs.length >= budgetRef.remaining) break;
      const src = img.currentSrc || img.src || "";
      if (!src || seenSrc.has(src)) continue;
      seenSrc.add(src);
      uniqueImgs.push(img);
    }
    if (!uniqueImgs.length) return [];

    const results = await Promise.all(uniqueImgs.map((img) => captureImageSafe(img)));
    const out = results.filter(Boolean);
    budgetRef.remaining = Math.max(0, budgetRef.remaining - out.length);
    return out;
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

  function extractRichBlocks(el, platform, fallbackText) {
    const cleanFallback = compactWhitespace(fallbackText);
    if (!el || !el.querySelectorAll) {
      return cleanFallback ? [{ type: "text", text: cleanFallback }] : [];
    }

    let contentRoot = el;
    if (platform === "doubao" && el.querySelector) {
      const inner = el.querySelector('[data-testid="message_text_content"]');
      if (inner) contentRoot = inner;
    } else if (platform === "gemini" && el.querySelector) {
      const inner = el.querySelector("message-content, .markdown-main-panel, .model-response-text, .markdown");
      if (inner && (inner.innerText || "").trim().length > 0) contentRoot = inner;
    }

    const tables = keepOutermost(queryAllDeep("table", contentRoot)).filter(isVisible);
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

  function isPageStreaming() {
    const stopButtons = queryAllDeep("button").filter((btn) => {
      if (!isVisible(btn) || btn.closest("nav, header")) return false;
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
    return stopButtons.length > 0;
  }

  /* ================= REAL-TIME MESSAGE TIMESTAMP TRACKER ================= */
  const TS_STORAGE_KEY = "aiPingPongMsgTimestamps";
  const tsMap = new Map();
  const baselineKeys = new Set();
  let baselineCaptured = false;
  let tsLoaded = false;
  let tsSaveTimer = null;

  function makeMsgKey(platform, role, text) {
    const norm = String(text || "")
      .replace(/\s+/g, "")
      .replace(/[，。！？、；：“”‘’（）()【】\[\].,!?:;"'`\-—…·•*#]/g, "")
      .toLowerCase()
      .slice(0, 72);
    if (norm.length < 4) return "";
    return `${platform}|${role}|${norm}`;
  }

  function loadTimestamps() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(TS_STORAGE_KEY, (data) => {
          const obj = data && data[TS_STORAGE_KEY];
          if (obj && typeof obj === "object") {
            for (const [k, v] of Object.entries(obj)) {
              if (typeof v === "number" && v > 0) tsMap.set(k, v);
            }
          }
          tsLoaded = true;
          resolve();
        });
      } catch (_) {
        tsLoaded = true;
        resolve();
      }
    });
  }

  function scheduleSaveTimestamps() {
    if (tsSaveTimer) return;
    tsSaveTimer = setTimeout(() => {
      tsSaveTimer = null;
      try {
        // Keep the latest 600 timestamp entries to avoid storage bloat
        const entries = Array.from(tsMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 600);
        const obj = Object.fromEntries(entries);
        chrome.storage.local.set({ [TS_STORAGE_KEY]: obj });
      } catch (_) {}
    }, 800);
  }

  function collectRawMessageItemsSync(platform) {
    let rawItems = [];

    const sites =
      platform === "chatgpt"
        ? [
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
      const els = queryAllDeep(s.u + ", " + s.a);
      if (!els.length) continue;
      const seen = [];
      const collected = [];
      els.forEach((el) => {
        for (let j = 0; j < seen.length; j++) {
          if (seen[j].contains(el)) return;
        }
        seen.push(el);
        const role = el.matches(s.u) ? "user" : "assistant";
        let txt = readNodeText(el, platform);
        if (platform === "chatgpt") txt = cleanChatGptText(txt);
        if (txt) collected.push({ role, text: txt, el });
      });
      const hasUser = collected.some((x) => x.role === "user");
      const hasAssistant = collected.some((x) => x.role === "assistant");
      if (hasUser && hasAssistant) {
        rawItems = collected;
        break;
      }
      if (!rawItems.length && collected.length && platform !== "chatgpt") {
        rawItems = collected;
      }
    }

    if (!rawItems.length && platform === "chatgpt") {
      const thread = extractChatGptThreadByUserAnchors();
      if (thread && thread.items && thread.items.length) {
        rawItems = thread.items;
      }
    }

    if (!rawItems.length) {
      const last = extractLastAnswer(platform);
      if (last) {
        rawItems = [{ role: "assistant", text: last, el: null }];
      }
    }

    return rawItems;
  }

  function scanMessagesForTimestamps(platform, isBaseline = false) {
    if (!platform) return;
    const items = collectRawMessageItemsSync(platform);
    const now = Date.now();
    let changed = false;

    for (const item of items) {
      const key = makeMsgKey(platform, item.role, item.text);
      if (!key) continue;
      if (isBaseline) {
        baselineKeys.add(key);
      } else if (!baselineKeys.has(key) && !tsMap.has(key)) {
        tsMap.set(key, now);
        changed = true;
      }
    }

    if (isBaseline) baselineCaptured = true;
    if (changed) scheduleSaveTimestamps();
  }

  function startTimestampObserver(platform) {
    if (!platform) return;
    loadTimestamps().then(() => {
      setTimeout(() => scanMessagesForTimestamps(platform, true), 1400);

      let scanTimer = null;
      const triggerScan = () => {
        if (!baselineCaptured) return;
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
          scanTimer = null;
          scanMessagesForTimestamps(platform, false);
        }, 900);
      };

      try {
        const observer = new MutationObserver(triggerScan);
        const root = document.body || document.documentElement;
        if (root) {
          observer.observe(root, { childList: true, subtree: true });
        }
      } catch (_) {}
    });
  }

  async function extractStructuredMessages(platform) {
    if (!tsLoaded) await loadTimestamps();
    const rawItems = collectRawMessageItemsSync(platform);
    const streaming = isPageStreaming();

    const imageBudget = { remaining: 10 };
    const messages = [];
    for (const item of rawItems) {
      const blocks = extractRichBlocks(item.el, platform, item.text);
      const compactText = blocks
        .map((b) =>
          b.type === "table"
            ? [b.headers.join(" | "), ...b.rows.map((r) => r.join(" | "))].filter(Boolean).join("\n")
            : b.text
        )
        .filter(Boolean)
        .join("\n\n");
      const images = item.el ? await extractImagesFromElement(item.el, imageBudget) : [];
      const key = makeMsgKey(platform, item.role, item.text);
      const timestamp = key && tsMap.has(key) ? tsMap.get(key) : null;
      messages.push({
        role: item.role,
        text: compactText || compactWhitespace(item.text),
        blocks,
        images,
        timestamp
      });
    }

    return {
      ok: true,
      platform,
      title: cleanPageTitle(platform),
      url: window.location.href,
      streaming,
      messages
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

    for (let i = 0; i < sels.length; i++) {
      const all = queryAllDeep(sels[i]);
      const candidates = all.filter(isVisible);
      if (candidates.length > 0) return candidates[candidates.length - 1];
      if (all.length > 0) return all[all.length - 1];
    }
    return null;
  }

  function getElementText(el) {
    if (!el) return "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      return (el.value || "").trim();
    }
    return (el.innerText || el.textContent || "").trim();
  }

  function insertTextIntoInput(platform, text, full, lang = "en") {
    const isZh = getPromptLocale(lang) === "zh";
    const prefix = full
      ? isZh
        ? "以下是另一位 AI 助手与用户的对话记录（保留较新部分），请在此基础上继续讨论或补充你的观点，无需从头解释：\n\n---对话记录---\n"
        : "Below is a conversation transcript between a user and another AI assistant (most recent part). Please continue the discussion or add your perspective from here without starting over:\n\n---TRANSCRIPT---\n"
      : isZh
        ? "请只针对以下这条最近的回答继续讨论，不要引入更早上下文：\n\n"
        : "Please continue the discussion based only on the latest reply below, without pulling in earlier context:\n\n";
    const payload = prefix + text;

    const el = findInputElement(platform);
    if (!el) return "NOINPUT";
    if (getElementText(el)) return "DRAFT";

    el.focus();

    let inserted = false;
    try {
      inserted = document.execCommand("insertText", false, payload);
    } catch (_) {
      inserted = false;
    }

    if (!inserted || !getElementText(el)) {
      if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) {
          setter.call(el, payload);
        } else {
          el.value = payload;
        }
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (el.isContentEditable) {
        el.textContent = payload;
        el.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            cancelable: true,
            inputType: "insertText",
            data: payload
          })
        );
      }
    }

    return getElementText(el) ? "OK" : "FAILED";
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== HOST_ORIGIN) return;
    const msg = event.data;
    if (!msg || msg.source !== "ai-ping-pong-host") return;

    const platform = msg.platform || detectPlatform();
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
        reply({ ok: true, platform, url: window.location.href });
      } else if (msg.action === "EXTRACT") {
        const text = extractConversation(platform, Boolean(msg.full), msg.lang);
        const debug = !text && platform === "chatgpt" ? collectChatGptDebug() : "";
        reply({ ok: true, text, debug });
      } else if (msg.action === "EXTRACT_STRUCTURED") {
        extractStructuredMessages(platform)
          .then((res) => reply(res))
          .catch((err) => reply({ ok: false, error: err && err.message ? err.message : String(err) }));
      } else if (msg.action === "INSERT") {
        const status = insertTextIntoInput(platform, String(msg.text || ""), Boolean(msg.full), msg.lang);
        reply({ ok: true, status });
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
