(() => {
  "use strict";

  const EXPORT_DRAFT_KEY = "aiPingPongExportDraft";
  let draft = null;
  let showReplies = true;
  let compactMode = true;
  let cardTheme = "light";
  let activeFilter = "all"; // "all" or platform id ("chatgpt" | "gemini" | "doubao" | "deepseek")
  let toastTimer = null;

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
    if (Array.isArray(item.blocks) && item.blocks.length > 0) {
      return item.blocks
        .map((b) => {
          if (b && b.type === "table") {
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
    return visible.map((it, idx) => ({
      ...it,
      liveIndex: activeFilter === "all" ? idx + 1 : globalNumMap.get(it.id) || idx + 1,
      liveReplyIndex: it.replyTo && it.replyTo.targetId ? globalNumMap.get(it.replyTo.targetId) || null : null
    }));
  }

  function getModelStats(items) {
    const map = new Map();
    for (const it of items) {
      if (it.role !== "assistant") continue;
      if (!map.has(it.platform)) {
        map.set(it.platform, {
          id: it.platform,
          label: it.platformLabel,
          color: it.platformColor,
          count: 0
        });
      }
      map.get(it.platform).count += 1;
    }
    return Array.from(map.values());
  }

  function jumpToLatestOfModel(platformId) {
    if (activeFilter !== "all") {
      activeFilter = "all";
      render();
    }
    const cards = Array.from(
      document.querySelectorAll(`.card[data-role="assistant"][data-platform="${platformId}"]:not(.excluded)`)
    );
    const target = cards[cards.length - 1];
    if (!target) {
      showToast("未找到该模型的保留发言", "warn");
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
    const missed = draft.captureSummary.filter((s) => s.count === 0);
    if (!missed.length) {
      banner.style.display = "none";
      return;
    }
    const parts = draft.captureSummary.map((s) =>
      s.count > 0 ? `${s.label}(${s.count}条)` : `${s.label}(未检测到对话)`
    );
    banner.textContent = `本次抓取状态：${parts.join(" · ")}。若某模型未抓取到，请切回双栏页打开对应历史对话后再点导出。`;
    banner.style.display = "block";
  }

  function render() {
    const timelineEl = document.getElementById("timeline");
    const titleEl = document.getElementById("sheetTitle");
    const pillsEl = document.getElementById("modelPills");
    const metaEl = document.getElementById("metaText");

    renderCaptureBanner();

    if (!draft || !Array.isArray(draft.items) || !draft.items.length) {
      titleEl.textContent = "暂无可导出的讨论内容";
      pillsEl.innerHTML = "";
      metaEl.textContent = "";
      timelineEl.innerHTML =
        '<div class="empty-state">请回到「AI 乒乓球」双栏页面，与 AI 对话后再点击右上角「导出」。</div>';
      return;
    }

    titleEl.textContent = draft.title || "多 AI 圆桌讨论实录";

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
    allBtn.title = "显示全部模型与提问的完整圆桌记录";
    allBtn.appendChild(document.createTextNode("全部"));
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
      mainBtn.title = `筛选：只看 ${m.label} 的发言（再次点击恢复全部）`;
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
      jumpBtn.className = "pill-jump no-print";
      jumpBtn.textContent = "↓";
      jumpBtn.title = `跳到 ${m.label} 最近说的一句话`;
      jumpBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        jumpToLatestOfModel(m.id);
      });
      wrap.appendChild(jumpBtn);

      pillsEl.appendChild(wrap);
    }

    const visibleCount = includedAll.filter(matchesFilter).length;
    const filterNote = activeFilter === "all" ? "" : "（已筛选）";
    metaEl.textContent = `${visibleCount} 条发言${filterNote} · ${formatDate(draft.createdAt)}`;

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
      idxBadge.textContent = item.included ? `#${globalNumMap.get(item.id)}` : "跳过";
      speaker.appendChild(idxBadge);

      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = item.role === "user" ? "#64748b" : item.platformColor;
      speaker.appendChild(dot);

      const name = document.createElement("span");
      name.className = "speaker-name";
      name.textContent = item.role === "user" ? "我" : item.platformLabel;
      speaker.appendChild(name);

      if (item.role === "user") {
        const sub = document.createElement("span");
        sub.className = "speaker-sub";
        sub.textContent = `提问给 ${item.platformLabel}`;
        speaker.appendChild(sub);
      }

      const clock = formatClock(item.timestamp);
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
        item.included = checkbox.checked;
        render();
      });
      checkLabel.appendChild(checkbox);
      checkLabel.appendChild(document.createTextNode("保留"));
      controls.appendChild(checkLabel);

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "ctrl-btn";
      upBtn.textContent = "↑";
      upBtn.title = "上移";
      upBtn.disabled = rawIdx === 0;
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
      downBtn.title = "下移";
      downBtn.disabled = rawIdx === draft.items.length - 1;
      downBtn.addEventListener("click", () => {
        if (rawIdx < draft.items.length - 1) {
          [draft.items[rawIdx + 1], draft.items[rawIdx]] = [draft.items[rawIdx], draft.items[rawIdx + 1]];
          render();
        }
      });
      controls.appendChild(downBtn);

      head.appendChild(controls);
      card.appendChild(head);

      if (showReplies && item.replyTo) {
        const liveRef = item.replyTo.targetId ? globalNumMap.get(item.replyTo.targetId) : null;
        const reply = document.createElement("div");
        reply.className = "reply-badge";
        reply.style.borderLeftColor = item.replyTo.platformColor || "#64748b";
        const verb = item.role === "user" ? "引用" : "回应";
        const refTag = liveRef ? `#${liveRef} ` : "";
        const labelEl = document.createElement("b");
        labelEl.textContent = `↪ ${verb} ${refTag}${item.replyTo.platformLabel}`;
        reply.appendChild(labelEl);
        if (item.replyTo.snippet) {
          const snip = document.createElement("span");
          snip.textContent = `· 「${item.replyTo.snippet}」`;
          reply.appendChild(snip);
        }
        card.appendChild(reply);
      }

      const content = document.createElement("div");
      content.className = "card-content";
      const blocks = getItemBlocks(item);
      for (const blk of blocks) {
        if (blk.type === "table") {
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
          textDiv.className = "card-text";
          textDiv.textContent = blk.text;
          content.appendChild(textDiv);
        }
      }
      card.appendChild(content);

      if (Array.isArray(item.images) && item.images.length > 0) {
        const imgBox = document.createElement("div");
        imgBox.className = "card-images";
        for (const im of item.images) {
          const img = document.createElement("img");
          img.src = im.dataUrl;
          img.alt = im.alt || "讨论图片";
          imgBox.appendChild(img);
        }
        card.appendChild(imgBox);
      }

      timelineEl.appendChild(card);
    });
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

  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const lines = [];
    for (const para of paragraphs) {
      if (!para) {
        lines.push("");
        continue;
      }
      let line = "";
      for (const ch of Array.from(para)) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line.length > 0) {
          lines.push(line);
          line = ch;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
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
    const colWidths = weights.map((w) => Math.max(70, Math.floor((w / sumW) * totalW)));
    // Adjust last column to match totalW exactly
    const diff = totalW - colWidths.reduce((a, b) => a + b, 0);
    colWidths[colWidths.length - 1] = Math.max(70, colWidths[colWidths.length - 1] + diff);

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
      throw new Error("当前视图下没有可导出的发言");
    }

    const palette =
      cardTheme === "dark"
        ? {
            bg: "#12141a",
            card: "#191c24",
            userCard: "#1d212b",
            border: "#282c37",
            ink: "#edf0f5",
            sub: "#b3bac7",
            muted: "#7d8594",
            replyBg: "#20242f",
            badgeBg: "#222633",
            badgeBorder: "#323848",
            tableHead: "#222633",
            tableZebra: "#1d212b",
            tableLine: "#303645"
          }
        : {
            bg: "#f4f6f9",
            card: "#ffffff",
            userCard: "#f9fafc",
            border: "#e3e7ee",
            ink: "#18181b",
            sub: "#4b5563",
            muted: "#868e9c",
            replyBg: "#f1f4f9",
            badgeBg: "#f1f4f9",
            badgeBorder: "#dce1ea",
            tableHead: "#f1f4f9",
            tableZebra: "#fafbfd",
            tableLine: "#dce1ea"
          };

    const FONT_SANS = '"Microsoft YaHei", "PingFang SC", "Segoe UI", -apple-system, sans-serif';
    const W = 820;
    const PAD_X = 32;
    const CARD_W = W - PAD_X * 2;
    const CARD_PAD_X = 22;
    const CARD_PAD_Y = 18;
    const INNER_W = CARD_W - CARD_PAD_X * 2;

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

    const titleText = (draft.title || "多 AI 圆桌讨论实录").trim();
    mctx.font = `700 22px ${FONT_SANS}`;
    const titleLines = wrapLines(mctx, titleText, CARD_W);

    const models = getModelStats(included);
    const metaLine = `${included.length} 条发言 · ${formatDate(draft.createdAt)}`;

    const laidOutCards = included.map((item) => {
      let replyLines = [];
      if (showReplies && item.replyTo) {
        const verb = item.role === "user" ? "引用" : "回应";
        const refTag = item.liveReplyIndex ? `#${item.liveReplyIndex} ` : "";
        const replyText =
          `↪ ${verb} ${refTag}${item.replyTo.platformLabel}` +
          (item.replyTo.snippet ? ` · 「${item.replyTo.snippet}」` : "");
        mctx.font = `500 12.5px ${FONT_SANS}`;
        replyLines = wrapLines(mctx, replyText, INNER_W - 24);
      }

      const blocks = getItemBlocks(item);
      const blockLayouts = [];
      for (const blk of blocks) {
        if (blk.type === "table") {
          const tl = layoutTableForCanvas(mctx, blk, INNER_W, FONT_SANS);
          if (tl) blockLayouts.push({ type: "table", layout: tl, height: tl.totalTableH });
        } else {
          mctx.font = `400 14.5px ${FONT_SANS}`;
          const lines = wrapLines(mctx, blk.text, INNER_W);
          blockLayouts.push({ type: "text", lines, height: lines.length * 24 });
        }
      }

      const imgLayouts = [];
      if (Array.isArray(item.images)) {
        for (const im of item.images) {
          const imgObj = loadedImgs.get(im.dataUrl);
          if (!imgObj || !imgObj.naturalWidth || !imgObj.naturalHeight) continue;
          const drawW = Math.min(INNER_W, imgObj.naturalWidth);
          const drawH = Math.round((drawW / imgObj.naturalWidth) * imgObj.naturalHeight);
          imgLayouts.push({ imgObj, drawW, drawH });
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
      for (const il of imgLayouts) {
        h += 12 + il.drawH;
      }
      h += CARD_PAD_Y;

      return { item, replyLines, blockLayouts, imgLayouts, height: Math.ceil(h) };
    });

    let totalH = 34 + titleLines.length * 31 + 12 + 28 + 20;
    for (const c of laidOutCards) totalH += c.height + 16;
    totalH += 36;

    let dpr = 2;
    if (totalH * dpr > 15500) dpr = 1.5;
    if (totalH * dpr > 15500) dpr = 1;
    if (totalH > 16000) {
      throw new Error("对话过长超出单张长图高度上限，建议使用「导出 PDF」保存完整记录");
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(totalH * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, W, totalH);

    let y = 34;
    ctx.fillStyle = palette.ink;
    ctx.font = `700 22px ${FONT_SANS}`;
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
    ctx.fillStyle = palette.muted;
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
      const { item, replyLines, blockLayouts, imgLayouts, height } = c;
      drawRoundedRect(ctx, PAD_X, y, CARD_W, height, 12);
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

      const speakerLabel = item.role === "user" ? "我" : item.platformLabel;
      ctx.font = `700 14px ${FONT_SANS}`;
      ctx.fillStyle = palette.ink;
      ctx.fillText(speakerLabel, cx, cy + 2);
      cx += ctx.measureText(speakerLabel).width + 8;

      if (item.role === "user") {
        ctx.font = `400 12px ${FONT_SANS}`;
        ctx.fillStyle = palette.muted;
        const askTxt = `提问给 ${item.platformLabel}`;
        ctx.fillText(askTxt, cx, cy + 4);
        cx += ctx.measureText(askTxt).width + 8;
      }

      const clock = formatClock(item.timestamp);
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
        if (bl.type === "table") {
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

      for (const il of imgLayouts) {
        cy += 12;
        ctx.save();
        drawRoundedRect(ctx, PAD_X + CARD_PAD_X, cy, il.drawW, il.drawH, 8);
        ctx.clip();
        ctx.drawImage(il.imgObj, PAD_X + CARD_PAD_X, cy, il.drawW, il.drawH);
        ctx.restore();
        drawRoundedRect(ctx, PAD_X + CARD_PAD_X, cy, il.drawW, il.drawH, 8);
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();
        cy += il.drawH;
      }

      y += height + 16;
    }

    const footText = "由 AI 乒乓球 · 多 AI 圆桌讨论工具整理";
    ctx.font = `400 12px ${FONT_SANS}`;
    const fw = ctx.measureText(footText).width;
    ctx.fillStyle = palette.muted;
    ctx.fillText(footText, (W - fw) / 2, y + 6);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("生成长图失败"));
      }, "image/png");
    });
  }

  function sanitizeFilename(name) {
    return String(name || "AI乒乓球讨论")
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
      showToast("长图已复制！切到微信电脑版或微博按 Ctrl+V 即可发送", "ok");
    } catch (err) {
      showToast("复制失败：" + (err && err.message ? err.message : "请改用「下载 PNG」"), "warn");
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
      a.download = sanitizeFilename(draft && draft.title) + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("长图 PNG 已开始下载", "ok");
    } catch (err) {
      showToast(err && err.message ? err.message : "生成长图失败", "err");
    } finally {
      btn.disabled = false;
    }
  }

  function handlePrintPdf() {
    const included = getExportableItems();
    if (!included.length) {
      showToast("当前视图下没有可导出的发言", "warn");
      return;
    }
    const prevTitle = document.title;
    document.title = sanitizeFilename(draft && draft.title);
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
      document.getElementById("sheetTitle").textContent = draft.title || "多 AI 圆桌讨论实录";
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
        document.querySelectorAll(".seg-btn[data-card-theme]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
      });
    });

    document.getElementById("btnCopyPng").addEventListener("click", handleCopyPng);
    document.getElementById("btnDownloadPng").addEventListener("click", handleDownloadPng);
    document.getElementById("btnPrintPdf").addEventListener("click", handlePrintPdf);

    chrome.storage.local.get(EXPORT_DRAFT_KEY, (data) => {
      draft = data && data[EXPORT_DRAFT_KEY] ? data[EXPORT_DRAFT_KEY] : null;
      if (draft && draft.title) {
        titleInput.value = draft.title;
      }
      render();
    });
  }

  init();
})();
