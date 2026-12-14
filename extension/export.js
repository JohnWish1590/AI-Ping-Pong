(() => {
  "use strict";

  const I18N = globalThis.AiPingPongI18n || {
    LANG_STORAGE_KEY: "aiPingPongLang",
    resolveLang: () => "en",
    normalizePref: (p) => (p === "zh" || p === "en" ? p : "auto"),
    getPlatformLabel: (id) => ({ chatgpt: "ChatGPT", gemini: "Gemini", doubao: "Doubao", deepseek: "DeepSeek" }[id] || id),
    t: (_, k) => k,
    applyDomTranslations: () => {}
  };

  const draftId = typeof location !== "undefined" ? new URLSearchParams(location.search).get("id") : null;
  const EXPORT_DRAFT_KEY = "aiPingPongExportDraft" + (draftId ? ":" + draftId : "");
  const VIEW_KEY = EXPORT_DRAFT_KEY + ":view";
  const LANG_KEY = I18N.LANG_STORAGE_KEY;
  let draft = null;
  let showReplies = true;
  let compactMode = true;
  let cardTheme = "light";
  let activeFilter = "all"; // "all" or platform id ("chatgpt" | "gemini" | "doubao" | "deepseek")
  let langPref = "auto";
  let currentLang = I18N.resolveLang("auto");
  let toastTimer = null;

  function tr(key, params) {
    return I18N.t(currentLang, key, params);
  }

  function platformLabel(id, fallback) {
    if (!id) return fallback || "";
    const resolved = I18N.getPlatformLabel(id, currentLang);
    return resolved !== id ? resolved : fallback || id;
  }

  function getResolvedDraftTitle() {
    if (!draft) return tr("defaultSheetTitle");
    if (draft.isDefaultTitle) {
      if (activeFilter !== "all" || draft.items.some(i => !i.included)) return tr("defaultSheetTitle");
      return draft.titleSource
        ? tr("topicSheetTitle", { topic: draft.titleSource })
        : tr("defaultSheetTitle");
    }
    return (draft.title || "").trim() || tr("defaultSheetTitle");
  }

  function formatMetaSummary(count, isFiltered, dateStr) {
    if (isFiltered) {
      return tr(count === 1 ? "metaSummaryOne" : "metaSummary", {
        count,
        filtered: tr("metaFilteredSuffix"),
        date: dateStr
      });
    }
    return tr(count === 1 ? "metaSummaryNoFilterOne" : "metaSummaryNoFilter", {
      count,
      date: dateStr
    });
  }

  function applyLanguage(pref, persist = false) {
    langPref = I18N.normalizePref(pref);
    currentLang = I18N.resolveLang(langPref);
    if (typeof document !== "undefined") {
      document.title = tr("exportDocTitle");
      I18N.applyDomTranslations(currentLang, document);
      document.querySelectorAll(".lang-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.langPref === langPref);
      });
      const titleInput = document.getElementById("docTitleInput");
      if (titleInput && draft && draft.isDefaultTitle) {
        const nextTitle = getResolvedDraftTitle();
        draft.title = nextTitle;
        titleInput.value = nextTitle;
      }
      render();
    }
    if (persist) {
      try {
        chrome.storage.local.set({ [LANG_KEY]: langPref });
      } catch (_) {}
    }
  }

  function showToast(msg, kind = "ok") {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.className = "no-print" + (kind === "warn" ? " warn" : kind === "err" ? " err" : "");
    el.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.style.display = "none";
    }, 3400);
  }

  function formatDate(iso) {
    try {
      const d = iso ? new Date(iso) : new Date();
      const pad = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (_) {
      return "";
    }
  }

  function formatClock(ts) {
    if (typeof ts !== "number" || ts <= 0) return "";
    try {
      const d = new Date(ts);
      const pad = (n) => String(n).padStart(2, "0");
      return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    } catch (_) {
      return "";
    }
  }

  function formatBlockText(rawText) {
    let txt = String(rawText || "").replace(/\r\n/g, "\n").trim();
    if (!txt) return "";
    if (compactMode) {
      // Remove excessive blank lines; collapse multiple blank lines to at most one, and tighten consecutive short lines
      txt = txt
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n[ \t]+/g, "\n")
        .replace(/\n{2,}/g, "\n");
    } else {
      txt = txt.replace(/\n{3,}/g, "\n\n");
    }
    return txt;
  }

  function getItemBlocks(item) {
    if (item && item.forwardedPlaceholder) {
      return [
        {
          type: "text",
          text: tr("forwardedPlaceholder", {
            platform: platformLabel(item.platform, item.platformLabel)
          })
        },
        ...(item.blocks || []).filter(b => b.type === "image")
      ];
    }
    if (Array.isArray(item.blocks) && item.blocks.length > 0) {
      return item.blocks
        .map((b) => {
          if (b && (b.type === "table" || b.type === "code" || b.type === "image")) {
            return b;
          }
          const t = formatBlockText(b && b.text ? b.text : "");
          return t ? { type: "text", text: t } : null;
        })
        .filter(Boolean);
    }
    const t = formatBlockText(item.text || "");
    return t ? [{ type: "text", text: t }] : [];
  }

  function matchesFilter(item) {
    if (activeFilter === "all") return true;
    return item.role === "assistant" && item.platform === activeFilter;
  }

  function getExportableItems() {
    if (!draft || !Array.isArray(draft.items)) return [];
    const includedAll = draft.items.filter((it) => it.included);
    const globalNumMap = new Map();
    includedAll.forEach((it, idx) => globalNumMap.set(it.id, idx + 1));

    const visible = includedAll.filter(matchesFilter);
    const shown = new Set(visible.map(it => it.id));
    return visible.map((it, idx) => ({
      ...it,
      replyTo: showReplies && shown.has(it.replyTo?.targetId) ? it.replyTo : null,
      liveIndex: activeFilter === "all" ? idx + 1 : globalNumMap.get(it.id) || idx + 1,
      liveReplyIndex: showReplies && shown.has(it.replyTo?.targetId) ? globalNumMap.get(it.replyTo.targetId) || null : null
    }));
  }

  function getModelStats(items) {
    const map = new Map();
    for (const it of items) {
      if (it.role !== "assistant") continue;
      if (!map.has(it.platform)) {
        map.set(it.platform, {
          id: it.platform,
          label: platformLabel(it.platform, it.platformLabel),
          color: it.platformColor,
          count: 0
        });
      }
      map.get(it.platform).count += 1;
    }
    return Array.from(map.values());
  }

  function jumpToLatestOfModel(platformId) {
    if (activeFilter !== "all" && activeFilter !== platformId) return;
    const cards = Array.from(
      document.querySelectorAll(`.card[data-role="assistant"][data-platform="${platformId}"]:not(.excluded)`)
    );
    const target = cards[cards.length - 1];
    if (!target) {
      showToast(tr("toastNoKeptForModel"), "warn");
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.remove("flash-highlight");
    void target.offsetWidth;
    target.classList.add("flash-highlight");
    setTimeout(() => target.classList.remove("flash-highlight"), 1800);
  }

  function renderCaptureBanner() {
    const banner = document.getElementById("captureBanner");
    if (!draft || !Array.isArray(draft.captureSummary) || !draft.captureSummary.length) {
      banner.style.display = "none";
      return;
    }
    const parts = draft.captureSummary.filter(s => activeFilter === "all" || s.platform === activeFilter).map(s => {
      const side = s.side ? tr(s.side === "left" ? "sideLeftCap" : "sideRightCap") + " " : "";
      const label = side + platformLabel(s.platform, s.label);
      const state = s.status && s.status !== "ok" ? " · " + tr("state_" + s.status) : "";
      const images = s.images && (s.images.saved || s.images.failed || s.images.skipped) ? " · " + tr("imgStats", s.images) : "";
      const tail = state && getExportableItems().filter(i => i.platform === s.platform && i.side === s.side).at(-1);
      const snippet = tail?.text ? " · " + tail.text.slice(-30) : "";
      return tr("captureCountOk", { platform: label, count: s.count }) + state + images + snippet;
    });
    banner.classList.toggle("healthy", draft.captureSummary.every(s => s.status === "ok" && !s.images?.failed && !s.images?.skipped));
    banner.textContent = parts.join("   /   ");
    banner.style.display = "block";
  }

  function timeLabel(item) {
    const side = item.side ? tr(item.side === "left" ? "sideLeftCap" : "sideRightCap") + " · " : "";
    const clock = formatClock(item.timestamp);
    return side + (clock ? tr(item.timeSource === "site" ? "siteTime" : "observedTime") + " " + clock : tr("unknownTime"));
  }

  function saveView() {
    if (!draft || !draftId) return;
    const view = {
      customTitle: draft.isDefaultTitle ? null : draft.title,
      order: draft.items.map(i => i.id), omitted: draft.items.filter(i => !i.included).map(i => i.id),
      showReplies, compactMode, cardTheme, activeFilter
    };
    chrome.storage.local.set({ [VIEW_KEY]: view }).catch(() => showToast(tr("storageFull"), "warn"));
  }

  function render() {
    const timelineEl = document.getElementById("timeline");
    const titleEl = document.getElementById("sheetTitle");
    const pillsEl = document.getElementById("modelPills");
    const metaEl = document.getElementById("metaText");

    renderCaptureBanner();

    if (!draft || !Array.isArray(draft.items) || !draft.items.length) {
      titleEl.textContent = tr("emptyTitle");
      pillsEl.innerHTML = "";
      metaEl.textContent = "";
      timelineEl.innerHTML = "";
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = tr("emptyHint");
      timelineEl.appendChild(empty);
      return;
    }

    titleEl.textContent = getResolvedDraftTitle();
    if (draft.isDefaultTitle) document.getElementById("docTitleInput").value = titleEl.textContent;
    const allowed = new Map(getExportableItems().map(item => [item.id, item]));

    const includedAll = draft.items.filter((it) => it.included);
    const globalNumMap = new Map();
    includedAll.forEach((it, idx) => globalNumMap.set(it.id, idx + 1));

    const modelStats = getModelStats(includedAll);

    // Interactive filter + jump bar
    pillsEl.innerHTML = "";

    const allWrap = document.createElement("div");
    allWrap.className = "pill-wrap" + (activeFilter === "all" ? " active" : "");
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "pill-main";
    allBtn.title = tr("pillAllTitle");
    allBtn.appendChild(document.createTextNode(tr("pillAll")));
    const allCnt = document.createElement("span");
    allCnt.className = "pill-count";
    allCnt.textContent = String(includedAll.length);
    allBtn.appendChild(allCnt);
    allBtn.addEventListener("click", () => {
      activeFilter = "all";
      render();
    });
    allWrap.appendChild(allBtn);
    pillsEl.appendChild(allWrap);

    for (const m of modelStats) {
      const wrap = document.createElement("div");
      wrap.className = "pill-wrap" + (activeFilter === m.id ? " active" : "");

      const mainBtn = document.createElement("button");
      mainBtn.type = "button";
      mainBtn.className = "pill-main";
      mainBtn.title = tr("pillFilterTitle", { platform: m.label });
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = m.color;
      mainBtn.appendChild(dot);
      mainBtn.appendChild(document.createTextNode(m.label));
      const cnt = document.createElement("span");
      cnt.className = "pill-count";
      cnt.textContent = String(m.count);
      mainBtn.appendChild(cnt);
      mainBtn.addEventListener("click", () => {
        activeFilter = activeFilter === m.id ? "all" : m.id;
        render();
      });
      wrap.appendChild(mainBtn);

      const jumpBtn = document.createElement("button");
      jumpBtn.type = "button";
      jumpBtn.disabled = activeFilter !== "all" && activeFilter !== m.id;
      jumpBtn.className = "pill-jump no-print";
      jumpBtn.textContent = "↓";
      jumpBtn.title = tr("pillJumpTitle", { platform: m.label });
      jumpBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        jumpToLatestOfModel(m.id);
      });
      wrap.appendChild(jumpBtn);

      pillsEl.appendChild(wrap);
    }

    const visibleCount = allowed.size;
    document.getElementById("exportScope").textContent = tr("exportScope", {
      model: activeFilter === "all" ? tr("pillAll") : platformLabel(activeFilter), count: visibleCount
    });
    metaEl.textContent = formatMetaSummary(visibleCount, activeFilter !== "all", formatDate(draft.createdAt));

    timelineEl.innerHTML = "";
    draft.items.forEach((item, rawIdx) => {
      if (!matchesFilter(item)) return;

      const card = document.createElement("section");
      card.className = "card" + (item.role === "user" ? " is-user" : "") + (item.included ? "" : " excluded");
      card.dataset.role = item.role;
      card.dataset.platform = item.platform;
      card.dataset.itemId = item.id;

      const head = document.createElement("div");
      head.className = "card-head";

      const speaker = document.createElement("div");
      speaker.className = "speaker";

      const idxBadge = document.createElement("span");
      idxBadge.className = "idx-badge";
      idxBadge.textContent = item.included ? `#${globalNumMap.get(item.id)}` : tr("badgeSkipped");
      speaker.appendChild(idxBadge);

      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = item.role === "user" ? "#64748b" : item.platformColor;
      speaker.appendChild(dot);

      const itemPlatformLabel = platformLabel(item.platform, item.platformLabel);

      const name = document.createElement("span");
      name.className = "speaker-name";
      name.textContent = item.role === "user" ? tr("speakerMe") : itemPlatformLabel;
      speaker.appendChild(name);

      if (item.role === "user") {
        const sub = document.createElement("span");
        sub.className = "speaker-sub";
        sub.textContent = tr("speakerAskTo", { platform: itemPlatformLabel });
        speaker.appendChild(sub);
      }

      const clock = timeLabel(item);
      if (clock) {
        const tsEl = document.createElement("span");
        tsEl.className = "ts-badge";
        tsEl.textContent = clock;
        speaker.appendChild(tsEl);
      }

      head.appendChild(speaker);

      const controls = document.createElement("div");
      controls.className = "card-controls";

      const checkLabel = document.createElement("label");
      checkLabel.className = "ctrl-check";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = item.included;
      checkbox.addEventListener("change", () => {
        draft.items[rawIdx].included = checkbox.checked;
        render();
      });
      checkLabel.appendChild(checkbox);
      checkLabel.appendChild(document.createTextNode(tr("ctrlKeep")));
      controls.appendChild(checkLabel);

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "ctrl-btn";
      upBtn.textContent = "↑";
      upBtn.title = tr("ctrlMoveUp");
      upBtn.disabled = activeFilter !== "all" || rawIdx === 0;
      upBtn.addEventListener("click", () => {
        if (rawIdx > 0) {
          [draft.items[rawIdx - 1], draft.items[rawIdx]] = [draft.items[rawIdx], draft.items[rawIdx - 1]];
          render();
        }
      });
      controls.appendChild(upBtn);

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "ctrl-btn";
      downBtn.textContent = "↓";
      downBtn.title = tr("ctrlMoveDown");
      downBtn.disabled = activeFilter !== "all" || rawIdx === draft.items.length - 1;
      downBtn.addEventListener("click", () => {
        if (rawIdx < draft.items.length - 1) {
          [draft.items[rawIdx + 1], draft.items[rawIdx]] = [draft.items[rawIdx], draft.items[rawIdx + 1]];
          render();
        }
      });
      controls.appendChild(downBtn);

      head.appendChild(controls);
      card.appendChild(head);

      if (!allowed.has(item.id)) {
        timelineEl.appendChild(card);
        return;
      }
      item = allowed.get(item.id);
      if (item.replyTo) {
        const liveRef = item.replyTo.targetId ? globalNumMap.get(item.replyTo.targetId) : null;
        const reply = document.createElement("div");
        reply.className = "reply-badge";
        reply.style.borderLeftColor = item.replyTo.platformColor || "#64748b";
        const verb = tr(item.role === "user" ? "replyVerbUser" : "replyVerbAssistant");
        const refTag = liveRef ? `#${liveRef} ` : "";
        const replyPlat = platformLabel(item.replyTo.platform, item.replyTo.platformLabel);
        const labelEl = document.createElement("b");
        labelEl.textContent = tr("replyLabel", { verb, ref: refTag, platform: replyPlat });
        reply.appendChild(labelEl);
        if (item.replyTo.snippet) {
          const snip = document.createElement("span");
          snip.textContent = tr("replySnippet", { snippet: item.replyTo.snippet });
          reply.appendChild(snip);
        }
        card.appendChild(reply);
      }

      const content = document.createElement("div");
      content.className = "card-content";
      const blocks = getItemBlocks(item);
      for (const blk of blocks) {
        if (blk.type === "image") {
          const im = item.images?.[blk.index];
          if (!im) continue;
          const img = document.createElement("img");
          img.src = im.dataUrl;
          img.alt = im.alt || tr("imgAltFallback");
          content.appendChild(img);
        } else if (blk.type === "table") {
          const wrap = document.createElement("div");
          wrap.className = "rt-table-wrap";
          const table = document.createElement("table");
          table.className = "rt-table";
          if (blk.headers && blk.headers.length) {
            const thead = document.createElement("thead");
            const tr = document.createElement("tr");
            for (const h of blk.headers) {
              const th = document.createElement("th");
              th.textContent = h;
              tr.appendChild(th);
            }
            thead.appendChild(tr);
            table.appendChild(thead);
          }
          if (blk.rows && blk.rows.length) {
            const tbody = document.createElement("tbody");
            for (const row of blk.rows) {
              const tr = document.createElement("tr");
              for (const cell of row) {
                const td = document.createElement("td");
                td.textContent = cell;
                tr.appendChild(td);
              }
              tbody.appendChild(tr);
            }
            table.appendChild(tbody);
          }
          wrap.appendChild(table);
          content.appendChild(wrap);
        } else {
          const textDiv = document.createElement("div");
          textDiv.className = blk.type === "code" ? "card-text card-code" : "card-text";
          textDiv.textContent = blk.text;
          content.appendChild(textDiv);
        }
      }
      card.appendChild(content);

      timelineEl.appendChild(card);
    });
    saveView();
  }

  /* ================= PURE CANVAS 2X LONG PNG GENERATOR (WITH BORDERED TABLES) ================= */

  function loadImageObj(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function tokenizeForWrap(para) {
    // Keep Latin/number words (plus attached punctuation) together while letting CJK/emoji break naturally per char
    return para.match(/[A-Za-z0-9_@#%$€£¥+'’.-]+[,.;:!?)\]}"'’”]*|[ \t]+|./gu) || [];
  }

  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const lines = [];
    for (const para of paragraphs) {
      if (!para) {
        lines.push("");
        continue;
      }
      const tokens = tokenizeForWrap(para);
      let line = "";
      for (const tok of tokens) {
        const isSpace = /^[ \t]+$/.test(tok);
        if (isSpace && !line && tok !== tokens[0]) continue;
        const test = line + tok;
        if (ctx.measureText(test).width <= maxWidth) {
          line = test;
          continue;
        }
        if (line.trim().length > 0) {
          lines.push(line.replace(/[ \t]+$/, ""));
          line = "";
        }
        if (isSpace) continue;

        if (ctx.measureText(tok).width <= maxWidth) {
          line = tok;
        } else {
          // Very long unbroken token (e.g. URL): break by character so it never overflows
          let chunk = "";
          for (const ch of Array.from(tok)) {
            const candidate = chunk + ch;
            if (ctx.measureText(candidate).width > maxWidth && chunk.length > 0) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = candidate;
            }
          }
          line = chunk;
        }
      }
      if (line.trim().length > 0) {
        lines.push(line.replace(/[ \t]+$/, ""));
      }
    }
    return lines;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function layoutTableForCanvas(mctx, blk, totalW, fontSans) {
    const allRows = [];
    if (blk.headers && blk.headers.length) allRows.push({ isHeader: true, cells: blk.headers });
    for (const r of blk.rows || []) allRows.push({ isHeader: false, cells: r });
    if (!allRows.length) return null;

    const colCount = Math.max(...allRows.map((r) => r.cells.length), 1);
    const cellPadX = 10;
    const cellPadY = 8;
    const lineH = 20;

    // Weight column widths by natural text length (clamped so narrow columns stay readable)
    const weights = new Array(colCount).fill(1);
    for (let c = 0; c < colCount; c++) {
      let maxLen = 4;
      for (const r of allRows) {
        const len = String(r.cells[c] || "").length;
        if (len > maxLen) maxLen = len;
      }
      weights[c] = Math.min(36, Math.max(6, Math.sqrt(maxLen) * 3.2));
    }
    const sumW = weights.reduce((a, b) => a + b, 0);
    const minimum = Math.min(70, Math.floor(totalW / colCount));
    const colWidths = weights.map(w => minimum + Math.floor((w / sumW) * (totalW - minimum * colCount)));
    // Adjust last column to match totalW exactly
    const diff = totalW - colWidths.reduce((a, b) => a + b, 0);
    colWidths[colWidths.length - 1] = colWidths[colWidths.length - 1] + diff;

    const rowLayouts = allRows.map((row) => {
      mctx.font = `${row.isHeader ? "700" : "400"} 13px ${fontSans}`;
      const wrappedCells = [];
      let maxLines = 1;
      for (let c = 0; c < colCount; c++) {
        const cellW = Math.max(20, colWidths[c] - cellPadX * 2);
        const lines = wrapLines(mctx, row.cells[c] || "", cellW);
        wrappedCells.push(lines.length ? lines : [""]);
        if (lines.length > maxLines) maxLines = lines.length;
      }
      const rowH = maxLines * lineH + cellPadY * 2;
      return { isHeader: row.isHeader, wrappedCells, rowH };
    });

    const totalTableH = rowLayouts.reduce((sum, r) => sum + r.rowH, 0);
    return { colWidths, rowLayouts, totalTableH, cellPadX, cellPadY, lineH };
  }

  function drawTableOnCanvas(ctx, layout, x, y, totalW, palette, fontSans) {
    const { colWidths, rowLayouts, totalTableH, cellPadX, cellPadY, lineH } = layout;

    ctx.save();
    drawRoundedRect(ctx, x, y, totalW, totalTableH, 8);
    ctx.clip();

    let ry = y;
    let bodyRowIdx = 0;
    for (let i = 0; i < rowLayouts.length; i++) {
      const row = rowLayouts[i];
      if (row.isHeader) {
        ctx.fillStyle = palette.tableHead;
        ctx.fillRect(x, ry, totalW, row.rowH);
      } else {
        ctx.fillStyle = bodyRowIdx % 2 === 1 ? palette.tableZebra : palette.card;
        ctx.fillRect(x, ry, totalW, row.rowH);
        bodyRowIdx += 1;
      }

      // Draw cell texts
      ctx.font = `${row.isHeader ? "700" : "400"} 13px ${fontSans}`;
      ctx.fillStyle = palette.ink;
      let cx = x;
      for (let c = 0; c < colWidths.length; c++) {
        const lines = row.wrappedCells[c] || [""];
        let ty = ry + cellPadY;
        for (const ln of lines) {
          if (ln) ctx.fillText(ln, cx + cellPadX, ty);
          ty += lineH;
        }
        // Vertical grid line
        if (c > 0) {
          ctx.strokeStyle = palette.tableLine;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, ry);
          ctx.lineTo(cx, ry + row.rowH);
          ctx.stroke();
        }
        cx += colWidths[c];
      }

      // Horizontal divider
      if (i < rowLayouts.length - 1) {
        ctx.strokeStyle = palette.tableLine;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, ry + row.rowH);
        ctx.lineTo(x + totalW, ry + row.rowH);
        ctx.stroke();
      }
      ry += row.rowH;
    }

    ctx.restore();

    // Crisp outer rounded border
    drawRoundedRect(ctx, x, y, totalW, totalTableH, 8);
    ctx.strokeStyle = palette.tableLine;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  async function renderLongPngBlob() {
    const included = getExportableItems();
    if (!included.length) {
      throw new Error(tr("errNoExportableItems"));
    }

    // Resolve the same paper colors used by the print view, including dark mode.
    const style = document.documentElement.dataset.style;
    const css = getComputedStyle(document.body);
    const color = token => css.getPropertyValue("--" + token).trim();
    const palette = {
      bg: color("sheet-bg"), card: color("card-bg"), userCard: color("user-tint"),
      border: color("card-border"), ink: color("ink"), sub: color("sub"), muted: color("muted"),
      replyBg: color("reply-bg"), badgeBg: color("reply-bg"), badgeBorder: color("reply-border"),
      tableHead: color("table-head"), tableZebra: color("table-zebra"), tableLine: color("table-line")
    };
    const header = style === "nightfall";
    const titleColor = header ? color("heading-text") : palette.ink;
    const FONT_SANS =
      currentLang === "en"
        ? '"Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif'
        : '"Microsoft YaHei", "PingFang SC", "Segoe UI", -apple-system, sans-serif';
    const titleFont = style === "ink" ? color("serif") : FONT_SANS;
    let columns = 1;
    for (const item of included) for (const block of getItemBlocks(item)) {
      if (block.type !== "table") continue;
      columns = Math.max(columns, block.headers?.length || 0);
      for (const row of block.rows || []) columns = Math.max(columns, row.length);
    }
    const W = Math.max(820, 108 + 100 * columns);
    const PAD_X = 32;
    const CARD_W = W - PAD_X * 2;
    const CARD_PAD_X = 22;
    const CARD_PAD_Y = 18;
    const INNER_W = CARD_W - CARD_PAD_X * 2;

    const titleText = getResolvedDraftTitle();
    const loadedImgs = new Map();
    for (const item of included) {
      if (!Array.isArray(item.images)) continue;
      for (const im of item.images) {
        if (im && im.dataUrl && !loadedImgs.has(im.dataUrl)) {
          loadedImgs.set(im.dataUrl, await loadImageObj(im.dataUrl));
        }
      }
    }

    const measureCanvas = document.createElement("canvas");
    const mctx = measureCanvas.getContext("2d");

    mctx.font = `700 22px ${titleFont}`;
    const titleLines = wrapLines(mctx, titleText, CARD_W);

    if (style !== document.documentElement.dataset.style ||
        draft == null || titleText !== getResolvedDraftTitle() ||
        included.map(i => i.id).join() !== getExportableItems().map(i => i.id).join()) {
      throw new Error(tr("changedScope"));
    }
    const models = getModelStats(included);
    const metaLine = formatMetaSummary(included.length, activeFilter !== "all", formatDate(draft.createdAt));

    const laidOutCards = included.map((item) => {
      let replyLines = [];
      if (showReplies && item.replyTo) {
        const verb = tr(item.role === "user" ? "replyVerbUser" : "replyVerbAssistant");
        const refTag = item.liveReplyIndex ? `#${item.liveReplyIndex} ` : "";
        const replyPlat = platformLabel(item.replyTo.platform, item.replyTo.platformLabel);
        const replyText =
          tr("replyLabel", { verb, ref: refTag, platform: replyPlat }) +
          (item.replyTo.snippet ? tr("replySnippet", { snippet: item.replyTo.snippet }) : "");
        mctx.font = `500 12.5px ${FONT_SANS}`;
        replyLines = wrapLines(mctx, replyText, INNER_W - 24);
      }

      const blocks = getItemBlocks(item);
      const blockLayouts = [];
      for (const blk of blocks) {
        if (blk.type === "image") {
          const img = loadedImgs.get(item.images?.[blk.index]?.dataUrl);
          if (!img?.naturalWidth || !img.naturalHeight) throw new Error(tr("errPngFailed"));
          const width = Math.min(INNER_W, img.naturalWidth);
          blockLayouts.push({ type: "image", img, width, height: Math.round(width * img.naturalHeight / img.naturalWidth) });
        } else if (blk.type === "table") {
          const tl = layoutTableForCanvas(mctx, blk, INNER_W, FONT_SANS);
          if (tl) blockLayouts.push({ type: "table", layout: tl, height: tl.totalTableH });
        } else {
          mctx.font = `400 14.5px ${FONT_SANS}`;
          const lines = wrapLines(mctx, blk.text.replace(/\t/g, "    "), INNER_W);
          blockLayouts.push({ type: "text", lines, height: lines.length * 24 });
        }
      }

      let h = CARD_PAD_Y + 24 + 12;
      if (replyLines.length > 0) {
        h += replyLines.length * 19 + 14 + 12;
      }
      blockLayouts.forEach((bl, idx) => {
        if (idx > 0) h += 10;
        h += bl.height;
      });
      h += CARD_PAD_Y;

      return { item, replyLines, blockLayouts, height: Math.ceil(h) };
    });

    let totalH = 34 + titleLines.length * 31 + 12 + 28 + 20;
    for (const c of laidOutCards) totalH += c.height + 16;
    totalH += 36;

    let dpr = 2;
    if (totalH * dpr > 15500) dpr = 1.5;
    if (totalH * dpr > 15500) dpr = 1;
    if (totalH > 16000 || W * dpr > 16000 || totalH * W * dpr * dpr > 48000000) {
      throw new Error(tr("errPngTooTall"));
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(totalH * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, W, totalH);

    let y = 34;
    if (header) {
      drawRoundedRect(ctx, 16, 14, W - 32, titleLines.length * 31 + 70, 14);
      ctx.fillStyle = color("heading");
      ctx.fill();
    }
    ctx.fillStyle = titleColor;
    ctx.font = `700 22px ${titleFont}`;
    ctx.textBaseline = "top";
    for (const line of titleLines) {
      ctx.fillText(line, PAD_X, y);
      y += 31;
    }
    y += 10;

    let px = PAD_X;
    ctx.font = `500 12px ${FONT_SANS}`;
    for (const m of models) {
      const labelW = ctx.measureText(m.label).width;
      const pillW = 28 + labelW + 10;
      if (px + pillW > W - PAD_X) break;
      drawRoundedRect(ctx, px, y, pillW, 24, 12);
      ctx.fillStyle = palette.card;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px + 13, y + 12, 4, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();

      ctx.fillStyle = palette.sub;
      ctx.fillText(m.label, px + 23, y + 6);
      px += pillW + 8;
    }

    ctx.font = `400 12px ${FONT_SANS}`;
    const metaW = ctx.measureText(metaLine).width;
    ctx.fillStyle = header ? color("heading-note") : palette.muted;
    ctx.fillText(metaLine, W - PAD_X - metaW, y + 6);
    y += 34;

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD_X, y);
    ctx.lineTo(W - PAD_X, y);
    ctx.stroke();
    y += 18;

    for (const c of laidOutCards) {
      const { item, replyLines, blockLayouts, height } = c;
      drawRoundedRect(ctx, PAD_X, y, CARD_W, height, style === "ink" ? 1 : 12);
      ctx.fillStyle = item.role === "user" ? palette.userCard : palette.card;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      let cy = y + CARD_PAD_Y;
      let cx = PAD_X + CARD_PAD_X;

      const idxText = `#${item.liveIndex}`;
      ctx.font = `700 11.5px ${FONT_SANS}`;
      const idxW = Math.max(28, ctx.measureText(idxText).width + 12);
      drawRoundedRect(ctx, cx, cy, idxW, 20, 6);
      ctx.fillStyle = palette.badgeBg;
      ctx.fill();
      ctx.strokeStyle = palette.badgeBorder;
      ctx.stroke();
      ctx.fillStyle = palette.sub;
      ctx.fillText(idxText, cx + (idxW - ctx.measureText(idxText).width) / 2, cy + 4);
      cx += idxW + 9;

      ctx.beginPath();
      ctx.arc(cx + 4, cy + 10, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = item.role === "user" ? "#64748b" : item.platformColor;
      ctx.fill();
      cx += 16;

      const itemPlat = platformLabel(item.platform, item.platformLabel);
      const speakerLabel = item.role === "user" ? tr("speakerMe") : itemPlat;
      ctx.font = `700 14px ${FONT_SANS}`;
      ctx.fillStyle = palette.ink;
      ctx.fillText(speakerLabel, cx, cy + 2);
      cx += ctx.measureText(speakerLabel).width + 8;

      if (item.role === "user") {
        ctx.font = `400 12px ${FONT_SANS}`;
        ctx.fillStyle = palette.muted;
        const askTxt = tr("speakerAskTo", { platform: itemPlat });
        ctx.fillText(askTxt, cx, cy + 4);
        cx += ctx.measureText(askTxt).width + 8;
      }

      const clock = timeLabel(item);
      if (clock) {
        ctx.font = `400 11.5px ${FONT_SANS}`;
        const clockW = ctx.measureText(clock).width;
        ctx.fillStyle = palette.muted;
        ctx.fillText(clock, PAD_X + CARD_W - CARD_PAD_X - clockW, cy + 4);
      }

      cy += 36;

      if (replyLines.length > 0) {
        const rH = replyLines.length * 19 + 14;
        const rx = PAD_X + CARD_PAD_X;
        drawRoundedRect(ctx, rx, cy, INNER_W, rH, 8);
        ctx.fillStyle = palette.replyBg;
        ctx.fill();

        drawRoundedRect(ctx, rx, cy, 3.5, rH, 2);
        ctx.fillStyle = (item.replyTo && item.replyTo.platformColor) || "#64748b";
        ctx.fill();

        ctx.font = `500 12.5px ${FONT_SANS}`;
        ctx.fillStyle = palette.sub;
        let ry = cy + 7;
        for (const rLine of replyLines) {
          ctx.fillText(rLine, rx + 12, ry);
          ry += 19;
        }
        cy += rH + 12;
      }

      blockLayouts.forEach((bl, idx) => {
        if (idx > 0) cy += 10;
        if (bl.type === "image") {
          ctx.drawImage(bl.img, PAD_X + CARD_PAD_X, cy, bl.width, bl.height);
          cy += bl.height;
        } else if (bl.type === "table") {
          drawTableOnCanvas(ctx, bl.layout, PAD_X + CARD_PAD_X, cy, INNER_W, palette, FONT_SANS);
          cy += bl.height;
        } else {
          ctx.font = `400 14.5px ${FONT_SANS}`;
          ctx.fillStyle = palette.ink;
          for (const bLine of bl.lines) {
            if (bLine) ctx.fillText(bLine, PAD_X + CARD_PAD_X, cy);
            cy += 24;
          }
        }
      });

      y += height + 16;
    }

    const footText = tr("sheetFooter");
    ctx.font = `400 12px ${FONT_SANS}`;
    const fw = ctx.measureText(footText).width;
    ctx.fillStyle = palette.muted;
    const logo = document.querySelector(".foot-icon");
    const gap = logo?.naturalWidth ? 23 : 0;
    if (gap) ctx.drawImage(logo, (W - fw - gap) / 2, y + 3, 17, 17);
    ctx.fillText(footText, (W - fw + gap) / 2, y + 6);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error(tr("errPngFailed")));
      }, "image/png");
    });
  }

  function sanitizeFilename(name) {
    return String(name || tr("defaultFilename"))
      .replace(/[\\/:*?"<>|]/g, "_")
      .trim()
      .slice(0, 60);
  }

  async function handleCopyPng() {
    const btn = document.getElementById("btnCopyPng");
    btn.disabled = true;
    try {
      const blob = await renderLongPngBlob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast(tr("toastPngCopied"), "ok");
    } catch (err) {
      showToast(
        tr("toastCopyFailed", {
          error: err && err.message ? err.message : tr("toastCopyFallback")
        }),
        "warn"
      );
    } finally {
      btn.disabled = false;
    }
  }

  async function handleDownloadPng() {
    const btn = document.getElementById("btnDownloadPng");
    btn.disabled = true;
    try {
      const blob = await renderLongPngBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = sanitizeFilename(getResolvedDraftTitle()) + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(tr("toastPngDownloaded"), "ok");
    } catch (err) {
      showToast(err && err.message ? err.message : tr("errPngFailed"), "err");
    } finally {
      btn.disabled = false;
    }
  }

  function handlePrintPdf() {
    const included = getExportableItems();
    if (!included.length) {
      showToast(tr("errNoExportableItems"), "warn");
      return;
    }
    const prevTitle = document.title;
    document.title = sanitizeFilename(getResolvedDraftTitle());
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 1000);
  }

  function init() {
    const titleInput = document.getElementById("docTitleInput");
    titleInput.addEventListener("input", () => {
      if (!draft) return;
      draft.title = titleInput.value;
      draft.isDefaultTitle = false;
      saveView();
      document.getElementById("sheetTitle").textContent = getResolvedDraftTitle();
    });

    document.getElementById("toggleCompact").addEventListener("change", (e) => {
      compactMode = Boolean(e.target.checked);
      render();
    });

    document.getElementById("toggleReplies").addEventListener("change", (e) => {
      showReplies = Boolean(e.target.checked);
      render();
    });

    document.querySelectorAll(".seg-btn[data-card-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cardTheme = btn.dataset.cardTheme;
        document.body.dataset.cardTheme = cardTheme;
        saveView();
        document.querySelectorAll(".seg-btn[data-card-theme]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
      });
    });

    document.querySelectorAll(".lang-btn[data-lang-pref]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyLanguage(btn.dataset.langPref, true);
      });
    });

    document.getElementById("btnCopyPng").addEventListener("click", handleCopyPng);
    document.getElementById("btnDownloadPng").addEventListener("click", handleDownloadPng);
    document.getElementById("btnPrintPdf").addEventListener("click", handlePrintPdf);

    try {
      if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, areaName) => {
          if (areaName === "local" && changes[EXPORT_DRAFT_KEY] && !changes[EXPORT_DRAFT_KEY].newValue) {
            draft = null;
            titleInput.value = "";
            document.getElementById("exportScope").textContent = "";
            render();
          }
          if (areaName === "local" && changes[LANG_KEY]) {
            applyLanguage(changes[LANG_KEY].newValue, false);
          }
        });
      }
    } catch (_) {}

    chrome.storage.local.get([EXPORT_DRAFT_KEY, VIEW_KEY, LANG_KEY], (data) => {
      draft = data && data[EXPORT_DRAFT_KEY] ? data[EXPORT_DRAFT_KEY] : null;
      langPref = I18N.normalizePref(data && data[LANG_KEY]);
      currentLang = I18N.resolveLang(langPref);
      if (!draftId && draft) {
        // Keep a pre-0.6 preview readable until the owner explicitly clears it.
        for (const item of draft.items) {
          item.blocks = item.blocks?.length ? item.blocks : [{ type: "text", text: item.text }];
          item.images?.forEach((im, index) => item.blocks.push({ type: "image", index }));
        }
      }
      const v = data[VIEW_KEY];
      if (draft && v) {
        const byId = new Map(draft.items.map(i => [i.id, i]));
        draft.items = v.order.map(id => byId.get(id)).filter(Boolean);
        for (const item of draft.items) item.included = !v.omitted.includes(item.id);
        if (v.customTitle != null) { draft.title = v.customTitle; draft.isDefaultTitle = false; }
        activeFilter = v.activeFilter;
        showReplies = v.showReplies;
        compactMode = v.compactMode;
        document.getElementById("toggleReplies").checked = showReplies;
        document.getElementById("toggleCompact").checked = compactMode;
        document.body.dataset.cardTheme = cardTheme = v.cardTheme;
        document.querySelectorAll(".seg-btn[data-card-theme]").forEach(b => b.classList.toggle("active", b.dataset.cardTheme === cardTheme));
      }
      if (draft) {
        titleInput.value = getResolvedDraftTitle();
      }
      applyLanguage(langPref, false);
    });
  }

  init();
})();
