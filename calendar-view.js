(function () {
  "use strict";

  const WEEKDAYS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
  const CLASS_COLORS_DARK = {
    DeathKnight: "#ff5c77",
    DemonHunter: "#c084fc",
    Druid: "#fb923c",
    Evoker: "#2dd4bf",
    Hunter: "#a3e635",
    Mage: "#38bdf8",
    Monk: "#34d399",
    Paladin: "#f472b6",
    Priest: "#e2e8f0",
    Rogue: "#facc15",
    Shaman: "#60a5fa",
    Warlock: "#a78bfa",
    Warrior: "#d6a87c"
  };

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseDateParts(dateStr) {
    const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), key: `${m[1]}-${m[2]}-${m[3]}` };
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function getMplusLight(result) {
    const r = String(result || "");
    if (r.includes("未通關")) return { dot: "#dc2626", bg: "#fef2f2", border: "#fecaca", text: "#991b1b", label: "未通關" };
    if (r.includes("通關超時")) return { dot: "#eab308", bg: "#fffbeb", border: "#fde68a", text: "#92400e", label: "超時" };
    if (r.includes("限時")) return { dot: "#16a34a", bg: "#f0fdf4", border: "#bbf7d0", text: "#166534", label: "限時" };
    return { dot: "#6b7280", bg: "#f9fafb", border: "#e5e7eb", text: "#374151", label: "" };
  }

  // Shared floating WCL-style tooltip singleton (never clipped by overflow containers)
  let tooltipEl = null;
  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "wcl-cal-tooltip";
    tooltipEl.style.cssText = [
      "position:fixed",
      "z-index:9999",
      "pointer-events:none",
      "display:none",
      "min-width:220px",
      "max-width:320px",
      "background:#111827",
      "color:#f9fafb",
      "border:1px solid #374151",
      "border-radius:10px",
      "padding:10px 12px",
      "box-shadow:0 12px 28px rgba(0,0,0,0.35)",
      "font-size:12px",
      "line-height:1.5"
    ].join(";");
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function showTooltip(html, evt) {
    const el = ensureTooltip();
    el.innerHTML = html;
    el.style.display = "block";
    moveTooltip(evt);
  }

  function moveTooltip(evt) {
    if (!tooltipEl || tooltipEl.style.display === "none") return;
    const pad = 14;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = tooltipEl.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    if (x + rect.width > vw - 8) x = Math.max(8, evt.clientX - rect.width - pad);
    if (y + rect.height > vh - 8) y = Math.max(8, evt.clientY - rect.height - pad);
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.style.display = "none";
  }

  function buildRaidTooltipHtml(item) {
    const kills = Array.isArray(item.kills) ? item.kills : [];
    const wipes = Array.isArray(item.wipes) ? item.wipes : [];
    const header = `<div style="font-weight:700;color:#ffffff;border-bottom:1px solid #374151;padding-bottom:5px;margin-bottom:6px;">
      ${escHtml(item.raid || item.title)}
    </div>`;

    let body = "";
    if (kills.length) {
      body += `<div style="font-weight:700;color:#f3f4f6;margin-bottom:2px;">Kills</div>`;
      body += kills.map((k) => {
        const pullNote = k.pulls && k.pulls > 1 ? ` (${k.pulls} 場)` : "";
        return `<div style="color:#4ade80;padding-left:6px;">${escHtml(k.boss)} ${escHtml(k.difficulty || "")}${pullNote}</div>`;
      }).join("");
    }
    if (wipes.length) {
      body += `<div style="font-weight:700;color:#f3f4f6;margin-top:${kills.length ? "7px" : "0"};margin-bottom:2px;">Wipes</div>`;
      body += wipes.map((w) => {
        const cntNote = w.count && w.count > 1 ? ` (${w.count})` : "";
        return `<div style="color:#f87171;padding-left:6px;">${escHtml(w.boss)} ${escHtml(w.difficulty || "")}${cntNote}</div>`;
      }).join("");
    }
    if (!kills.length && !wipes.length) {
      body += `<div style="color:#d1d5db;">${escHtml(item.boss || "")} · ${escHtml(item.difficulty || "")}</div>`;
      if (item.pulls) body += `<div style="color:#9ca3af;margin-top:2px;">${escHtml(item.pulls)}</div>`;
    }
    const footer = `<div style="margin-top:7px;padding-top:5px;border-top:1px solid #374151;color:#9ca3af;font-size:11px;">點卡片直接進入戰報；點日期格展開下方快速跳王</div>`;
    return header + body + footer;
  }

  function buildMplusTooltipHtml(item) {
    const light = getMplusLight(item.result);
    const title = `${escHtml(item.dungeon || item.title)} ${escHtml(item.keyLevel || "")}`;
    let roster = "";
    if (Array.isArray(item.rosterMembers) && item.rosterMembers.length) {
      const colored = item.rosterMembers
        .map((m) => `<span style="font-weight:600;color:${CLASS_COLORS_DARK[m.class] || "#e5e7eb"}">${escHtml(m.name)}</span>`)
        .join(`<span style="color:#6b7280;margin:0 4px;">/</span>`);
      roster = `<div style="color:#d1d5db;margin-top:4px;font-size:11px;">隊伍：${colored}</div>`;
    } else if (item.roster) {
      roster = `<div style="color:#d1d5db;margin-top:4px;font-size:11px;">隊伍：${escHtml(item.roster)}</div>`;
    }
    return `
      <div style="font-weight:700;color:#ffffff;display:flex;align-items:center;gap:6px;border-bottom:1px solid #374151;padding-bottom:5px;margin-bottom:6px;">
        <span style="width:8px;height:8px;border-radius:9999px;background:${light.dot};display:inline-block;"></span>
        <span>${title}</span>
      </div>
      <div style="color:#e5e7eb;">${escHtml(item.result || "")}</div>
      ${roster}
      <div style="margin-top:6px;color:#9ca3af;font-size:11px;">點擊直接開啟大秘境分析戰報</div>
    `;
  }

  function renderRaidBossQuickLinks(item, basePath) {
    const kills = Array.isArray(item.kills) ? item.kills : [];
    const wipes = Array.isArray(item.wipes) ? item.wipes : [];
    if (!kills.length && !wipes.length) return "";

    const hrefBase = `${basePath}${item.path}`;
    const killChips = kills.map((k) => {
      const url = k.tabKey ? `${hrefBase}?boss=${encodeURIComponent(k.tabKey)}` : hrefBase;
      return `<a href="${url}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#dcfce7] text-[#15803d] border border-[#bbf7d0] hover:bg-[#bbf7d0] transition"><span class="w-1.5 h-1.5 rounded-full bg-[#16a34a] inline-block"></span>${escHtml(k.boss)} ${escHtml(k.difficulty || "")}</a>`;
    }).join("");

    // Show wipe-only bosses (or bosses with wipes + count) cleanly
    const wipeChips = wipes.map((w) => {
      const url = w.tabKey ? `${hrefBase}?boss=${encodeURIComponent(w.tabKey)}` : hrefBase;
      const cnt = w.count ? ` (${w.count}滅)` : "";
      return `<a href="${url}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#fee2e2] text-[#b91c1c] border border-[#fecaca] hover:bg-[#fecaca] transition"><span class="w-1.5 h-1.5 rounded-full bg-[#dc2626] inline-block"></span>${escHtml(w.boss)} ${escHtml(w.difficulty || "")}${cnt}</a>`;
    }).join("");

    return `
      <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
        ${killChips ? `<span class="text-[11px] font-semibold text-[#15803d] mr-0.5">擊殺：</span>${killChips}` : ""}
        ${wipeChips ? `<span class="text-[11px] font-semibold text-[#b91c1c] ${killChips ? "ml-2" : ""} mr-0.5">滅團：</span>${wipeChips}` : ""}
      </div>
    `;
  }

  function createCalendarController(opts) {
    const state = {
      year: null,
      month: null, // 1..12
      selectedDate: null,
      initializedMonth: false
    };

    function getLatestDateParts(items) {
      let best = null;
      for (const it of items) {
        const p = parseDateParts(it.date);
        if (p && (!best || p.key > best.key)) best = p;
      }
      if (best) return best;
      const now = new Date();
      return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate(), key: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}` };
    }

    function render(containerEl, items) {
      hideTooltip();
      const basePath = opts.basePath || "./";

      if (!items.length) {
        containerEl.innerHTML = `<div class="card rounded-xl p-8 text-center text-sm text-[#52606d]">找不到符合條件的戰報紀錄。</div>`;
        return;
      }

      const latest = getLatestDateParts(items);
      if (!state.initializedMonth || state.year == null || state.month == null) {
        state.year = latest.y;
        state.month = latest.m;
        state.selectedDate = latest.key;
        state.initializedMonth = true;
      }

      // Group filtered items by YYYY-MM-DD
      const byDate = {};
      for (const item of items) {
        const p = parseDateParts(item.date);
        if (!p) continue;
        if (!byDate[p.key]) byDate[p.key] = [];
        byDate[p.key].push(item);
      }

      const ymPrefix = `${state.year}-${pad2(state.month)}-`;
      const monthDates = Object.keys(byDate).filter((k) => k.startsWith(ymPrefix)).sort();

      // Auto-select latest date inside current viewed month if selectedDate isn't in this month or has no items
      if (!state.selectedDate || !state.selectedDate.startsWith(ymPrefix) || !byDate[state.selectedDate]) {
        state.selectedDate = monthDates.length ? monthDates[monthDates.length - 1] : null;
      }

      let monthRaidCount = 0;
      let monthMplusCount = 0;
      for (const dk of monthDates) {
        for (const it of byDate[dk]) {
          if (it.category === "raid" || (!it.category && it.raid)) monthRaidCount++;
          else monthMplusCount++;
        }
      }
      const monthTotal = monthRaidCount + monthMplusCount;

      const firstDayOfWeek = new Date(state.year, state.month - 1, 1).getDay(); // 0=Sun
      const daysInMonth = new Date(state.year, state.month, 0).getDate();
      const prevMonthDays = new Date(state.year, state.month - 1, 0).getDate();
      const totalCells = Math.ceil((firstDayOfWeek + daysInMonth) / 7) * 7;

      const itemRegistry = [];
      const cellsHtml = [];

      for (let i = 0; i < totalCells; i++) {
        let dayNum = 0;
        let inMonth = true;
        let dateKey = "";

        if (i < firstDayOfWeek) {
          inMonth = false;
          dayNum = prevMonthDays - firstDayOfWeek + i + 1;
        } else if (i >= firstDayOfWeek + daysInMonth) {
          inMonth = false;
          dayNum = i - (firstDayOfWeek + daysInMonth) + 1;
        } else {
          dayNum = i - firstDayOfWeek + 1;
          dateKey = `${state.year}-${pad2(state.month)}-${pad2(dayNum)}`;
        }

        if (!inMonth) {
          cellsHtml.push(`
            <div class="min-h-[112px] p-2 bg-[#f8faf5] border-r border-b border-[#e2e8dc] text-[#9ca3af]">
              <div class="text-xs font-mono text-right">${dayNum}</div>
            </div>
          `);
          continue;
        }

        const dayItems = byDate[dateKey] || [];
        const isSelected = state.selectedDate === dateKey;
        const hasItems = dayItems.length > 0;

        // Sort inside cell: Raid first, then M+
        const sortedDayItems = [...dayItems].sort((a, b) => {
          const aIsRaid = (a.category === "raid" || (!a.category && a.raid)) ? 0 : 1;
          const bIsRaid = (b.category === "raid" || (!b.category && b.raid)) ? 0 : 1;
          return aIsRaid - bIsRaid;
        });

        const entriesHtml = sortedDayItems.map((it) => {
          const regIdx = itemRegistry.length;
          itemRegistry.push(it);
          const isRaid = it.category === "raid" || (!it.category && it.raid);
          const href = `${basePath}${it.path}`;

          if (isRaid) {
            const kCnt = Array.isArray(it.kills) ? it.kills.length : 0;
            const wCnt = Array.isArray(it.wipes) ? it.wipes.reduce((s, w) => s + (w.count || 1), 0) : 0;
            return `
              <a href="${href}" data-cal-tip="${regIdx}" class="cal-entry block rounded-lg overflow-hidden border border-[#0f3a2a]/30 bg-[#0f3a2a] text-white hover:opacity-95 transition shadow-sm">
                <div class="px-2 py-1">
                  <div class="text-[11px] font-bold leading-tight truncate text-[#d9f99d]">${escHtml(it.raid || it.title)}</div>
                  <div class="text-[10px] text-[#a7c4b5] flex items-center justify-between gap-1 mt-0.5">
                    <span class="truncate">團隊戰報</span>
                    <span class="shrink-0 font-mono">
                      ${kCnt ? `<span class="text-[#4ade80] font-semibold">${kCnt}殺</span>` : ""}
                      ${kCnt && wCnt ? `<span class="mx-0.5 text-white/40">/</span>` : ""}
                      ${wCnt ? `<span class="text-[#fca5a5] font-semibold">${wCnt}滅</span>` : ""}
                    </span>
                  </div>
                </div>
              </a>
            `;
          } else {
            const light = getMplusLight(it.result);
            return `
              <a href="${href}" data-cal-tip="${regIdx}" class="cal-entry flex items-center gap-1.5 px-1.5 py-1 rounded-md border text-[11px] leading-tight hover:brightness-95 transition" style="background:${light.bg};border-color:${light.border};color:${light.text};">
                <span class="w-2 h-2 rounded-full shrink-0" style="background:${light.dot};"></span>
                <span class="truncate font-semibold">${escHtml(it.dungeon || it.title)}</span>
                <span class="ml-auto shrink-0 font-mono font-bold text-[10px]">${escHtml(it.keyLevel || "")}</span>
              </a>
            `;
          }
        }).join("");

        const cellBg = isSelected
          ? "bg-[#f3f9ec] ring-2 ring-inset ring-[#0f3a2a]"
          : hasItems
            ? "bg-white hover:bg-[#f9fbf6] cursor-pointer"
            : "bg-white/70";

        cellsHtml.push(`
          <div data-cal-day="${dateKey}" class="cal-day-cell min-h-[112px] p-2 border-r border-b border-[#d9e2ce] flex flex-col gap-1.5 transition ${cellBg}">
            <div class="flex items-center justify-between gap-1">
              ${hasItems ? `<span class="text-[10px] font-semibold px-1.5 py-0.2 rounded-full ${isSelected ? "bg-[#0f3a2a] text-[#a3e635]" : "bg-[#eef4e2] text-[#0f3a2a]"}">${dayItems.length} 筆</span>` : `<span></span>`}
              <span class="text-xs font-mono ${isSelected ? "font-extrabold text-[#0f3a2a]" : hasItems ? "font-bold text-[#111827]" : "text-[#6b7280]"}">${dayNum}</span>
            </div>
            <div class="space-y-1 flex-1">
              ${entriesHtml}
            </div>
          </div>
        `);
      }

      const selectedItems = state.selectedDate && byDate[state.selectedDate] ? byDate[state.selectedDate] : [];
      const detailHtml = state.selectedDate && selectedItems.length
        ? `
          <div class="mt-6">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0f3a2a] text-[#a3e635] font-mono">${state.selectedDate}</span>
                <h2 class="text-sm font-bold text-[#111827]">當日戰報明細（共 ${selectedItems.length} 筆）</h2>
              </div>
              <span class="text-xs text-[#52606d]">點選上方月曆中任一日期格即可切換當日戰報</span>
            </div>
            <div id="cal-day-cards" class="space-y-4">
              ${selectedItems.map((it) => opts.renderCardHtml(it)).join("")}
            </div>
          </div>
        `
        : `
          <div class="mt-5 card rounded-xl p-6 text-center text-xs text-[#52606d]">
            ${state.year} 年 ${state.month} 月尚無符合篩選條件的戰報紀錄，可使用上方「跳至最新紀錄」或切換月份檢視。
          </div>
        `;

      containerEl.innerHTML = `
        <div class="card rounded-xl overflow-hidden shadow-sm">
          <div class="px-4 py-3 bg-[#f8faf5] border-b border-[#d9e2ce] flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" data-cal-nav="prev" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-[#cbd5c0] text-[#1f2937] hover:bg-[#eef4e2]">← 上個月</button>
              <div class="text-base font-extrabold text-[#0f3a2a] px-2 font-mono">${state.year} 年 ${state.month} 月</div>
              <button type="button" data-cal-nav="next" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-[#cbd5c0] text-[#1f2937] hover:bg-[#eef4e2]">下個月 →</button>
              <button type="button" data-cal-nav="latest" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0f3a2a] text-[#a3e635] hover:opacity-90 ml-1">跳至最新紀錄</button>
            </div>
            <div class="flex flex-wrap items-center gap-3 text-xs text-[#52606d]">
              <span class="font-medium text-[#111827]">本月 <span class="font-mono font-bold text-[#0f3a2a]">${monthTotal}</span> 筆${monthRaidCount && monthMplusCount ? `（團隊 ${monthRaidCount} · M+ ${monthMplusCount}）` : ""}</span>
              <span class="hidden sm:inline-flex items-center gap-2 text-[11px]">
                <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#16a34a] inline-block"></span>擊殺／限時</span>
                <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#eab308] inline-block"></span>超時</span>
                <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#dc2626] inline-block"></span>滅團／未通關</span>
              </span>
            </div>
          </div>

          <div class="overflow-x-auto">
            <div class="min-w-[720px]">
              <div class="grid grid-cols-7 bg-[#eef4e2] border-b border-[#d9e2ce] text-center text-xs font-bold text-[#0f3a2a]">
                ${WEEKDAYS.map((w) => `<div class="py-2 border-r last:border-r-0 border-[#d9e2ce]">${w}</div>`).join("")}
              </div>
              <div class="grid grid-cols-7">
                ${cellsHtml.join("")}
              </div>
            </div>
          </div>
        </div>
        ${detailHtml}
      `;

      // Wire month navigation
      containerEl.querySelectorAll("[data-cal-nav]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.dataset.calNav;
          if (act === "prev") {
            state.month--;
            if (state.month < 1) { state.month = 12; state.year--; }
            state.selectedDate = null;
          } else if (act === "next") {
            state.month++;
            if (state.month > 12) { state.month = 1; state.year++; }
            state.selectedDate = null;
          } else if (act === "latest") {
            const l = getLatestDateParts(items);
            state.year = l.y;
            state.month = l.m;
            state.selectedDate = l.key;
          }
          render(containerEl, items);
        });
      });

      // Wire day selection
      containerEl.querySelectorAll(".cal-day-cell").forEach((cell) => {
        const dk = cell.dataset.calDay;
        if (!dk || !byDate[dk]) return;
        cell.addEventListener("click", (e) => {
          if (e.target.closest("a.cal-entry")) return;
          state.selectedDate = dk;
          render(containerEl, items);
          const cards = containerEl.querySelector("#cal-day-cards");
          if (cards) cards.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      });

      // Wire WCL-style floating hover tooltips
      containerEl.querySelectorAll("[data-cal-tip]").forEach((el) => {
        const it = itemRegistry[Number(el.dataset.calTip)];
        if (!it) return;
        const isRaid = it.category === "raid" || (!it.category && it.raid);
        const html = isRaid ? buildRaidTooltipHtml(it) : buildMplusTooltipHtml(it);
        el.addEventListener("mouseenter", (e) => showTooltip(html, e));
        el.addEventListener("mousemove", moveTooltip);
        el.addEventListener("mouseleave", hideTooltip);
      });

      if (typeof opts.onAfterRender === "function") {
        opts.onAfterRender(containerEl);
      }
    }

    return { render };
  }

  window.WowCalendarView = {
    create: createCalendarController,
    renderRaidBossQuickLinks: renderRaidBossQuickLinks
  };
})();
