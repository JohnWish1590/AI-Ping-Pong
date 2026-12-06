(() => {
  "use strict";

  const PLATFORMS = {
    chatgpt: { label: "ChatGPT", url: "https://chatgpt.com/", color: "#10a37f" },
    gemini: { label: "Gemini", url: "https://gemini.google.com/", color: "#4285f4" },
    doubao: { label: "豆包", url: "https://www.doubao.com/chat/", color: "#ff6b35" },
    deepseek: { label: "DeepSeek", url: "https://chat.deepseek.com/", color: "#4f6ef7" }
  };

  const STORAGE_KEY = "aiPingPongSelection";
  const SCALE_KEY = "aiPingPongScale";
  const EXPORT_DRAFT_KEY = "aiPingPongExportDraft";
  const ALLOWED_SCALES = [0.78, 0.88, 1];
  const selected = { left: "chatgpt", right: "gemini" };
  let currentScale = 0.88;
  const frames = { left: {}, right: {} };
  const relayHistory = [];
  const pending = new Map();
  let reqSeq = 0;
  let toastTimer = null;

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
        chrome.storage.local.get([STORAGE_KEY, SCALE_KEY], (data) => {
          const saved = data && data[STORAGE_KEY];
          if (saved) {
            if (PLATFORMS[saved.left]) selected.left = saved.left;
            if (PLATFORMS[saved.right]) selected.right = saved.right;
          }
          const savedScale = Number(data && data[SCALE_KEY]);
          if (ALLOWED_SCALES.includes(savedScale)) {
            currentScale = savedScale;
          }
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
    });
    if (persist) {
      try {
        chrome.storage.local.set({ [SCALE_KEY]: scale });
      } catch (_) {}
    }
  }

  function updateDot(side, id) {
    const dot = document.getElementById(side === "left" ? "dotL" : "dotR");
    if (dot && PLATFORMS[id]) {
      dot.style.background = PLATFORMS[id].color;
      dot.style.boxShadow = `0 0 6px ${PLATFORMS[id].color}88`;
    }
  }

  function getFrame(side, id) {
    if (frames[side][id]) return frames[side][id];
    const iframe = document.createElement("iframe");
    iframe.src = PLATFORMS[id].url;
    iframe.setAttribute("allow", "clipboard-read; clipboard-write; microphone");
    iframe.dataset.side = side;
    iframe.dataset.platform = id;
    frames[side][id] = iframe;
    return iframe;
  }

  function switchPlatform(side, id, persist = true) {
    if (!PLATFORMS[id]) return;
    selected[side] = id;
    updateDot(side, id);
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
    if (persist) saveSelection();
  }

  function reloadPane(side) {
    const id = selected[side];
    const frame = frames[side][id];
    if (!frame) return;
    frame.src = PLATFORMS[id].url;
    showToast(`正在刷新 ${PLATFORMS[id].label}...`);
  }

  function openInNewTab(side) {
    const id = selected[side];
    chrome.tabs.create({ url: PLATFORMS[id].url });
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
        showToast(`未找到 ${PLATFORMS[id].label} 侧边栏按钮，请直接点网页左上角开关`, "warn");
      }
    } catch (_) {
      showToast(`${PLATFORMS[id].label} 页面尚未就绪，请稍后再试`, "warn");
    }
  }

  function sendFrameRequest(iframe, payload, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (!iframe || !iframe.contentWindow) {
        reject(new Error("FRAME_NOT_READY"));
        return;
      }
      const reqId = "req_" + (++reqSeq);
      const timer = setTimeout(() => {
        pending.delete(reqId);
        reject(new Error("TIMEOUT"));
      }, timeoutMs);

      pending.set(reqId, {
        sourceWindow: iframe.contentWindow,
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
          "*"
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

    if (msg.reqId && pending.has(msg.reqId)) {
      const entry = pending.get(msg.reqId);
      if (entry.sourceWindow !== event.source) return;
      pending.delete(msg.reqId);
      entry.resolve(msg.result);
    }
  });

  async function share(reverse, full = false) {
    const srcSide = reverse ? "right" : "left";
    const dstSide = reverse ? "left" : "right";
    const srcId = selected[srcSide];
    const dstId = selected[dstSide];
    const srcFrame = frames[srcSide][srcId];
    const dstFrame = frames[dstSide][dstId];

    if (!srcFrame || !dstFrame) {
      showToast("请先确保左右两个面板都已打开", "warn");
      return;
    }

    const buttons = ["btnShareLR", "btnShareRL", "btnFullLR", "btnFullRL"].map((id) =>
      document.getElementById(id)
    );
    buttons.forEach((b) => (b.disabled = true));

    const srcSideLabel = srcSide === "left" ? "左侧" : "右侧";
    const dstSideLabel = dstSide === "left" ? "左侧" : "右侧";
    let slowTimer = setTimeout(() => {
      showToast(`正在从${srcSideLabel} ${PLATFORMS[srcId].label} 提取并填入，请稍候…`, "ok");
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
        extractRes = await sendFrameRequest(
          srcFrame,
          {
            action: "EXTRACT",
            platform: srcId,
            full
          },
          15000
        );
      } catch (err) {
        clearSlowTimer();
        if (err.message === "TIMEOUT") {
          showToast(
            `${srcSideLabel} ${PLATFORMS[srcId].label} 面板响应超时；若页面仍在加载或未登录，请稍等或点 ↗ 登录、点 ↻ 刷新`,
            "warn"
          );
          return;
        }
        throw err;
      }

      if (!extractRes || !extractRes.ok) {
        clearSlowTimer();
        showToast(`读取${srcSideLabel} ${PLATFORMS[srcId].label} 失败：${extractRes?.error || "未知错误"}`, "err");
        return;
      }

      const text = (extractRes.text || "").trim();
      if (!text) {
        clearSlowTimer();
        const diag = extractRes.debug ? ` [${extractRes.debug}]` : "";
        showToast(
          full
            ? `${srcSideLabel} ${PLATFORMS[srcId].label} 中没有可分享的完整对话${diag}`
            : `${srcSideLabel} ${PLATFORMS[srcId].label} 中没有找到可分享的最后一条 AI 回答${diag}`,
          "warn"
        );
        return;
      }

      let insertRes;
      try {
        insertRes = await sendFrameRequest(
          dstFrame,
          {
            action: "INSERT",
            platform: dstId,
            text,
            full
          },
          15000
        );
      } catch (err) {
        clearSlowTimer();
        if (err.message === "TIMEOUT") {
          showToast(
            `${dstSideLabel} ${PLATFORMS[dstId].label} 面板响应超时；若尚未登录，请点 ↗ 在新标签页登录，再点 ↻ 刷新`,
            "warn"
          );
          return;
        }
        throw err;
      }

      clearSlowTimer();
      const status = insertRes && insertRes.ok ? insertRes.status : "FAILED";
      if (status === "OK") {
        relayHistory.push({
          ts: Date.now(),
          srcSide,
          srcPlatform: srcId,
          dstSide,
          dstPlatform: dstId,
          full,
          text,
          norm: normalizeText(text)
        });
        showToast(
          `已把${srcSideLabel} ${PLATFORMS[srcId].label} 填入${dstSideLabel} ${PLATFORMS[dstId].label} 输入框，请检查后按回车发送`,
          "ok"
        );
      } else if (status === "DRAFT") {
        showToast(`${dstSideLabel} ${PLATFORMS[dstId].label} 输入框已有草稿，已停止，避免覆盖`, "warn");
      } else if (status === "NOINPUT") {
        showToast(`未找到${dstSideLabel} ${PLATFORMS[dstId].label} 输入框，请确认已登录并处于对话页`, "warn");
      } else {
        showToast(`填入${dstSideLabel} ${PLATFORMS[dstId].label} 失败，请重试`, "err");
      }
    } catch (err) {
      clearSlowTimer();
      showToast("分享失败：" + (err && err.message ? err.message : String(err)), "err");
    } finally {
      clearSlowTimer();
      buttons.forEach((b) => (b.disabled = false));
    }
  }

  function normalizeText(str) {
    return String(str || "")
      .replace(/\s+/g, "")
      .replace(/[，。！？、；：“”‘’（）()【】\[\].,!?:;"'`\-—…·•*#]/g, "")
      .toLowerCase();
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
      "You are taking over an in-progress conversation from another AI assistant whose usage limit was reached. Below is the transcript (most recent part). Continue the work from where it left off — do not restart or re-explain."
    ];
    for (const marker of transcriptMarkers) {
      const idx = raw.indexOf(marker);
      if (idx !== -1) {
        hadRelayPrefix = true;
        isTranscriptForward = true;
        userPrefixBeforeTranscript = raw.slice(0, idx).trim();
        raw = raw.slice(idx + marker.length).trim();
        raw = raw.replace(/^---(对话记录|TRANSCRIPT)---\s*/i, "").trim();
        break;
      }
    }

    const singlePrefixRe = /请只针对以下这条最近的回答继续讨论，不要引入更早上下文：\s*/;
    const m = raw.match(singlePrefixRe);
    if (m) {
      hadRelayPrefix = true;
      const before = raw.slice(0, m.index).trim();
      const after = raw.slice(m.index + m[0].length).trim();
      if (before && !userPrefixBeforeTranscript) {
        userPrefixBeforeTranscript = before;
      }
      raw = after;
    }

    raw = raw.replace(/^(Gemini\s*说|ChatGPT\s*说|豆包\s*说|DeepSeek\s*说)\s*\n+/i, "").trim();
    return {
      body: raw,
      hadRelayPrefix,
      isTranscriptForward,
      userPrefixBeforeTranscript
    };
  }

  function textsOverlapSignificantly(userNorm, aiNorm) {
    if (!userNorm || !aiNorm) return false;
    if (userNorm.length < 18 || aiNorm.length < 18) return false;

    // Direct containment (handles collapsed "显示更多" user bubbles where userNorm is a slice of aiNorm)
    if (userNorm.length >= 24 && aiNorm.includes(userNorm)) return true;
    if (aiNorm.length >= 24 && userNorm.includes(aiNorm)) return true;

    // Sample head, middle, and tail windows from userNorm to see if they appear inside aiNorm
    const win = Math.min(36, Math.floor(userNorm.length * 0.6));
    if (win >= 18) {
      const samples = [
        userNorm.slice(0, win),
        userNorm.slice(Math.floor(userNorm.length / 2 - win / 2), Math.floor(userNorm.length / 2 + win / 2)),
        userNorm.slice(-win)
      ];
      const hits = samples.filter((s) => s.length >= 18 && aiNorm.includes(s)).length;
      if (hits >= 1) return true;
    }

    // Reverse: check if head or tail of aiNorm appears inside userNorm
    const aiWin = Math.min(36, Math.floor(aiNorm.length * 0.6));
    if (aiWin >= 18) {
      if (userNorm.includes(aiNorm.slice(0, aiWin)) || userNorm.includes(aiNorm.slice(-aiWin))) {
        return true;
      }
    }

    return false;
  }

  function extractExtraUserText(body, matchedAiText, userPrefixBefore) {
    if (userPrefixBefore && userPrefixBefore.length >= 2) {
      return userPrefixBefore;
    }
    const cleanBody = String(body || "").trim();
    const cleanAi = String(matchedAiText || "").trim();
    if (!cleanBody) return "";

    // If body starts or ends with a substantial slice of cleanAi, check what remains
    const headProbe = cleanAi.slice(0, Math.min(24, cleanAi.length)).trim();
    const tailProbe = cleanAi.slice(-Math.min(24, cleanAi.length)).trim();

    let remainder = cleanBody;
    if (headProbe.length >= 10) {
      const idx = remainder.indexOf(headProbe);
      if (idx > 6) {
        const before = remainder.slice(0, idx).trim();
        if (before.length >= 4 && !/^(转发|引用|回复|看看)[:：]?$/.test(before)) {
          return before;
        }
      }
    }
    if (tailProbe.length >= 10) {
      const idx = remainder.lastIndexOf(tailProbe);
      if (idx !== -1) {
        const after = remainder.slice(idx + tailProbe.length).trim();
        const cleanedAfter = after.replace(/^(显示更多|收起|\.{2,}|…+)\s*/g, "").trim();
        if (cleanedAfter.length >= 6) {
          return cleanedAfter;
        }
      }
    }

    return "";
  }

  function buildRoundtableExport(streams, captureSummary = []) {
    // Deduplicate identical streams (e.g. same ChatGPT conversation opened on both sides)
    const uniqueStreams = [];
    const seenStreamKeys = new Set();
    for (const s of streams) {
      if (!s || !Array.isArray(s.messages) || s.messages.length === 0) continue;
      const sig = `${s.platform}::${s.url || ""}::${normalizeText(s.messages[0].text).slice(0, 40)}::${s.messages.length}`;
      if (seenStreamKeys.has(sig)) continue;
      seenStreamKeys.add(sig);
      uniqueStreams.push(s);
    }

    if (!uniqueStreams.length) return null;

    // Assign stable IDs to all raw messages
    let idSeq = 0;
    const allAssistants = [];
    const preparedStreams = uniqueStreams.map((stream, sIdx) => {
      const msgs = stream.messages.map((m, mIdx) => {
        const node = {
          id: `m_${++idSeq}`,
          streamIdx: sIdx,
          msgIdx: mIdx,
          side: stream.side,
          platform: stream.platform,
          platformLabel: PLATFORMS[stream.platform]?.label || stream.platform,
          platformColor: PLATFORMS[stream.platform]?.color || "#64748b",
          role: m.role,
          text: m.text,
          blocks: Array.isArray(m.blocks) && m.blocks.length ? m.blocks : [{ type: "text", text: m.text }],
          images: Array.isArray(m.images) ? m.images : [],
          timestamp: typeof m.timestamp === "number" && m.timestamp > 0 ? m.timestamp : null,
          norm: normalizeText(m.text),
          replyTo: null,
          folded: false
        };
        if (node.role === "assistant") {
          allAssistants.push(node);
        }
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
        const bodyNorm = normalizeText(stripped.body);
        const otherAssistants = allAssistants.filter((a) => a.streamIdx !== stream.streamIdx);

        let matched = null;
        // Prefer matching from most recent assistant message backward
        for (let k = otherAssistants.length - 1; k >= 0; k--) {
          const cand = otherAssistants[k];
          if (textsOverlapSignificantly(bodyNorm, cand.norm)) {
            matched = cand;
            break;
          }
        }

        // Fallback via relayHistory if collapsed text was very short
        if (!matched && stripped.hadRelayPrefix) {
          for (let r = relayHistory.length - 1; r >= 0; r--) {
            const rec = relayHistory[r];
            if (rec.dstPlatform === stream.platform && rec.srcPlatform !== stream.platform) {
              const cand = otherAssistants.find(
                (a) => a.platform === rec.srcPlatform && textsOverlapSignificantly(rec.norm, a.norm)
              );
              if (cand) {
                matched = cand;
                break;
              }
            }
          }
        }

        if (!matched) {
          // Even if not matched to another open pane, strip our ugly prompt prefix cleanly
          if (stripped.hadRelayPrefix && stripped.body) {
            uNode.text = stripped.userPrefixBeforeTranscript
              ? `${stripped.userPrefixBeforeTranscript}\n\n${stripped.body}`
              : stripped.body;
            uNode.blocks = [{ type: "text", text: uNode.text }];
          }
          continue;
        }

        const extra = stripped.isTranscriptForward
          ? stripped.userPrefixBeforeTranscript
          : extractExtraUserText(stripped.body, matched.text, stripped.userPrefixBeforeTranscript);

        const replyInfo = {
          targetId: matched.id,
          platform: matched.platform,
          platformLabel: matched.platformLabel,
          platformColor: matched.platformColor,
          snippet: makeSnippet(matched.text, 28)
        };

        const nextNode = stream.msgs[i + 1];
        if (!extra && nextNode && nextNode.role === "assistant") {
          // Pure forward: fold this duplicate user bubble into a light reply badge on the responding AI card
          uNode.folded = true;
          nextNode.replyTo = replyInfo;
          if (!nextNode.timestamp && uNode.timestamp) {
            nextNode.timestamp = uNode.timestamp + 1;
          }
          // Preserve any user-attached images if present
          if (uNode.images.length && !nextNode.images.length) {
            nextNode.images = uNode.images;
          }
        } else {
          // User added their own follow-up question: keep only the follow-up + attach reply badge
          uNode.text = extra || `（向 ${stream.platformLabel || PLATFORMS[stream.platform]?.label} 转发讨论）`;
          uNode.blocks = [{ type: "text", text: uNode.text }];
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
      blocks: n.blocks,
      images: n.images,
      timestamp: n.timestamp,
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
    const title = firstTitle ? `${firstTitle} · 多 AI 圆桌讨论` : "多 AI 圆桌讨论实录";

    return {
      title,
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
        return { ...res, side: t.side, platform: t.platform, status: res.messages.length ? "ok" : "empty" };
      }
      return { side: t.side, platform: t.platform, messages: [], streaming: false, status: "error" };
    } catch (_) {
      return { side: t.side, platform: t.platform, messages: [], streaming: false, status: "timeout" };
    }
  }

  async function openExportPreview() {
    const btn = document.getElementById("btnExport");
    btn.disabled = true;
    showToast("正在抓取各栏对话与图片，整理圆桌记录…", "ok");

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

      let results = await Promise.all(targets.map(extractSingleTarget));

      // Auto-stabilize retry: if any pane is still streaming or an active pane returned empty/timeout, wait 1.2s and retry once
      const retryIndices = [];
      results.forEach((r, idx) => {
        const t = targets[idx];
        const isCurrentVisible = selected[t.side] === t.platform;
        if (r.streaming || (isCurrentVisible && r.messages.length === 0)) {
          retryIndices.push(idx);
        }
      });

      if (retryIndices.length > 0) {
        showToast("检测到页面正在收尾渲染，等待 1 秒后自动复抓…", "ok");
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const retried = await Promise.all(retryIndices.map((idx) => extractSingleTarget(targets[idx])));
        retryIndices.forEach((origIdx, j) => {
          if (retried[j] && (retried[j].messages.length >= results[origIdx].messages.length)) {
            results[origIdx] = retried[j];
          }
        });
      }

      // Build transparent per-platform capture summary
      const summaryByPlatform = new Map();
      for (const r of results) {
        const prev = summaryByPlatform.get(r.platform);
        const count = Array.isArray(r.messages) ? r.messages.length : 0;
        if (!prev || count > prev.count) {
          summaryByPlatform.set(r.platform, {
            platform: r.platform,
            label: PLATFORMS[r.platform]?.label || r.platform,
            color: PLATFORMS[r.platform]?.color || "#64748b",
            count,
            status: r.status
          });
        }
      }
      const captureSummary = Array.from(summaryByPlatform.values());

      const streams = results.filter((r) => Array.isArray(r.messages) && r.messages.length > 0);
      const draft = buildRoundtableExport(streams, captureSummary);
      if (!draft || !draft.items.length) {
        showToast("当前没有可导出的对话内容，请先与 AI 对话后再试", "warn");
        return;
      }

      await new Promise((resolve, reject) => {
        chrome.storage.local.set({ [EXPORT_DRAFT_KEY]: draft }, () => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve();
          }
        });
      });

      chrome.tabs.create({ url: chrome.runtime.getURL("export.html") });
      showToast(`已整理 ${draft.items.length} 条发言，正在打开导出预览页`, "ok");
    } catch (err) {
      showToast("整理导出失败：" + (err && err.message ? err.message : String(err)), "err");
    } finally {
      btn.disabled = false;
    }
  }

  function initSplitter() {
    const splitter = document.getElementById("splitter");
    const paneL = document.getElementById("paneL");
    const paneR = document.getElementById("paneR");
    const container = document.getElementById("panes");
    let dragging = false;

    splitter.addEventListener("mousedown", (e) => {
      e.preventDefault();
      dragging = true;
      splitter.classList.add("dragging");
      document.body.classList.add("resizing");
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const rect = container.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const pct = Math.min(80, Math.max(20, (offsetX / rect.width) * 100));
      paneL.style.flex = `0 0 ${pct}%`;
      paneR.style.flex = "1 1 0%";
    });

    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      splitter.classList.remove("dragging");
      document.body.classList.remove("resizing");
    });

    splitter.addEventListener("dblclick", () => {
      paneL.style.flex = "1 1 50%";
      paneR.style.flex = "1 1 50%";
    });
  }

  async function init() {
    await loadSelection();

    const verEl = document.getElementById("extVersion");
    if (verEl && chrome.runtime && chrome.runtime.getManifest) {
      verEl.textContent = "v" + chrome.runtime.getManifest().version;
    }

    for (const [side, selectId] of [
      ["left", "selectL"],
      ["right", "selectR"]
    ]) {
      const select = document.getElementById(selectId);
      for (const [id, p] of Object.entries(PLATFORMS)) {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = p.label;
        select.appendChild(opt);
      }
      select.value = selected[side];
      select.addEventListener("change", () => switchPlatform(side, select.value, true));
      switchPlatform(side, selected[side], false);
    }

    document.getElementById("btnShareLR").addEventListener("click", () => share(false, false));
    document.getElementById("btnShareRL").addEventListener("click", () => share(true, false));
    document.getElementById("btnFullLR").addEventListener("click", () => share(false, true));
    document.getElementById("btnFullRL").addEventListener("click", () => share(true, true));

    document.getElementById("sidebarL").addEventListener("click", () => togglePaneSidebar("left"));
    document.getElementById("sidebarR").addEventListener("click", () => togglePaneSidebar("right"));
    document.getElementById("reloadL").addEventListener("click", () => reloadPane("left"));
    document.getElementById("reloadR").addEventListener("click", () => reloadPane("right"));
    document.getElementById("openL").addEventListener("click", () => openInNewTab("left"));
    document.getElementById("openR").addEventListener("click", () => openInNewTab("right"));
    document.getElementById("btnExport").addEventListener("click", openExportPreview);

    document.querySelectorAll(".zoom-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyScale(Number(btn.dataset.scale), true));
    });
    applyScale(currentScale, false);

    initSplitter();
  }

  init();
})();
