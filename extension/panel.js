(() => {
  "use strict";

  const I18N = globalThis.AiPingPongI18n || {
    LANG_STORAGE_KEY: "aiPingPongLang",
    resolveLang: () => "en",
    normalizePref: (p) => (p === "zh" || p === "en" ? p : "auto"),
    detectSystemLang: () => "en",
    getPlatformLabel: (id) => ({ chatgpt: "ChatGPT", gemini: "Gemini", doubao: "Doubao", deepseek: "DeepSeek" }[id] || id),
    t: (_, k) => k,
    applyDomTranslations: () => {}
  };

  const PLATFORMS = {
    chatgpt: { url: "https://chatgpt.com/", color: "#10a37f" },
    gemini: { url: "https://gemini.google.com/", color: "#4285f4" },
    doubao: { url: "https://www.doubao.com/chat/", color: "#ff6b35" },
    deepseek: { url: "https://chat.deepseek.com/", color: "#4f6ef7" }
  };

  const STORAGE_KEY = "aiPingPongSelection";
  const SCALE_KEY = "aiPingPongScale";
  const LANG_KEY = I18N.LANG_STORAGE_KEY;
  const ALLOWED_SCALES = [0.78, 0.88, 1];
  const selected = { left: "chatgpt", right: "gemini" };
  let currentScale = 0.88;
  let langPref = "auto";
  let currentLang = I18N.resolveLang("auto");
  const frames = { left: {}, right: {} };
  const relayHistory = [];
  const pending = new Map();
  let paneVersion = 0;
  const paneOrigins = new WeakMap();
  const trustedOrigin = (id, origin) => origin === new URL(PLATFORMS[id].url).origin ||
    (id === "chatgpt" && origin === "https://chat.openai.com") ||
    (id === "doubao" && origin === "https://doubao.com");

  function syncPane(frame) {
    const active = frame.classList.contains("is-active");
    frame.contentWindow?.postMessage({
      source: "ai-ping-pong-host", action: "ACTIVE", platform: frame.dataset.platform,
      active, version: paneVersion
    }, paneOrigins.get(frame) || new URL(frame.src).origin);
  }

  function invalidatePanes() {
    paneVersion++;
    for (const slot of Object.values(frames)) {
      for (const frame of Object.values(slot)) syncPane(frame);
    }
  }

  function pruneHistory() {
    const cutoff = Date.now() - 3600000;
    let budget = 480000;
    for (let i = relayHistory.length - 1; i >= 0; i--) {
      const rec = relayHistory[i];
      budget -= rec.payload.length;
      if (budget < 0 || rec.ts < cutoff || relayHistory.length - i > 24) {
        relayHistory.splice(0, i + 1);
        break;
      }
    }
  }
  let toastTimer = null;

  function tr(key, params) {
    return I18N.t(currentLang, key, params);
  }

  function platformLabel(id, lang = currentLang) {
    return I18N.getPlatformLabel(id, lang);
  }

  function sideLabel(side, capitalized = false) {
    if (capitalized) {
      return tr(side === "left" ? "sideLeftCap" : "sideRightCap");
    }
    return tr(side === "left" ? "sideLeft" : "sideRight");
  }

  function updatePicker(side) {
    const suffix = side === "left" ? "L" : "R";
    const id = selected[side];
    const trigger = document.getElementById("select" + suffix);
    trigger.querySelector("img").src = "icons/" + id + ".svg";
    trigger.querySelector("span").textContent = platformLabel(id);
    trigger.setAttribute("aria-label", tr(side === "left" ? "selectLeftAria" : "selectRightAria") + " · " + platformLabel(id));
    for (const option of document.getElementById("models" + suffix).children) {
      option.setAttribute("aria-selected", String(option.value === id));
      option.querySelector("span").textContent = platformLabel(option.value);
    }
  }

  function initPicker(side, suffix) {
    const trigger = document.getElementById("select" + suffix);
    const menu = document.getElementById("models" + suffix);
    const wrap = trigger.parentElement;
    const options = Object.keys(PLATFORMS).map(id => {
      const option = document.getElementById("modelOption").content.firstElementChild.cloneNode(true);
      option.value = id;
      option.querySelector("img").src = "icons/" + id + ".svg";
      option.addEventListener("click", () => {
        if (selected[side] !== id) switchPlatform(side, id);
        close(true);
      });
      menu.append(option);
      return option;
    });

    function close(restoreFocus = false) {
      if (menu.hidden) return;
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (restoreFocus) trigger.focus();
    }
    function openAt(index) {
      trigger.setAttribute("aria-expanded", "true");
      menu.hidden = false;
      options[index].focus();
    }
    const current = () => options.findIndex(option => option.value === selected[side]);
    trigger.addEventListener("click", () => menu.hidden ? openAt(current()) : close(true));
    wrap.addEventListener("keydown", e => {
      if (e.key === "Escape" && !menu.hidden) {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.key === "Tab") {
        close(true);
        return;
      }
      const index = options.indexOf(e.target);
      const n = options.length;
      let next;
      if (e.key === "Home") next = 0;
      else if (e.key === "End") next = n - 1;
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        next = index < 0 ? current() : (index + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      } else return;
      e.preventDefault();
      openAt(next);
    });
    const dismiss = e => { if (!wrap.contains(e.target)) close(); };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("blur", () => close());
  }

  function applyLanguage(pref, persist = false) {
    langPref = I18N.normalizePref(pref);
    currentLang = I18N.resolveLang(langPref);
    if (typeof document !== "undefined") {
      document.title = tr("panelDocTitle");
      I18N.applyDomTranslations(currentLang, document);
      updatePicker("left");
      updatePicker("right");
      updateActionTitles();
      document.querySelectorAll(".lang-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.langPref === langPref);
      });
      const hintEl = document.getElementById("langHint");
      if (hintEl) {
        if (langPref === "auto") {
          const sysLang = I18N.detectSystemLang();
          hintEl.textContent = tr(sysLang === "zh" ? "langAutoHintZh" : "langAutoHintEn");
        } else {
          hintEl.textContent = "";
        }
      }
    }
    if (persist) {
      try {
        chrome.storage.local.set({ [LANG_KEY]: langPref });
      } catch (_) {}
    }
  }

  function showToast(message, kind = "ok") {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.className = kind === "warn" ? "warn" : kind === "err" ? "err" : "";
    el.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.style.display = "none";
    }, 3200);
  }

  function saveSelection() {
    try {
      chrome.storage.local.set({
        [STORAGE_KEY]: { left: selected.left, right: selected.right }
      });
    } catch (_) {}
  }

  function loadSelection() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([STORAGE_KEY, SCALE_KEY, LANG_KEY], (data) => {
          const saved = data && data[STORAGE_KEY];
          if (saved) {
            if (PLATFORMS[saved.left]) selected.left = saved.left;
            if (PLATFORMS[saved.right]) selected.right = saved.right;
          }
          const savedScale = Number(data && data[SCALE_KEY]);
          if (ALLOWED_SCALES.includes(savedScale)) {
            currentScale = savedScale;
          }
          langPref = I18N.normalizePref(data && data[LANG_KEY]);
          currentLang = I18N.resolveLang(langPref);
          resolve();
        });
      } catch (_) {
        resolve();
      }
    });
  }

  function applyScale(scale, persist = true) {
    if (!ALLOWED_SCALES.includes(scale)) return;
    currentScale = scale;
    document.documentElement.style.setProperty("--pane-scale", String(scale));
    document.querySelectorAll(".zoom-btn").forEach((btn) => {
      const btnScale = Number(btn.dataset.scale);
      btn.classList.toggle("active", btnScale === scale);
      btn.setAttribute("aria-pressed", String(btnScale === scale));
    });
    if (persist) {
      try {
        chrome.storage.local.set({ [SCALE_KEY]: scale });
      } catch (_) {}
    }
  }

  function getFrame(side, id) {
    if (frames[side][id]) return frames[side][id];
    const iframe = document.createElement("iframe");
    iframe.src = PLATFORMS[id].url;
    iframe.addEventListener("load", () => {
      if (iframe.classList.contains("is-active")) invalidatePanes();
    });
    iframe.dataset.side = side;
    iframe.dataset.platform = id;
    frames[side][id] = iframe;
    return iframe;
  }

  function switchPlatform(side, id, persist = true) {
    if (!PLATFORMS[id]) return;
    selected[side] = id;
    updatePicker(side);
    document.getElementById(side === "left" ? "paneL" : "paneR").style.setProperty("--tone", PLATFORMS[id].color);
    const slot = document.getElementById(side === "left" ? "slotL" : "slotR");
    const frame = getFrame(side, id);
    if (frame.parentElement !== slot) {
      slot.appendChild(frame);
    }
    for (const child of slot.children) {
      const isActive = child === frame;
      child.classList.toggle("is-active", isActive);
      child.classList.toggle("is-hidden", !isActive);
    }
    invalidatePanes();
    updateActionTitles();
    if (persist) saveSelection();
  }

  async function navigatePane(side, external) {
    const id = selected[side];
    const frame = frames[side][id];
    const version = paneVersion;
    let info;
    try { info = await sendFrameRequest(frame, { action: "PING", platform: id }, 1600); } catch (_) {}
    if (version !== paneVersion) return;
    let url;
    try {
      const current = new URL(info.url);
      if (trustedOrigin(id, current.origin) && !current.username && !current.password) url = current.href;
    } catch (_) {}
    if (external) {
      chrome.tabs.create({ url: url || PLATFORMS[id].url });
      return;
    }
    if (info?.draft) return showToast(tr("toastDraftBlocked", { side: sideLabel(side), platform: platformLabel(id) }), "warn");
    if (!url && !confirm(tr("reloadHome"))) return;
    invalidatePanes();
    frame.src = url || PLATFORMS[id].url;
    showToast(tr("toastRefreshing", { platform: platformLabel(id) }));
  }

  async function togglePaneSidebar(side) {
    const id = selected[side];
    const frame = frames[side][id];
    if (!frame) return;
    try {
      const res = await sendFrameRequest(
        frame,
        { action: "TOGGLE_SIDEBAR", platform: id },
        3000
      );
      if (!res || !res.ok || !res.toggled) {
        showToast(tr("toastSidebarNotFound", { platform: platformLabel(id) }), "warn");
      }
    } catch (_) {
      showToast(tr("toastPageNotReady", { platform: platformLabel(id) }), "warn");
    }
  }

  function sendFrameRequest(iframe, payload, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (!iframe || !iframe.contentWindow) {
        reject(new Error("FRAME_NOT_READY"));
        return;
      }
      const reqId = crypto.randomUUID();
      const origin = paneOrigins.get(iframe) || new URL(iframe.src).origin;
      const timer = setTimeout(() => {
        pending.delete(reqId);
        reject(new Error("TIMEOUT"));
      }, timeoutMs);

      pending.set(reqId, {
        sourceWindow: iframe.contentWindow, origin, platform: payload.platform,
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });

      try {
        iframe.contentWindow.postMessage(
          {
            source: "ai-ping-pong-host",
            reqId,
            ...payload
          },
          origin
        );
      } catch (err) {
        clearTimeout(timer);
        pending.delete(reqId);
        reject(err);
      }
    });
  }

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || msg.source !== "ai-ping-pong-frame") return;

    if (msg.type === "READY") {
      for (const slot of Object.values(frames)) {
        const frame = slot[msg.platform];
        if (frame?.contentWindow === event.source && trustedOrigin(msg.platform, event.origin)) {
          paneOrigins.set(frame, event.origin);
          syncPane(frame);
          return;
        }
      }
    }
    if (msg.reqId && pending.has(msg.reqId)) {
      const entry = pending.get(msg.reqId);
      if (entry.sourceWindow !== event.source || entry.origin !== event.origin || entry.platform !== msg.platform) return;
      pending.delete(msg.reqId);
      entry.resolve(msg.result);
    }
  });

  function prepareFull(result, side, platform, lang) {
    pruneHistory();
    const previous = relayHistory.filter((r) => r.dstSide === side && r.dstPlatform === platform);
    let count = 0;
    const shorter = result.records.map((item) => {
      if (item.role !== "user") return item.heading + item.text;
      const matched = previous.findLast((r) => item.text.includes(r.payload));
      if (!matched) return item.heading + item.text;
      count++;
      const note = lang === "zh" ? "［已转发的内容略］" : "[Earlier relay omitted]";
      return item.heading + item.text.replace(matched.payload, () => note);
    }).join("\n\n");
    return count && confirm(tr("shorten", { count })) ? shorter : result.text;
  }

  async function share(reverse, full = false) {
    const version = paneVersion;
    const lang = currentLang;
    const srcSide = reverse ? "right" : "left";
    const dstSide = reverse ? "left" : "right";
    const srcId = selected[srcSide];
    const dstId = selected[dstSide];
    const srcFrame = frames[srcSide][srcId];
    const dstFrame = frames[dstSide][dstId];

    if (!srcFrame || !dstFrame) {
      showToast(tr("toastEnsureBothPanes"), "warn");
      return;
    }

    const buttons = ["btnShareLR", "btnShareRL", "btnFullLR", "btnFullRL"].map((id) =>
      document.getElementById(id)
    );
    buttons.forEach((b) => (b.disabled = true));

    const srcSideLabel = sideLabel(srcSide);
    const dstSideLabel = sideLabel(dstSide);
    const srcSideCap = sideLabel(srcSide, true);
    const dstSideCap = sideLabel(dstSide, true);
    const srcPlat = platformLabel(srcId);
    const dstPlat = platformLabel(dstId);
    let slowTimer = setTimeout(() => {
      showToast(tr("toastExtractingSlow", { side: srcSideLabel, platform: srcPlat }), "ok");
    }, 800);
    const clearSlowTimer = () => {
      if (slowTimer) {
        clearTimeout(slowTimer);
        slowTimer = null;
      }
    };

    try {
      let extractRes;
      try {
        const [source, target] = await Promise.all([
          sendFrameRequest(srcFrame, { action: "EXTRACT", platform: srcId, full, lang }),
          sendFrameRequest(dstFrame, { action: "PING", platform: dstId }, 4500)
            .catch(() => { throw new Error("TARGET_TIMEOUT"); })
        ]);
        extractRes = source;
        extractRes.targetKey = target.key;
      } catch (err) {
        clearSlowTimer();
        if (err.message === "TARGET_TIMEOUT") {
          return showToast(tr("toastDstTimeout", { side: dstSideLabel, sideCap: dstSideCap, platform: dstPlat }), "warn");
        }
        if (err.message === "TIMEOUT") {
          showToast(
            tr("toastSrcTimeout", { side: srcSideLabel, sideCap: srcSideCap, platform: srcPlat }),
            "warn"
          );
          return;
        }
        throw err;
      }

      if (!extractRes || !extractRes.ok) {
        clearSlowTimer();
        showToast(
          tr("toastReadFailed", {
            side: srcSideLabel,
            platform: srcPlat,
            error: extractRes?.error || tr("unknownError")
          }),
          "err"
        );
        return;
      }

      clearSlowTimer();
      if (version !== paneVersion) return showToast(tr("changedPane"), "warn");
      if (extractRes.pending) {
        if (extractRes.missing === "user") return showToast(tr("noReplyAfterPrompt"), "warn");
        if (extractRes.missing === "assistant") return showToast(tr("emptyReply"), "warn");
        return showToast(tr("waitReply"), "warn");
      }
      if (extractRes.trimmed && !confirm(tr("trimNotice"))) return;
      const text = full && extractRes.text ? prepareFull(extractRes, srcSide, srcId, lang) : extractRes.text;
      if (!text) {
        clearSlowTimer();
        const diag = extractRes.debug ? ` [${extractRes.debug}]` : "";
        showToast(
          tr(full ? "toastNoFullConv" : "toastNoLastReply", {
            side: srcSideLabel,
            platform: srcPlat,
            diag
          }),
          "warn"
        );
        return;
      }

      let insertRes;
      try {
        const check = await sendFrameRequest(srcFrame, { action: "PING", platform: srcId }, 3000);
        if (version !== paneVersion || check.key !== extractRes.key || !extractRes.targetKey) {
          return showToast(tr("changedPane"), "warn");
        }
        slowTimer = setTimeout(() => showToast(tr("writing")), 400);
        insertRes = await sendFrameRequest(
          dstFrame,
          {
            action: "INSERT",
            platform: dstId,
            text,
            full,
            lang, version, key: extractRes.targetKey, expires: Date.now() + 4000
          },
          15000
        );
      } catch (err) {
        clearSlowTimer();
        if (err.message === "TIMEOUT") {
          showToast(
            tr("toastDstTimeout", { side: dstSideLabel, sideCap: dstSideCap, platform: dstPlat }),
            "warn"
          );
          return;
        }
        throw err;
      }

      clearSlowTimer();
      const status = insertRes && insertRes.ok ? insertRes.status : "FAILED";
      if (status === "OK" && insertRes.actual) {
        relayHistory.push({
          ts: Date.now(),
          srcSide,
          srcPlatform: srcId,
          dstSide,
          dstPlatform: dstId,
          full,
          payload: insertRes.actual
        });
        pruneHistory();
        if (version === paneVersion && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          dstFrame.closest(".pane").animate(
            [{ outline: "3px solid var(--arrow)", outlineOffset: "-3px" },
             { outline: "3px solid transparent", outlineOffset: "-3px" }],
            { duration: 650 }
          );
        }
        showToast(
          tr("toastInsertedOk", {
            srcSide: srcSideLabel,
            srcPlatform: srcPlat,
            dstSide: dstSideLabel,
            dstPlatform: dstPlat
          }),
          "ok"
        );
      } else if (status === "STALE" || status === "CHECK" || status === "LIMIT") {
        showToast(tr({ STALE: "changedPane", CHECK: "checkDraft", LIMIT: "tooLong" }[status]), "warn");
      } else if (status === "DRAFT") {
        showToast(tr("toastDraftBlocked", { side: dstSideLabel, platform: dstPlat }), "warn");
      } else if (status === "NOINPUT") {
        showToast(tr("toastNoInput", { side: dstSideLabel, platform: dstPlat }), "warn");
      } else {
        showToast(tr("toastInsertFailed", { side: dstSideLabel, platform: dstPlat }), "err");
      }
    } catch (err) {
      clearSlowTimer();
      showToast(
        tr("toastShareFailed", { error: err && err.message ? err.message : String(err) }),
        "err"
      );
    } finally {
      clearSlowTimer();
      buttons.forEach((b) => (b.disabled = false));
    }
  }

  function relayText(text) {
    return (text || "").replace(/\r\n?/g, "\n").replace(/\n+/g, "\n").trim();
  }

  function makeSnippet(text, maxLen = 28) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length <= maxLen) return clean;
    return clean.slice(0, maxLen) + "…";
  }

  function stripRelayPrefixes(text) {
    let raw = String(text || "").trim();
    let hadRelayPrefix = false;
    let isTranscriptForward = false;
    let userPrefixBeforeTranscript = "";

    const transcriptMarkers = [
      "以下是另一位 AI 助手与用户的对话记录（保留较新部分），请在此基础上继续讨论或补充你的观点，无需从头解释：",
      "Below is a conversation transcript between a user and another AI assistant (most recent part). Please continue the discussion or add your perspective from here without starting over:",
      "You are taking over an in-progress conversation from another AI assistant whose usage limit was reached. Below is the transcript (most recent part). Continue the work from where it left off — do not restart or re-explain."
    ];
    const matches = transcriptMarkers.map(marker => ({
      start: raw.indexOf(marker), length: marker.length, full: true
    }));
    const single = raw.match(/请只针对以下这条最近的回答继续讨论，不要引入更早上下文：|Please continue the discussion based only on the latest reply below,\s*without pulling in earlier context:/i);
    if (single) matches.push({ start: single.index, length: single[0].length, full: false });
    const first = matches.filter(m => m.start >= 0).sort((a,b) => a.start - b.start)[0];
    if (first) {
      hadRelayPrefix = true;
      isTranscriptForward = first.full;
      userPrefixBeforeTranscript = raw.slice(0, first.start).trim();
      raw = raw.slice(first.start + first.length).trim();
      if (first.full) raw = raw.replace(/^---(对话记录|TRANSCRIPT)---\s*/i, "").trim();
    }
    return {
      body: raw,
      hadRelayPrefix,
      isTranscriptForward,
      userPrefixBeforeTranscript
    };
  }

  // Only remove an exact, identifiable transfer. An uncertain match stays visible.
  function matchRelay(stripped, streams, dest) {
    if (!stripped.hadRelayPrefix) return null;
    const body = relayText(stripped.body);
    const candidates = [];
    for (const stream of streams) {
      if (stream === dest) continue;
      const zh = /^(用户|AI)：/.test(body);
      let transcript = "";
      for (const m of stream.msgs) {
        const text = relayText(m.original);
        if (stripped.isTranscriptForward) {
          const label = m.role === "user" ? (zh ? "用户：" : "User:") : (zh ? "AI：" : "Assistant:");
          transcript += (transcript ? "\n" : "") + label + "\n" + text;
        }
        if (!text || m.role !== "assistant") continue;
        const candidate = stripped.isTranscriptForward && body !== text ? transcript : text;
        if (body.startsWith(candidate)) {
          candidates.push({ m, length: candidate.length, extra: body.slice(candidate.length).trim() });
        }
      }
    }
    candidates.sort((a, b) => b.length - a.length);
    if (!candidates.length || candidates[1]?.length === candidates[0].length) return null;
    return candidates[0];
  }

  function buildRoundtableExport(streams, captureSummary = []) {
    // Deduplicate identical streams (e.g. same ChatGPT conversation opened on both sides)
    const uniqueStreams = [];
    const seenStreamKeys = new Set();
    for (const s of streams) {
      if (!s || !Array.isArray(s.messages) || s.messages.length === 0) continue;
      const sig = JSON.stringify([s.platform, s.url, s.messages.map(m => [m.role, m.text, m.blocks, m.images])]);
      if (s.url && seenStreamKeys.has(sig)) continue;
      seenStreamKeys.add(sig);
      uniqueStreams.push(s);
    }

    if (!uniqueStreams.length) return null;

    // Assign stable IDs to all raw messages
    let idSeq = 0;
    const preparedStreams = uniqueStreams.map((stream, sIdx) => {
      const msgs = stream.messages.map((m, mIdx) => {
        const node = {
          id: `m_${++idSeq}`,
          streamIdx: sIdx,
          msgIdx: mIdx,
          side: stream.side,
          platform: stream.platform,
          platformLabel: platformLabel(stream.platform),
          platformColor: PLATFORMS[stream.platform]?.color || "#64748b",
          role: m.role,
          text: m.text,
          blocks: Array.isArray(m.blocks) && m.blocks.length ? m.blocks : [{ type: "text", text: m.text }],
          images: Array.isArray(m.images) ? m.images : [],
          timestamp: typeof m.timestamp === "number" && m.timestamp > 0 ? m.timestamp : null,
          original: m.text,
          timeSource: m.timeSource || "unknown",
          replyTo: null,
          folded: false
        };
        return node;
      });
      return { ...stream, streamIdx: sIdx, msgs };
    });

    // Detect forwarded messages across streams and fold pure forwards into light reply badges
    for (const stream of preparedStreams) {
      for (let i = 0; i < stream.msgs.length; i++) {
        const uNode = stream.msgs[i];
        if (uNode.role !== "user") continue;

        const stripped = stripRelayPrefixes(uNode.text);
        const match = matchRelay(stripped, preparedStreams, stream);
        if (!match) continue;
        const matched = match.m;
        const extra = [stripped.userPrefixBeforeTranscript, match.extra].filter(Boolean).join("\n\n");

        const replyInfo = {
          targetId: matched.id,
          platform: matched.platform,
          platformLabel: matched.platformLabel,
          platformColor: matched.platformColor,
          snippet: makeSnippet(matched.text, 28)
        };

        const nextNode = stream.msgs[i + 1];
        if (!extra && !uNode.images.length && nextNode && nextNode.role === "assistant") {
          // Pure forward: fold this duplicate user bubble into a light reply badge on the responding AI card
          uNode.folded = true;
          nextNode.replyTo = replyInfo;
        } else {
          // User added their own follow-up question: keep only the follow-up + attach reply badge
          if (extra) {
            uNode.text = extra;
          } else {
            uNode.text = tr("forwardedPlaceholder", {
              platform: stream.platformLabel || platformLabel(stream.platform)
            });
            uNode.forwardedPlaceholder = true;
          }
          uNode.blocks = [{ type: "text", text: uNode.text }, ...uNode.images.map((im, index) => ({ type: "image", index }))];
          uNode.replyTo = replyInfo;
        }
      }
    }

    // Build causal units and sort topologically so multi-model ping-pong reads in true discussion order
    const activeNodes = [];
    const nodeById = new Map();
    const deps = new Map();

    for (const stream of preparedStreams) {
      let prevId = null;
      for (const node of stream.msgs) {
        if (node.folded) continue;
        activeNodes.push(node);
        nodeById.set(node.id, node);
        const set = new Set();
        if (prevId) set.add(prevId);
        if (node.replyTo && node.replyTo.targetId && node.replyTo.targetId !== node.id) {
          set.add(node.replyTo.targetId);
        }
        deps.set(node.id, set);
        prevId = node.id;
      }
    }

    // Remove any dependency pointing to a folded/missing node
    for (const set of deps.values()) {
      for (const d of Array.from(set)) {
        if (!nodeById.has(d)) set.delete(d);
      }
    }

    // Kahn's topological sort prioritizing root conversations (streams that are replied TO come first!)
    const incomingReplyCount = new Map();
    for (const s of preparedStreams) incomingReplyCount.set(s.streamIdx, 0);
    for (const n of activeNodes) {
      if (n.replyTo && nodeById.has(n.replyTo.targetId)) {
        const target = nodeById.get(n.replyTo.targetId);
        incomingReplyCount.set(target.streamIdx, (incomingReplyCount.get(target.streamIdx) || 0) + 1);
      }
    }

    const ordered = [];
    const placed = new Set();
    while (ordered.length < activeNodes.length) {
      const ready = activeNodes.filter((n) => {
        if (placed.has(n.id)) return false;
        const need = deps.get(n.id);
        for (const d of need) {
          if (!placed.has(d)) return false;
        }
        return true;
      });

      let pick = null;
      if (ready.length > 0) {
        ready.sort((a, b) => {
          // 1. If both have real timestamps, sort strictly chronologically
          if (a.timestamp && b.timestamp && a.timestamp !== b.timestamp) {
            return a.timestamp - b.timestamp;
          }
          // 2. Historical messages (no timestamp) appear before newly observed timestamped messages
          if (!a.timestamp && b.timestamp) return -1;
          if (a.timestamp && !b.timestamp) return 1;
          // 3. Otherwise use causal reply structure
          const aHasReplyDep = a.replyTo ? 1 : 0;
          const bHasReplyDep = b.replyTo ? 1 : 0;
          if (aHasReplyDep !== bHasReplyDep) return aHasReplyDep - bHasReplyDep;
          const aScore = incomingReplyCount.get(a.streamIdx) || 0;
          const bScore = incomingReplyCount.get(b.streamIdx) || 0;
          if (aScore !== bScore) return bScore - aScore;
          if (a.streamIdx !== b.streamIdx) return a.streamIdx - b.streamIdx;
          return a.msgIdx - b.msgIdx;
        });
        pick = ready[0];
      } else {
        // Cycle safety fallback
        pick = activeNodes.find((n) => !placed.has(n.id));
      }

      if (!pick) break;
      placed.add(pick.id);
      ordered.push(pick);
    }

    // Map final #1, #2, #3 display index
    const numById = new Map();
    ordered.forEach((n, idx) => numById.set(n.id, idx + 1));

    const items = ordered.map((n, idx) => ({
      id: n.id,
      index: idx + 1,
      included: true,
      role: n.role,
      platform: n.platform,
      platformLabel: n.platformLabel,
      platformColor: n.platformColor,
      side: n.side,
      text: n.text,
      forwardedPlaceholder: Boolean(n.forwardedPlaceholder),
      blocks: n.blocks,
      images: n.images,
      timestamp: n.timestamp,
      timeSource: n.timeSource,
      replyTo: n.replyTo
        ? {
            targetId: n.replyTo.targetId,
            targetIndex: numById.get(n.replyTo.targetId) || null,
            platform: n.replyTo.platform,
            platformLabel: n.replyTo.platformLabel,
            platformColor: n.replyTo.platformColor,
            snippet: n.replyTo.snippet
          }
        : null
    }));

    const models = [];
    const seenModels = new Set();
    for (const item of items) {
      if (item.role === "assistant" && !seenModels.has(item.platform)) {
        seenModels.add(item.platform);
        models.push({
          id: item.platform,
          label: item.platformLabel,
          color: item.platformColor
        });
      }
    }

    const firstTitle = uniqueStreams.map((s) => s.title).find((t) => t && t.length > 0);
    const title = firstTitle
      ? tr("topicSheetTitle", { topic: firstTitle })
      : tr("defaultSheetTitle");

    return {
      title,
      titleSource: firstTitle || "",
      isDefaultTitle: true,
      createdAt: new Date().toISOString(),
      models,
      captureSummary,
      items
    };
  }

  async function extractSingleTarget(t) {
    try {
      const res = await sendFrameRequest(
        t.frame,
        { action: "EXTRACT_STRUCTURED", platform: t.platform },
        10000
      );
      if (res && res.ok && Array.isArray(res.messages)) {
        return { ...res, side: t.side, platform: t.platform, status: res.streaming ? "pending" : res.messages.length ? "ok" : "empty" };
      }
      return { side: t.side, platform: t.platform, messages: [], streaming: false, status: "error" };
    } catch (_) {
      return { side: t.side, platform: t.platform, messages: [], streaming: false, status: "timeout" };
    }
  }

  function chooseTargets(targets) {
    if (targets.length <= 2) return Promise.resolve(targets);
    const dialog = document.getElementById("exportDialog");
    const list = dialog.querySelector(".sources");
    list.replaceChildren();
    const boxes = targets.map(t => {
      const active = selected[t.side] === t.platform;
      const involved = relayHistory.some(r => (r.srcSide === t.side && r.srcPlatform === t.platform) ||
        (r.dstSide === t.side && r.dstPlatform === t.platform));
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = active;
      const row = document.createElement("label");
      const kind = tr(active ? "currentPane" : involved ? "priorRelay" : "otherPane");
      row.append(check, sideLabel(t.side, true) + " · " + platformLabel(t.platform) + " · " + kind);
      list.append(row);
      return check;
    });
    return new Promise(resolve => {
      dialog.returnValue = "";
      const confirmButton = dialog.querySelector("button[value=ok]");
      confirmButton.disabled = false;
      list.onchange = () => { confirmButton.disabled = !boxes.some(box => box.checked); };
      dialog.addEventListener("close", () => {
        resolve(dialog.returnValue === "ok" ? targets.filter((t, i) => boxes[i].checked) : []);
      }, { once: true });
      dialog.showModal();
    });
  }

  async function openExportPreview() {
    const btn = document.getElementById("btnExport");
    btn.disabled = true;

    try {
      const targets = [];
      const seenFrame = new Set();
      const addTarget = (side, id) => {
        const frame = frames[side] && frames[side][id];
        if (!frame || seenFrame.has(frame)) return;
        seenFrame.add(frame);
        targets.push({ side, platform: id, frame });
      };

      addTarget("left", selected.left);
      addTarget("right", selected.right);
      for (const side of ["left", "right"]) {
        for (const id of Object.keys(frames[side])) {
          addTarget(side, id);
        }
      }

      const chosen = await chooseTargets(targets);
      const version = paneVersion;
      if (!chosen.length) return;
      showToast(tr("toastExportGathering"), "ok");
      const results = await Promise.all(chosen.map(extractSingleTarget));
      const retry = async indices => {
        await Promise.all(indices.map(async i => {
          const newer = await extractSingleTarget(chosen[i]);
          const old = results[i];
          if (newer.url && old.url && newer.url !== old.url) old.status = "changed";
          else if (old.messages.length && !newer.messages.length) old.status = "pending";
          else results[i] = newer;
        }));
      };
      const indices = results.flatMap((r, i) => r.status !== "ok" || r.recent ? [i] : []);
      if (indices.length) {
        showToast(tr("toastExportRetrying"), "ok");
        await new Promise(resolve => setTimeout(resolve, 1000));
        await retry(indices);
      }
      const incomplete = results.flatMap((r, i) => r.status !== "ok" ? [i] : []);
      for (const i of incomplete) {
        const names = sideLabel(results[i].side, true) + " " + platformLabel(results[i].platform);
        if (confirm(tr("retryPanes", { names }))) await retry([i]);
      }
      if (version !== paneVersion) return showToast(tr("changedPane"), "warn");
      const captureSummary = results.map(r => ({
        platform: r.platform, side: r.side, count: r.messages.length, status: r.status,
        images: r.imageBudget
      }));

      const streams = results.filter((r) => Array.isArray(r.messages) && r.messages.length > 0);
      const draft = buildRoundtableExport(streams, captureSummary);
      if (!draft || !draft.items.length) {
        showToast(tr("toastExportEmpty"), "warn");
        return;
      }

      const id = await chrome.runtime.sendMessage({ action: "SAVE_EXPORT", draft });
      if (!id) throw new Error(tr("storageFull"));
      await chrome.tabs.create({ url: chrome.runtime.getURL("export.html?id=" + id) });
      showToast(
        tr(draft.items.length === 1 ? "toastExportReadyOne" : "toastExportReady", {
          count: draft.items.length
        }),
        "ok"
      );
    } catch (err) {
      showToast(
        tr("toastExportFailed", { error: err && err.message ? err.message : String(err) }),
        "err"
      );
    } finally {
      btn.disabled = false;
    }
  }

  function updateActionTitles() {
    for (const b of document.querySelectorAll(".action-btn")) {
      const pair = [platformLabel(selected.left), platformLabel(selected.right)];
      const route = pair.join(b.classList.contains("dir-l") ? " ← " : " → ");
      b.title = route + " · " + tr(b.dataset.i18nTitle);
      b.setAttribute("aria-label", b.title);
    }
  }

  function initSplitter() {
    const splitter = document.getElementById("splitter");
    const paneL = document.getElementById("paneL");
    const paneR = document.getElementById("paneR");
    const container = document.getElementById("panes");
    const dock = document.querySelector(".zone-center");
    const divider = document.querySelector(".divider");
    const bar = document.querySelector(".topbar");
    let ratio = 0.5;
    let pointer = null;
    function resize(value) {
      const width = Math.max(1, container.clientWidth - splitter.offsetWidth);
      const min = Math.min(0.5, 280 / width);
      ratio = Math.max(min, Math.min(1 - min, value));
      paneL.style.flex = "0 0 " + (ratio * width) + "px";
      paneR.style.flex = "1 1 0%";
      splitter.setAttribute("aria-valuemin", Math.round(min * 100));
      splitter.setAttribute("aria-valuemax", Math.round((1 - min) * 100));
      splitter.setAttribute("aria-valuenow", Math.round(ratio * 100));
    }
    function stop() {
      if (pointer === null) return;
      if (splitter.hasPointerCapture(pointer)) splitter.releasePointerCapture(pointer);
      pointer = null;
      splitter.classList.remove("dragging");
      document.body.classList.remove("resizing");
    }
    splitter.addEventListener("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0) return;
      pointer = e.pointerId;
      splitter.setPointerCapture(pointer);
      splitter.classList.add("dragging");
      document.body.classList.add("resizing");
    });
    splitter.addEventListener("pointermove", e => {
      if (pointer !== e.pointerId) return;
      const rect = container.getBoundingClientRect();
      resize((e.clientX - rect.left - splitter.offsetWidth / 2) / (rect.width - splitter.offsetWidth));
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) splitter.addEventListener(event, stop);
    window.addEventListener("blur", stop);
    function layout() {
      stop();
      if (document.documentElement.dataset.style === "ink") divider.append(dock);
      else bar.querySelector(".zone-right").before(dock);
      resize(ratio);
    }
    document.addEventListener("appearancechange", layout);
    window.addEventListener("resize", () => resize(ratio));
    splitter.addEventListener("dblclick", () => resize(0.5));
    splitter.addEventListener("keydown", e => {
      const value = { ArrowLeft: ratio - 0.05, ArrowRight: ratio + 0.05, Home: 0.5 }[e.key];
      if (value === undefined) return;
      e.preventDefault();
      resize(value);
    });
    layout();
  }

  function initSettingsPopover() {
    const wrap = document.getElementById("settingsWrap");
    const btn = document.getElementById("btnSettings");
    if (!wrap || !btn) return;

    const popover = document.getElementById("settingsPopover");
    const compact = matchMedia("(max-width: 1240px)");
    const groups = Array.from(document.querySelectorAll(".mini-tools, .zoom-group")).map(el => {
      const anchor = document.createComment("tools");
      el.before(anchor);
      return { anchor, el };
    });
    function positionTools() {
      groups.forEach(({anchor, el}, i) => {
        if (compact.matches) document.getElementById("extra" + i).append(el);
        else anchor.after(el);
      });
    }
    compact.addEventListener("change", positionTools);
    positionTools();
    document.getElementById("clearLocal").addEventListener("click", async () => {
      if (!confirm(tr("clearQuestion"))) return;
      const cleared = await chrome.runtime.sendMessage({ action: "CLEAR" }).catch(() => false);
      showToast(tr(cleared ? "cleared" : "clearFailed"), cleared ? "ok" : "err");
      setOpen(false);
      btn.focus();
    });
    const setOpen = (open) => {
      popover.inert = !open;
      wrap.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    };

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(!wrap.classList.contains("is-open"));
    });

    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) {
        setOpen(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && wrap.classList.contains("is-open")) {
        setOpen(false);
        btn.focus();
      }
    });

    // Close popover when user clicks into an embedded AI iframe
    window.addEventListener("blur", () => {
      setOpen(false);
    });

    document.querySelectorAll(".lang-btn").forEach((langBtn) => {
      langBtn.addEventListener("click", () => {
        applyLanguage(langBtn.dataset.langPref, true);
      });
    });
  }

  async function init() {
    await loadSelection();
    const configured = await chrome.runtime.sendMessage({ action: "ENABLE" }).catch(() => false);
    if (!configured) showToast(tr("ruleError"), "warn");
    setInterval(pruneHistory, 60000);

    const verEl = document.getElementById("extVersion");
    if (verEl && chrome.runtime && chrome.runtime.getManifest) {
      verEl.textContent = "v" + chrome.runtime.getManifest().version;
    }

    for (const [side, suffix] of [["left", "L"], ["right", "R"]]) {
      initPicker(side, suffix);
      switchPlatform(side, selected[side], false);
    }

    applyLanguage(langPref, false);
    initSettingsPopover();

    try {
      if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, areaName) => {
          if (areaName === "local" && changes.aiPingPongCleared) {
            relayHistory.length = 0;
            for (const frame of document.querySelectorAll(".slot iframe")) {
              frame.contentWindow.postMessage({
                source: "ai-ping-pong-host", action: "RESET_TIMES", platform: frame.dataset.platform
              }, paneOrigins.get(frame) || new URL(frame.src).origin);
            }
          }
          if (areaName === "local" && changes[LANG_KEY]) {
            applyLanguage(changes[LANG_KEY].newValue, false);
          }
        });
      }
    } catch (_) {}

    document.getElementById("btnShareLR").addEventListener("click", () => share(false, false));
    document.getElementById("btnShareRL").addEventListener("click", () => share(true, false));
    document.getElementById("btnFullLR").addEventListener("click", () => share(false, true));
    document.getElementById("btnFullRL").addEventListener("click", () => share(true, true));

    document.getElementById("sidebarL").addEventListener("click", () => togglePaneSidebar("left"));
    document.getElementById("sidebarR").addEventListener("click", () => togglePaneSidebar("right"));
    document.getElementById("reloadL").addEventListener("click", () => navigatePane("left", false));
    document.getElementById("reloadR").addEventListener("click", () => navigatePane("right", false));
    document.getElementById("openL").addEventListener("click", () => navigatePane("left", true));
    document.getElementById("openR").addEventListener("click", () => navigatePane("right", true));
    document.getElementById("btnExport").addEventListener("click", openExportPreview);

    document.querySelectorAll(".zoom-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyScale(Number(btn.dataset.scale), true));
    });
    applyScale(currentScale, false);

    initSplitter();
  }

  init();
})();
