(function (global) {
  "use strict";

  const ALT_STORAGE_KEY = "wow_reports_alt_groups_v1";
  const LEGACY_ALT_STORAGE_KEY = "wow_reports_mplus_alt_groups_v1";

  const CLASS_COLORS = {
    DeathKnight: "#C41E3A",
    DemonHunter: "#9333EA",
    Druid: "#D96200",
    Evoker: "#0F766E",
    Hunter: "#4D7C0F",
    Mage: "#0284C7",
    Monk: "#059669",
    Paladin: "#C83E7A",
    Priest: "#475569",
    Rogue: "#A16207",
    Shaman: "#0070DD",
    Warlock: "#6D28D9",
    Warrior: "#8C5A2B",
    Unknown: "#374151"
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clsColor(wowClass) {
    return CLASS_COLORS[wowClass] || "#374151";
  }

  function fmtNum(v) {
    const n = Number(v || 0);
    if (n >= 1e8) return (n / 1e8).toFixed(2) + "億";
    if (n >= 1e4) return (n / 1e4).toFixed(1) + "萬";
    return Math.round(n).toLocaleString("zh-TW");
  }

  function wclStyle(pct) {
    if (pct == null || Number.isNaN(pct)) {
      return { color: "#6b7280", bg: "#f3f4f6", border: "#e5e7eb", label: "-" };
    }
    const p = Math.round(pct);
    if (p >= 100) return { color: "#92400e", bg: "#fef3c7", border: "#f59e0b", label: p + "%" };
    if (p >= 99) return { color: "#be185d", bg: "#fce7f3", border: "#f472b6", label: p + "%" };
    if (p >= 95) return { color: "#c2410c", bg: "#ffedd5", border: "#fb923c", label: p + "%" };
    if (p >= 75) return { color: "#6d28d9", bg: "#f3e8ff", border: "#c084fc", label: p + "%" };
    if (p >= 50) return { color: "#1d4ed8", bg: "#dbeafe", border: "#60a5fa", label: p + "%" };
    if (p >= 25) return { color: "#15803d", bg: "#dcfce7", border: "#86efac", label: p + "%" };
    return { color: "#4b5563", bg: "#f3f4f6", border: "#d1d5db", label: p + "%" };
  }

  function renderWclPill(pct, prefix) {
    const st = wclStyle(pct);
    const pfx = prefix ? `<span class="opacity-75 mr-0.5">${esc(prefix)}</span>` : "";
    return `<span class="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold font-mono border" style="color:${st.color};background:${st.bg};border-color:${st.border}">${pfx}${st.label}</span>`;
  }

  function mostFreq(mapObj) {
    let bestK = "";
    let bestV = -1;
    for (const [k, v] of Object.entries(mapObj || {})) {
      if (v > bestV) { bestV = v; bestK = k; }
    }
    return bestK;
  }

  function mergeCountMaps(target, src) {
    for (const [k, v] of Object.entries(src || {})) {
      target[k] = (target[k] || 0) + (Number(v) || 0);
    }
  }

  function normalizeAltGroups(raw) {
    const out = {};
    const altOwner = new Map();
    if (!raw || typeof raw !== "object") return out;

    // First pass: collect valid entries
    const entries = Object.entries(raw);
    for (const [mainRaw, altsRaw] of entries) {
      const main = String(mainRaw || "").trim();
      if (!main || !Array.isArray(altsRaw)) continue;
      for (const aRaw of altsRaw) {
        const alt = String(aRaw || "").trim();
        if (!alt || alt === main) continue;
        if (altOwner.has(alt)) continue;
        altOwner.set(alt, main);
      }
    }

    // Flatten chains (if A->B and B->C, resolve A->C)
    function resolveRoot(name) {
      let cur = name;
      const seen = new Set();
      while (altOwner.has(cur) && !seen.has(cur)) {
        seen.add(cur);
        cur = altOwner.get(cur);
      }
      return cur;
    }

    for (const [alt] of altOwner.entries()) {
      const root = resolveRoot(alt);
      if (root === alt) continue;
      if (!out[root]) out[root] = [];
      if (!out[root].includes(alt)) out[root].push(alt);
    }
    return out;
  }

  function loadAltGroups(defaultGroups) {
    const base = normalizeAltGroups(defaultGroups || {});
    try {
      const raw = localStorage.getItem(ALT_STORAGE_KEY) || localStorage.getItem(LEGACY_ALT_STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      return normalizeAltGroups(parsed);
    } catch {
      return base;
    }
  }

  function saveAltGroups(groups) {
    const clean = normalizeAltGroups(groups);
    try {
      localStorage.setItem(ALT_STORAGE_KEY, JSON.stringify(clean));
    } catch {}
    return clean;
  }

  function resetAltGroups(defaultGroups) {
    try {
      localStorage.removeItem(ALT_STORAGE_KEY);
      localStorage.removeItem(LEGACY_ALT_STORAGE_KEY);
    } catch {}
    return normalizeAltGroups(defaultGroups || {});
  }

  function buildAltToMainMap(altGroups) {
    const map = new Map();
    for (const [main, alts] of Object.entries(altGroups || {})) {
      for (const a of (alts || [])) {
        map.set(a, main);
      }
    }
    return map;
  }

  function buildRosterCatalog(seasonData, preferMode, globalRoster) {
    const map = new Map();
    const raidPlayers = seasonData?.raid?.players || [];
    const mpPlayers = seasonData?.mplus?.allPlayers || [];

    const first = preferMode === "mplus" ? mpPlayers : raidPlayers;
    const second = preferMode === "mplus" ? raidPlayers : mpPlayers;

    for (const list of [first, second]) {
      for (const p of list) {
        if (!map.has(p.name)) {
          map.set(p.name, {
            name: p.name,
            wowClass: p.wowClass || "Unknown",
            primarySpec: p.primarySpec || "",
            raidPulls: 0,
            mplusRuns: 0,
            inCurrentSeason: true
          });
        }
      }
    }
    for (const g of (globalRoster || [])) {
      if (!map.has(g.name)) {
        map.set(g.name, {
          name: g.name,
          wowClass: g.wowClass || "Unknown",
          primarySpec: g.primarySpec || "",
          raidPulls: 0,
          mplusRuns: 0,
          inCurrentSeason: false
        });
      }
    }
    for (const p of raidPlayers) {
      const r = map.get(p.name);
      if (r) {
        r.raidPulls = p.pullsAttended || 0;
        r.inCurrentSeason = true;
        if (r.wowClass === "Unknown" && p.wowClass) r.wowClass = p.wowClass;
      }
    }
    for (const p of mpPlayers) {
      const r = map.get(p.name);
      if (r) {
        r.mplusRuns = p.runs || 0;
        r.inCurrentSeason = true;
        if (r.wowClass === "Unknown" && p.wowClass) r.wowClass = p.wowClass;
      }
    }

    return [...map.values()].sort((a, b) => {
      if (a.inCurrentSeason !== b.inCurrentSeason) return a.inCurrentSeason ? -1 : 1;
      if (preferMode === "mplus") {
        return (b.mplusRuns - a.mplusRuns) || (b.raidPulls - a.raidPulls) || a.name.localeCompare(b.name, "zh-Hant");
      }
      return (b.raidPulls - a.raidPulls) || (b.mplusRuns - a.mplusRuns) || a.name.localeCompare(b.name, "zh-Hant");
    });
  }

  // ==================== MERGE LOGIC: RAID ====================
  function computeRaidPlayers(raidData, altGroups, catalogMap) {
    const rawPlayers = raidData?.players || [];
    const totalNights = raidData?.totalNights || 0;
    const totalPulls = raidData?.totalPulls || 0;
    const altToMain = buildAltToMainMap(altGroups);
    const groups = new Map();

    for (const p of rawPlayers) {
      const targetMain = altToMain.get(p.name) || p.name;
      if (!groups.has(targetMain)) {
        const cat = catalogMap.get(targetMain);
        groups.set(targetMain, {
          mainName: targetMain,
          wowClass: targetMain === p.name ? p.wowClass : (cat?.wowClass || p.wowClass),
          isSelf: p.isSelf || targetMain === "傻黛",
          members: [],
          roleCounts: {},
          specCounts: {},
          ilvlSum: 0, ilvlCount: 0,
          attendedDates: new Set(),
          pullKeys: new Set(),
          killPullKeys: new Set(),
          pullsFallback: 0,
          killsFallback: 0,
          dpsSum: 0, dpsCount: 0,
          hpsSum: 0, hpsCount: 0,
          parseSum: 0, parseCount: 0,
          ilvlPctSum: 0, ilvlPctCount: 0,
          vsMedianSum: 0, vsMedianCount: 0,
          overhealSum: 0, overhealCount: 0,
          preWipeDeaths: 0,
          defTotal: 0,
          potTotal: 0,
          stoneTotal: 0,
          dpsPotTotal: 0,
          intTotal: 0,
          dspTotal: 0,
          totalDt: 0,
          avoidableDmg: 0,
          eggsCarriedTotal: 0,
          greenWaveHitsTotal: 0,
          barrageHitsTotal: 0,
          nightMap: new Map()
        });
      }

      const g = groups.get(targetMain);
      if (p.name === targetMain && p.wowClass) g.wowClass = p.wowClass;
      if (p.isSelf) g.isSelf = true;

      g.members.push({
        name: p.name,
        wowClass: p.wowClass || "Unknown",
        isMain: p.name === targetMain,
        pulls: p.pullsAttended || 0,
        nights: p.nightsAttended || 0,
        spec: p.primarySpec || ""
      });

      mergeCountMaps(g.roleCounts, p.roleCounts || { [p.primaryRole || ""]: p.pullsAttended || 1 });
      mergeCountMaps(g.specCounts, p.specCounts || { [p.primarySpec || ""]: p.pullsAttended || 1 });

      g.ilvlSum += (p.ilvlSum != null ? p.ilvlSum : (p.avgIlvl || 0) * (p.pullsAttended || 1));
      g.ilvlCount += (p.ilvlCount != null ? p.ilvlCount : (p.avgIlvl ? (p.pullsAttended || 1) : 0));

      for (const d of (p.attendedDates || [])) g.attendedDates.add(d);
      if (Array.isArray(p.pullKeys) && p.pullKeys.length) {
        for (const k of p.pullKeys) g.pullKeys.add(k);
        for (const k of (p.killPullKeys || [])) g.killPullKeys.add(k);
      } else {
        g.pullsFallback += (p.pullsAttended || 0);
        g.killsFallback += (p.killsAttended || 0);
      }

      g.dpsSum += (p.dpsSum != null ? p.dpsSum : (p.avgDps || 0) * (p.pullsAttended || 1));
      g.dpsCount += (p.dpsCount != null ? p.dpsCount : (p.pullsAttended || 1));
      g.hpsSum += (p.hpsSum != null ? p.hpsSum : (p.avgHps || 0) * (p.pullsAttended || 1));
      g.hpsCount += (p.hpsCount != null ? p.hpsCount : (p.pullsAttended || 1));

      if (p.parseCount != null) {
        g.parseSum += (p.parseSum || 0);
        g.parseCount += p.parseCount;
      } else if (p.avgParsePct != null) {
        g.parseSum += p.avgParsePct;
        g.parseCount += 1;
      }

      if (p.ilvlPctCount != null) {
        g.ilvlPctSum += (p.ilvlPctSum || 0);
        g.ilvlPctCount += p.ilvlPctCount;
      } else if (p.avgIlvlPct != null) {
        g.ilvlPctSum += p.avgIlvlPct;
        g.ilvlPctCount += 1;
      }

      if (p.vsMedianCount != null) {
        g.vsMedianSum += (p.vsMedianSum || 0);
        g.vsMedianCount += p.vsMedianCount;
      } else if (p.avgVsMedianPct != null) {
        g.vsMedianSum += p.avgVsMedianPct;
        g.vsMedianCount += 1;
      }

      if (p.overhealCount != null) {
        g.overhealSum += (p.overhealSum || 0);
        g.overhealCount += p.overhealCount;
      } else if (p.overhealAvgPct != null) {
        g.overhealSum += p.overhealAvgPct;
        g.overhealCount += 1;
      }

      g.preWipeDeaths += (p.preWipeDeaths || 0);
      g.defTotal += (p.defTotal || 0);
      g.potTotal += (p.potTotal || 0);
      g.stoneTotal += (p.stoneTotal || 0);
      g.dpsPotTotal += (p.dpsPotTotal || 0);
      g.intTotal += (p.intTotal || 0);
      g.dspTotal += (p.dspTotal || 0);
      g.totalDt += (p.totalDt || 0);
      g.avoidableDmg += (p.avoidableDmg || 0);
      g.eggsCarriedTotal += (p.eggsCarriedTotal || 0);
      g.greenWaveHitsTotal += (p.greenWaveHitsTotal || 0);
      g.barrageHitsTotal += (p.barrageHitsTotal || 0);

      for (const nr of (p.recentNights || [])) {
        if (!g.nightMap.has(nr.date)) {
          g.nightMap.set(nr.date, {
            date: nr.date,
            title: nr.title,
            path: nr.path,
            pulls: 0,
            kills: 0,
            chars: new Map()
          });
        }
        const entry = g.nightMap.get(nr.date);
        entry.pulls += (nr.pulls || 0);
        entry.kills += (nr.kills || 0);
        entry.chars.set(p.name, { name: p.name, wowClass: p.wowClass || "Unknown", pulls: nr.pulls || 0 });
      }
    }

    const result = [...groups.values()].map((g) => {
      const primaryRole = mostFreq(g.roleCounts) || "輸出";
      const primarySpec = mostFreq(g.specCounts) || "";
      const nightsAttended = g.attendedDates.size;
      const nightAttendancePct = totalNights > 0 ? Math.round((nightsAttended / totalNights) * 100) : 0;
      const pullsAttended = g.pullKeys.size > 0 ? g.pullKeys.size : Math.min(totalPulls || 999, g.pullsFallback);
      const killsAttended = g.killPullKeys.size > 0 ? g.killPullKeys.size : g.killsFallback;
      const pullAttendancePct = totalPulls > 0 ? Math.round((pullsAttended / totalPulls) * 100) : 0;

      const avgIlvl = g.ilvlCount > 0 ? Math.round(g.ilvlSum / g.ilvlCount) : 0;
      const avgDps = g.dpsCount > 0 ? Math.round(g.dpsSum / g.dpsCount) : 0;
      const avgHps = g.hpsCount > 0 ? Math.round(g.hpsSum / g.hpsCount) : 0;
      const avgParsePct = g.parseCount > 0 ? Math.round(g.parseSum / g.parseCount) : null;
      const avgIlvlPct = g.ilvlPctCount > 0 ? Math.round(g.ilvlPctSum / g.ilvlPctCount) : null;
      const avgVsMedianPct = g.vsMedianCount > 0 ? Math.round(g.vsMedianSum / g.vsMedianCount) : null;
      const overhealAvgPct = g.overhealCount > 0 ? Number((g.overhealSum / g.overhealCount).toFixed(1)) : null;

      const deathsPerPull = Number((g.preWipeDeaths / Math.max(1, pullsAttended)).toFixed(2));
      const defPerPull = Number((g.defTotal / Math.max(1, pullsAttended)).toFixed(1));
      const avoidableSharePct = g.totalDt > 0 ? Number(((g.avoidableDmg / g.totalDt) * 100).toFixed(1)) : 0;

      // Dynamic constructive badges, strengths & 1 gentle coaching tip
      const badges = [];
      const strengths = [];
      if (g.isSelf) badges.push("⭐ 本尊");
      if (nightsAttended === totalNights && totalNights >= 2) {
        badges.push("🏅 全勤核心");
        strengths.push(`本季 ${nightsAttended}/${totalNights} 晚全勤參與（共 ${pullsAttended} 場），出團穩定度滿分。`);
      } else if (nightAttendancePct >= 66) {
        badges.push("📅 高出席率");
        strengths.push(`本季出席 ${nightsAttended}/${totalNights} 晚（${pullsAttended} 場），是團隊主力班底。`);
      }
      if (avgParsePct != null && avgParsePct >= 75) {
        badges.push(primaryRole === "補師" ? "💚 高效治療" : "⚔️ 紫分主力");
        strengths.push(`擊殺場 WCL 平均達 ${avgParsePct}%（同裝等 ${avgIlvlPct ?? avgParsePct}%），數值貢獻亮眼。`);
      } else if (avgVsMedianPct != null && avgVsMedianPct >= 100) {
        badges.push(primaryRole === "補師" ? "💚 達標治療" : "⚔️ 穩定達標");
        strengths.push(`實戰表現高於專精通關中位數（${avgVsMedianPct}%），穩定支撐團隊進度。`);
      }
      if (g.eggsCarriedTotal >= 6) {
        badges.push(`🥚 搬蛋主力(${g.eggsCarriedTotal}次)`);
        strengths.push(`烏拉特克主動搬蛋累計 ${g.eggsCarriedTotal} 次，大幅分擔團隊機制壓力！`);
      }
      if (deathsPerPull <= 0.2 && pullsAttended >= 5) {
        badges.push("🛡️ 生存穩健");
        strengths.push(`崩盤前場均僅 ${deathsPerPull} 死（場均主動減傷 ${defPerPull} 次），站位與自保意識極佳。`);
      } else if (defPerPull >= 3.0) {
        badges.push("🛡️ 自救積極");
        strengths.push(`場均主動減傷 ${defPerPull} 次，高壓期自救反應積極。`);
      }
      if (g.intTotal >= 8) {
        badges.push(`⚡ 斷法主力(${g.intTotal})`);
        strengths.push(`累計關鍵斷法 ${g.intTotal} 次，有效壓制高危讀條。`);
      }
      if (g.dspTotal >= 15) {
        badges.push(`✨ 驅散貢獻(${g.dspTotal})`);
        strengths.push(`累計驅散 ${g.dspTotal} 次，團隊減益處理迅速。`);
      }
      if (!strengths.length) {
        strengths.push(`積極配合團隊調度出戰 ${pullsAttended} 場（${primarySpec}），持續累積副本熟練度！`);
      }

      let coachTip = "各項表現都很均衡，保持目前出勤節奏與自保習慣即可！";
      if (deathsPerPull >= 0.45 && g.potTotal + g.stoneTotal <= Math.floor(g.preWipeDeaths * 0.4)) {
        coachTip = `本季崩盤前累計 ${g.preWipeDeaths} 死，但大紅水／治療石僅用 ${g.potTotal + g.stoneTotal} 次；把銀月城生命藥水綁在順手熱鍵、低於 45% 血即喝，生存率會立刻有感提升。`;
      } else if (g.greenWaveHitsTotal >= 4) {
        coachTip = `烏拉特克累計撞到綠波（腐蝕波）${g.greenWaveHitsTotal} 次，預判波次行進方向提早半拍側移，能省下大量額外治療壓力。`;
      } else if (avoidableSharePct >= 14) {
        coachTip = `可規避機制承傷佔個人總承傷 ${avoidableSharePct}%，高壓走位期優先確保站位安全再補輸出／治療會更穩。`;
      } else if (primaryRole !== "補師" && g.dpsPotTotal === 0 && pullsAttended >= 5) {
        coachTip = `本季 ${pullsAttended} 場尚未使用爆發藥水，建議在開荒嗜血／斬殺期補上爆發藥水加速壓過關鍵階段。`;
      } else if (avgVsMedianPct != null && avgVsMedianPct < 82 && avgIlvl >= 325) {
        coachTip = `目前平均約為同專精通關中位數的 ${avgVsMedianPct}%，可對照時間軸將 2 分鐘爆發對齊易傷與嗜血窗口，輸出／治療量還有明顯成長空間。`;
      } else if (primaryRole === "補師" && overhealAvgPct != null && overhealAvgPct >= 42) {
        coachTip = `本季平均溢補率 ${overhealAvgPct}%，可依治療排軸將核心大招留給固定高壓掉血波段，進一步提高法力與大招效益。`;
      }

      const membersSorted = g.members.sort((a, b) => (b.isMain ? 1 : 0) - (a.isMain ? 1 : 0) || b.pulls - a.pulls);
      const recentNights = [...g.nightMap.values()]
        .map((n) => ({
          ...n,
          chars: [...n.chars.values()]
        }))
        .sort((a, b) => b.date.localeCompare(a.date));

      return {
        name: g.mainName,
        wowClass: g.wowClass,
        isSelf: g.isSelf,
        mergedChars: membersSorted,
        primaryRole,
        primarySpec,
        specs: Object.keys(g.specCounts),
        avgIlvl,
        nightsAttended,
        totalNights,
        nightAttendancePct,
        attendedDates: [...g.attendedDates].sort(),
        pullsAttended,
        totalPulls,
        pullAttendancePct,
        killsAttended,
        avgDps,
        avgHps,
        avgParsePct,
        avgIlvlPct,
        avgVsMedianPct,
        overhealAvgPct,
        preWipeDeaths: g.preWipeDeaths,
        deathsPerPull,
        defTotal: g.defTotal,
        defPerPull,
        potTotal: g.potTotal,
        stoneTotal: g.stoneTotal,
        dpsPotTotal: g.dpsPotTotal,
        intTotal: g.intTotal,
        dspTotal: g.dspTotal,
        avoidableDmg: g.avoidableDmg,
        avoidableSharePct,
        eggsCarriedTotal: g.eggsCarriedTotal,
        greenWaveHitsTotal: g.greenWaveHitsTotal,
        barrageHitsTotal: g.barrageHitsTotal,
        badges: badges.slice(0, 4),
        strengths: strengths.slice(0, 3),
        coachTip,
        recentNights
      };
    }).sort((a, b) =>
      b.nightsAttended - a.nightsAttended ||
      b.pullsAttended - a.pullsAttended ||
      (b.avgParsePct ?? -1) - (a.avgParsePct ?? -1) ||
      a.name.localeCompare(b.name, "zh-Hant")
    );

    return result;
  }

  // ==================== MERGE LOGIC: M+ TOP 15 ====================
  function computeMplusTop15(mplusData, altGroups, catalogMap) {
    const rawPlayers = mplusData?.allPlayers || [];
    const altToMain = buildAltToMainMap(altGroups);
    const groups = new Map();

    for (const p of rawPlayers) {
      const targetMain = altToMain.get(p.name) || p.name;
      if (!groups.has(targetMain)) {
        const cat = catalogMap.get(targetMain);
        groups.set(targetMain, {
          mainName: targetMain,
          wowClass: targetMain === p.name ? p.wowClass : (cat?.wowClass || p.wowClass),
          isSelf: p.isSelf || targetMain === "傻黛",
          members: [],
          roleCounts: {},
          specCounts: {},
          ilvlSum: 0, ilvlCount: 0,
          runs: 0, timed: 0, overtime: 0, failed: 0,
          maxKeyLevel: 0,
          dpsSum: 0, dpsCount: 0,
          hpsSum: 0, hpsCount: 0,
          dpsBracketSum: 0, dpsBracketCount: 0,
          hpsBracketSum: 0, hpsBracketCount: 0,
          vsMedianSum: 0, vsMedianCount: 0,
          deathsTotal: 0,
          intTotal: 0,
          dspTotal: 0,
          ccTotal: 0,
          defTotal: 0,
          potTotal: 0,
          stoneTotal: 0,
          dpsPotTotal: 0,
          brTotal: 0,
          runMap: new Map()
        });
      }

      const g = groups.get(targetMain);
      if (p.name === targetMain && p.wowClass) g.wowClass = p.wowClass;
      if (p.isSelf) g.isSelf = true;

      g.members.push({
        name: p.name,
        wowClass: p.wowClass || "Unknown",
        isMain: p.name === targetMain,
        runs: p.runs || 0,
        spec: p.primarySpec || ""
      });

      mergeCountMaps(g.roleCounts, p.roleCounts || { [p.primaryRole || ""]: p.runs || 1 });
      mergeCountMaps(g.specCounts, p.specCounts || { [p.primarySpec || ""]: p.runs || 1 });

      g.ilvlSum += (p.ilvlSum || 0);
      g.ilvlCount += (p.ilvlCount || 0);
      g.runs += (p.runs || 0);
      g.timed += (p.timed || 0);
      g.overtime += (p.overtime || 0);
      g.failed += (p.failed || 0);
      if ((p.maxKeyLevel || 0) > g.maxKeyLevel) g.maxKeyLevel = p.maxKeyLevel;

      g.dpsSum += (p.dpsSum || 0);
      g.dpsCount += (p.dpsCount || 0);
      g.hpsSum += (p.hpsSum || 0);
      g.hpsCount += (p.hpsCount || 0);
      g.dpsBracketSum += (p.dpsBracketSum || 0);
      g.dpsBracketCount += (p.dpsBracketCount || 0);
      g.hpsBracketSum += (p.hpsBracketSum || 0);
      g.hpsBracketCount += (p.hpsBracketCount || 0);
      g.vsMedianSum += (p.vsMedianSum || 0);
      g.vsMedianCount += (p.vsMedianCount || 0);

      g.deathsTotal += (p.deathsTotal || 0);
      g.intTotal += (p.intTotal || 0);
      g.dspTotal += (p.dspTotal || 0);
      g.ccTotal += (p.ccTotal || 0);
      g.defTotal += (p.defTotal || 0);
      g.potTotal += (p.potTotal || 0);
      g.stoneTotal += (p.stoneTotal || 0);
      g.dpsPotTotal += (p.dpsPotTotal || 0);
      g.brTotal += (p.brTotal || 0);

      for (const r of (p.recentRuns || [])) {
        const key = r.runId || `${r.date}#${r.path}`;
        if (!g.runMap.has(key)) {
          g.runMap.set(key, { ...r });
        }
      }
    }

    const mergedAll = [...groups.values()].map((g) => {
      const primaryRole = mostFreq(g.roleCounts) || "輸出";
      const primarySpec = mostFreq(g.specCounts) || "";
      const timedRatePct = g.runs > 0 ? Math.round((g.timed / g.runs) * 100) : 0;
      const clearRatePct = g.runs > 0 ? Math.round(((g.timed + g.overtime) / g.runs) * 100) : 0;
      const avgIlvl = g.ilvlCount > 0 ? Math.round(g.ilvlSum / g.ilvlCount) : 0;
      const avgDps = g.dpsCount > 0 ? Math.round(g.dpsSum / g.dpsCount) : 0;
      const avgHps = g.hpsCount > 0 ? Math.round(g.hpsSum / g.hpsCount) : 0;
      const avgDpsBracketPct = g.dpsBracketCount > 0 ? Math.round(g.dpsBracketSum / g.dpsBracketCount) : null;
      const avgHpsBracketPct = g.hpsBracketCount > 0 ? Math.round(g.hpsBracketSum / g.hpsBracketCount) : null;
      const primaryBracketPct = primaryRole === "補師" ? avgHpsBracketPct : avgDpsBracketPct;
      const avgVsMedianPct = g.vsMedianCount > 0 ? Math.round(g.vsMedianSum / g.vsMedianCount) : null;

      const deathsPerRun = Number((g.deathsTotal / Math.max(1, g.runs)).toFixed(2));
      const intPerRun = Number((g.intTotal / Math.max(1, g.runs)).toFixed(1));
      const dspPerRun = Number((g.dspTotal / Math.max(1, g.runs)).toFixed(1));
      const ccPerRun = Number((g.ccTotal / Math.max(1, g.runs)).toFixed(1));
      const defPerRun = Number((g.defTotal / Math.max(1, g.runs)).toFixed(1));

      // Dynamic constructive badges, strengths & 1 gentle tip
      const badges = [];
      const strengths = [];
      if (g.isSelf) badges.push("⭐ 本尊");
      if (g.runs >= 10) {
        badges.push("🔥 固定車隊主力");
        strengths.push(`本季攜手出戰 ${g.runs} 場（最高 +${g.maxKeyLevel}），默契與穩定度極高。`);
      } else if (g.runs >= 5) {
        badges.push("🤝 默契戰友");
        strengths.push(`本季同行 ${g.runs} 場（最高 +${g.maxKeyLevel}），限時率 ${timedRatePct}%。`);
      }
      if (timedRatePct >= 65 && g.runs >= 4) {
        badges.push(`🟢 限時穩健(${timedRatePct}%)`);
        strengths.push(`共同出戰限時率達 ${timedRatePct}%（完賽率 ${clearRatePct}%），推進節奏俐落。`);
      }
      if (primaryBracketPct != null && primaryBracketPct >= 75) {
        badges.push(primaryRole === "補師" ? `💚 紫分補師(${primaryBracketPct}%)` : `⚔️ 紫分輸出(${primaryBracketPct}%)`);
        strengths.push(`同層數 WCL 平均達 ${primaryBracketPct}%（${primaryRole === "補師" ? "治療" : "輸出"}），數值貢獻十分亮眼！`);
      } else if (avgVsMedianPct != null && avgVsMedianPct >= 105) {
        badges.push("⚔️ 超越中位數");
        strengths.push(`平均表現達同專精中位數的 ${avgVsMedianPct}%，節奏推進有力。`);
      }
      if (intPerRun >= 14) {
        badges.push(`⚡ 斷法機器(${intPerRun}/場)`);
        strengths.push(`場均成功斷法 ${intPerRun} 次（累計 ${g.intTotal} 次），大幅壓制高危讀條。`);
      } else if (dspPerRun >= 14) {
        badges.push(`✨ 驅散核心(${dspPerRun}/場)`);
        strengths.push(`場均驅散 ${dspPerRun} 次（累計 ${g.dspTotal} 次），隊伍狀態維持順暢。`);
      }
      if (ccPerRun >= 8) {
        badges.push(`🌀 群控節奏(${ccPerRun}/場)`);
        strengths.push(`場均群控 ${ccPerRun} 次，有效緩衝高壓小怪波段。`);
      }
      if (deathsPerRun <= 0.7 && g.runs >= 4) {
        badges.push("🛡️ 生存楷模");
        strengths.push(`場均僅 ${deathsPerRun} 死（場均主動減傷 ${defPerRun} 次），生存非常穩健！`);
      }
      if (!strengths.length) {
        strengths.push(`本季攜手挑戰最高 +${g.maxKeyLevel}（共 ${g.runs} 場），持續累積高層副本經驗！`);
      }

      let coachTip = "各項大秘境指標都很均衡，保持目前斷法、減傷與推進節奏即可！";
      if (deathsPerRun >= 1.5 && g.potTotal + g.stoneTotal < Math.ceil(g.deathsTotal * 0.4)) {
        coachTip = `場均死亡 ${deathsPerRun} 次，但大紅水／治療石累計僅 ${g.potTotal + g.stoneTotal} 次；高層波段把生命藥水與個人減傷提早半秒交出，可大幅減少意外減員。`;
      } else if (primaryRole !== "補師" && intPerRun < 5 && g.runs >= 4 && !primarySpec.includes("德魯伊") && !primarySpec.includes("牧師")) {
        coachTip = `場均斷法 ${intPerRun} 次，高層小怪讀條傷害極痛，設好焦點斷法巨集能幫團隊省下大量補血壓力。`;
      } else if (primaryRole !== "補師" && g.dpsPotTotal === 0 && g.runs >= 4) {
        coachTip = `本季 ${g.runs} 場尚未使用爆發藥水，在大波合拉或嗜血首領戰配一瓶爆發藥水能明顯拉開時間餘裕。`;
      } else if (defPerRun < 3.5 && g.runs >= 4) {
        coachTip = `場均主動減傷 ${defPerRun} 次，面對全團 AOE 與高危點名時提前覆蓋減傷，能讓補師更從容應對高層尖刺傷害。`;
      } else if (primaryBracketPct != null && primaryBracketPct < 55 && g.dpsBracketCount >= 3) {
        coachTip = `同層數 WCL 平均約 ${primaryBracketPct}%，可配合坦克合波節奏把短 CD 爆發留在高血量波段，輸出／治療效率會更上一層。`;
      }

      const membersSorted = g.members.sort((a, b) => (b.isMain ? 1 : 0) - (a.isMain ? 1 : 0) || b.runs - a.runs);
      const recentRuns = [...g.runMap.values()].sort((a, b) => b.date.localeCompare(a.date));

      return {
        name: g.mainName,
        wowClass: g.wowClass,
        isSelf: g.isSelf,
        mergedChars: membersSorted,
        primaryRole,
        primarySpec,
        specs: Object.keys(g.specCounts),
        avgIlvl,
        runs: g.runs,
        timed: g.timed,
        overtime: g.overtime,
        failed: g.failed,
        timedRatePct,
        clearRatePct,
        maxKeyLevel: g.maxKeyLevel,
        avgDps,
        avgHps,
        avgDpsBracketPct,
        avgHpsBracketPct,
        primaryBracketPct,
        avgVsMedianPct,
        deathsTotal: g.deathsTotal,
        deathsPerRun,
        intTotal: g.intTotal,
        intPerRun,
        dspTotal: g.dspTotal,
        dspPerRun,
        ccTotal: g.ccTotal,
        ccPerRun,
        defTotal: g.defTotal,
        defPerRun,
        potTotal: g.potTotal,
        stoneTotal: g.stoneTotal,
        dpsPotTotal: g.dpsPotTotal,
        brTotal: g.brTotal,
        badges: badges.slice(0, 4),
        strengths: strengths.slice(0, 3),
        coachTip,
        recentRuns
      };
    }).sort((a, b) =>
      b.runs - a.runs ||
      b.timed - a.timed ||
      b.maxKeyLevel - a.maxKeyLevel ||
      (b.primaryBracketPct ?? -1) - (a.primaryBracketPct ?? -1) ||
      a.name.localeCompare(b.name, "zh-Hant")
    );

    return {
      totalUniqueMerged: mergedAll.length,
      top15: mergedAll.slice(0, 15)
    };
  }

  // ==================== ALT MERGER UI COMPONENT ====================
  function renderAltEditorHtml(altGroups, catalog, catalogMap) {
    const altToMain = buildAltToMainMap(altGroups);
    const groupEntries = Object.entries(altGroups || {});

    const mainOptions = catalog
      .filter((c) => !altToMain.has(c.name))
      .map((c) => {
        const meta = [];
        if (c.raidPulls > 0) meta.push(`團${c.raidPulls}場`);
        if (c.mplusRuns > 0) meta.push(`M+${c.mplusRuns}場`);
        return `<option value="${esc(c.name)}">${esc(c.name)}${meta.length ? `（${meta.join(" / ")}）` : ""}</option>`;
      })
      .join("");

    const altOptions = catalog
      .filter((c) => !altToMain.has(c.name) && !(altGroups[c.name] && altGroups[c.name].length))
      .map((c) => {
        const meta = [];
        if (c.raidPulls > 0) meta.push(`團${c.raidPulls}場`);
        if (c.mplusRuns > 0) meta.push(`M+${c.mplusRuns}場`);
        return `<option value="${esc(c.name)}">${esc(c.name)}${meta.length ? `（${meta.join(" / ")}）` : ""}</option>`;
      })
      .join("");

    const activeChips = groupEntries.length
      ? groupEntries.map(([main, alts]) => {
          const mCls = catalogMap.get(main)?.wowClass || "Unknown";
          const altPills = alts.map((a) => {
            const aCls = catalogMap.get(a)?.wowClass || "Unknown";
            return `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#cbd5c0] text-xs">
                <span class="font-semibold" style="color:${clsColor(aCls)}">${esc(a)}</span>
                <button type="button" data-unmerge-main="${esc(main)}" data-unmerge-alt="${esc(a)}" class="alt-unmerge-btn text-[#9ca3af] hover:text-[#dc2626] font-bold leading-none" title="解除合併">×</button>
              </span>
            `;
          }).join("");
          return `
            <div class="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#f8faf5] border border-[#d9e2ce] text-xs">
              <span class="px-1.5 py-0.5 rounded bg-[#0f3a2a] text-[#a3e635] text-[10px] font-bold">本尊</span>
              <span class="font-bold" style="color:${clsColor(mCls)}">${esc(main)}</span>
              <span class="text-[#6b7280]">⇐ 合併分身：</span>
              ${altPills}
            </div>
          `;
        }).join("")
      : `<div class="text-xs text-[#6b7280] py-1">目前尚未設定本尊／分身合併。選擇下方本尊與分身後按下「＋ 合併為分身」，團隊與 M+ 統計就會立即合併重算！</div>`;

    return `
      <div class="alt-editor-box mt-4 rounded-xl bg-[#f8faf5] border border-[#cbd5c0] p-4">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <div class="text-xs font-bold text-[#0f3a2a]">⚙️ 本尊／分身合併設定（跨賽季記憶 · 團隊 &amp; 五人 M+ 同步套用）</div>
            <div class="text-[11px] text-[#52606d] mt-0.5">設定會跨賽季自動記憶在瀏覽器中，未來切換新賽季不需重設；點「複製設定 JSON」貼給我還可寫入全站預設值，讓全團跨賽季共用。</div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" class="alt-copy-json-btn px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white border border-[#cbd5c0] text-[#1f2937] hover:bg-[#eef4e2]">📋 複製設定 JSON</button>
            <button type="button" class="alt-import-json-btn px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white border border-[#cbd5c0] text-[#1f2937] hover:bg-[#eef4e2]">📥 匯入 JSON</button>
            <button type="button" class="alt-reset-btn px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white border border-[#fecaca] text-[#b91c1c] hover:bg-[#fee2e2]">重設預設</button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 mb-3">
          <div class="flex items-center gap-1.5">
            <label class="text-[11px] font-semibold text-[#374151]">本尊</label>
            <select class="alt-main-select text-xs px-2.5 py-1.5 rounded-lg bg-white border border-[#cbd5c0] text-[#111827] focus:outline-none focus:border-[#0f3a2a]">
              <option value="">— 選擇本尊 —</option>
              ${mainOptions}
            </select>
          </div>
          <span class="text-xs text-[#6b7280] font-bold">⇐</span>
          <div class="flex items-center gap-1.5">
            <label class="text-[11px] font-semibold text-[#374151]">分身</label>
            <select class="alt-sub-select text-xs px-2.5 py-1.5 rounded-lg bg-white border border-[#cbd5c0] text-[#111827] focus:outline-none focus:border-[#0f3a2a]">
              <option value="">— 選擇分身 —</option>
              ${altOptions}
            </select>
          </div>
          <button type="button" class="alt-add-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0f3a2a] text-[#a3e635] hover:opacity-90">＋ 合併為分身</button>
          <span class="alt-feedback text-[11px] text-[#15803d] font-medium"></span>
        </div>

        <div class="space-y-1.5">
          ${activeChips}
        </div>
      </div>
    `;
  }

  function bindAltEditorEvents(rootEl, defaultAltGroups, onChange) {
    const addBtn = rootEl.querySelector(".alt-add-btn");
    const mainSel = rootEl.querySelector(".alt-main-select");
    const subSel = rootEl.querySelector(".alt-sub-select");
    const fb = rootEl.querySelector(".alt-feedback");
    const defaultGroups = defaultAltGroups || {};

    if (addBtn && mainSel && subSel) {
      addBtn.addEventListener("click", () => {
        const m = mainSel.value;
        const a = subSel.value;
        if (!m || !a) {
          if (fb) { fb.textContent = "請先同時選擇本尊與分身"; fb.style.color = "#b45309"; }
          return;
        }
        if (m === a) {
          if (fb) { fb.textContent = "本尊與分身不能是同一個角色"; fb.style.color = "#dc2626"; }
          return;
        }
        const cur = loadAltGroups(defaultGroups);
        if (!cur[m]) cur[m] = [];
        if (!cur[m].includes(a)) cur[m].push(a);
        saveAltGroups(cur);
        onChange();
      });
    }

    rootEl.querySelectorAll(".alt-unmerge-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.unmergeMain;
        const a = btn.dataset.unmergeAlt;
        const cur = loadAltGroups(defaultGroups);
        if (cur[m]) {
          cur[m] = cur[m].filter((x) => x !== a);
          if (!cur[m].length) delete cur[m];
        }
        saveAltGroups(cur);
        onChange();
      });
    });

    const copyBtn = rootEl.querySelector(".alt-copy-json-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const cur = loadAltGroups(defaultGroups);
        const txt = JSON.stringify({ altGroups: cur }, null, 2);
        navigator.clipboard.writeText(txt).then(() => {
          const old = copyBtn.textContent;
          copyBtn.textContent = "已複製 JSON ✓";
          setTimeout(() => { copyBtn.textContent = old; }, 1600);
        });
      });
    }

    const importBtn = rootEl.querySelector(".alt-import-json-btn");
    if (importBtn) {
      importBtn.addEventListener("click", () => {
        const input = window.prompt("請貼上本尊／分身設定 JSON（例如 {\"altGroups\":{\"本尊\":[\"分身\"]}}）：");
        if (!input) return;
        try {
          const parsed = JSON.parse(input);
          const obj = parsed.altGroups && typeof parsed.altGroups === "object" ? parsed.altGroups : parsed;
          saveAltGroups(obj);
          onChange();
        } catch {
          window.alert("JSON 格式不正確，請確認後再試。");
        }
      });
    }

    const resetBtn = rootEl.querySelector(".alt-reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        resetAltGroups(defaultGroups);
        onChange();
      });
    }
  }

  // ==================== RENDER: RAID SEASON PANEL ====================
  function renderRaidPlayerDetail(p, raidData, basePath) {
    const nightList = raidData?.nightList || [];
    const attendedMap = new Map((p.recentNights || []).map((n) => [n.date, n]));

    const datePills = nightList.map((n) => {
      const att = attendedMap.get(n.date);
      const shortDate = (n.date || "").slice(5).replace("-", "/");
      if (att) {
        const charSub = p.mergedChars.length > 1 && att.chars?.length
          ? `<span class="ml-1 text-[10px] opacity-85">(${att.chars.map((c) => `<span style="color:${clsColor(c.wowClass)}">${esc(c.name)}</span>`).join("+")})</span>`
          : "";
        return `
          <a href="${basePath}${esc(n.path)}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#dcfce7] text-[#15803d] border border-[#86efac] hover:bg-[#bbf7d0] transition">
            <span>✓ ${esc(shortDate)}</span>
            <span class="font-mono text-[11px] opacity-80">${att.pulls}/${n.pulls}場</span>
            ${charSub}
          </a>
        `;
      }
      return `
        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-[#f3f4f6] text-[#9ca3af] border border-[#e5e7eb]">
          ✗ ${esc(shortDate)} 未出席
        </span>
      `;
    }).join("");

    const mergedBreakdown = p.mergedChars.length > 1
      ? `<div class="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span class="text-[#52606d] font-medium">已合併角色：</span>
          ${p.mergedChars.map((m) => `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#d9e2ce]">
              ${m.isMain ? `<span class="text-[10px] font-bold text-[#0f3a2a]">本尊</span>` : `<span class="text-[10px] text-[#6b7280]">分身</span>`}
              <span class="font-semibold" style="color:${clsColor(m.wowClass)}">${esc(m.name)}</span>
              <span class="text-[11px] text-[#6b7280]">${m.pulls}場</span>
            </span>
          `).join("")}
        </div>`
      : "";

    const mechExtra = [];
    if (p.eggsCarriedTotal > 0) mechExtra.push(`搬蛋 ${p.eggsCarriedTotal} 次`);
    if (p.greenWaveHitsTotal > 0) mechExtra.push(`綠波 ${p.greenWaveHitsTotal} 次`);
    if (p.barrageHitsTotal > 0) mechExtra.push(`彈幕 ${p.barrageHitsTotal} 次`);

    return `
      <div class="player-detail-card mt-4 rounded-xl bg-gradient-to-br from-[#f8faf5] to-white border-2 border-[#0f3a2a]/30 p-4 sm:p-5 shadow-sm">
        <div class="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#d9e2ce]">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-lg font-extrabold" style="color:${clsColor(p.wowClass)}">${esc(p.name)}</span>
              ${p.isSelf ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#0f3a2a] text-[#a3e635]">⭐ 本尊</span>` : ""}
              <span class="px-2 py-0.5 rounded text-xs bg-[#eef4e2] text-[#0f3a2a] font-semibold">${esc(p.primaryRole)} · ${esc(p.primarySpec)}</span>
              ${p.avgIlvl > 0 ? `<span class="px-2 py-0.5 rounded text-xs font-mono bg-[#f3f4f6] text-[#4b5563]">裝等 ${p.avgIlvl}</span>` : ""}
            </div>
            ${mergedBreakdown}
            <div class="flex flex-wrap items-center gap-1.5 mt-2">
              ${(p.badges || []).map((b) => `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-[#cbd5c0] text-[#1f2937]">${esc(b)}</span>`).join("")}
            </div>
          </div>
          <button type="button" class="close-detail-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-white border border-[#cbd5c0] text-[#52606d] hover:text-[#111827] hover:bg-[#f3f4f6]">✕ 關閉評比</button>
        </div>

        <div class="mt-3">
          <div class="text-[11px] font-semibold text-[#52606d] mb-1.5">出團日期紀錄（點擊可直達該日戰報）</div>
          <div class="flex flex-wrap gap-1.5">${datePills}</div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">賽季出席率</div>
            <div class="text-xl font-extrabold text-[#0f3a2a] mt-0.5 font-mono">${p.nightsAttended}/${p.totalNights} <span class="text-xs font-semibold">晚 (${p.nightAttendancePct}%)</span></div>
            <div class="text-[11px] text-[#6b7280] mt-0.5">參與 ${p.pullsAttended}/${p.totalPulls} 場（${p.pullAttendancePct}%）· 擊殺 ${p.killsAttended}</div>
          </div>
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">擊殺 WCL 與數值</div>
            <div class="flex flex-wrap items-center gap-1.5 mt-1">
              ${renderWclPill(p.avgParsePct, "總")}
              ${p.avgIlvlPct != null ? renderWclPill(p.avgIlvlPct, "裝等") : ""}
            </div>
            <div class="text-[11px] text-[#6b7280] mt-1">${p.primaryRole === "補師" ? `均 HPS ${fmtNum(p.avgHps)}` : `均 DPS ${fmtNum(p.avgDps)}`}${p.avgVsMedianPct != null ? ` · 中位數 ${p.avgVsMedianPct}%` : ""}</div>
          </div>
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">生存與自救習慣</div>
            <div class="text-base font-extrabold mt-0.5 font-mono ${p.deathsPerPull <= 0.2 ? "text-[#15803d]" : p.deathsPerPull >= 0.45 ? "text-[#b45309]" : "text-[#1f2937]"}">崩盤前 ${p.deathsPerPull} <span class="text-xs font-normal text-[#52606d]">死/場</span></div>
            <div class="text-[11px] text-[#6b7280] mt-0.5">減傷 ${p.defPerPull}/場 · 紅水/糖 ${p.potTotal + p.stoneTotal} · 爆發水 ${p.dpsPotTotal}</div>
          </div>
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">團隊功能與機制</div>
            <div class="text-sm font-bold text-[#1f2937] mt-1">斷法 ${p.intTotal} · 驅散 ${p.dspTotal}</div>
            <div class="text-[11px] text-[#6b7280] mt-0.5">${mechExtra.length ? mechExtra.join(" · ") : `可規避承傷佔比 ${p.avoidableSharePct}%`}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          <div class="rounded-lg bg-[#f0fdf4] border border-[#bbf7d0] p-3.5">
            <div class="text-xs font-bold text-[#15803d] mb-1.5">🌟 本季亮點</div>
            <ul class="space-y-1 text-xs text-[#1f2937] list-disc pl-4">
              ${(p.strengths || []).map((s) => `<li>${esc(s)}</li>`).join("")}
            </ul>
          </div>
          <div class="rounded-lg bg-[#fffbeb] border border-[#fde68a] p-3.5">
            <div class="text-xs font-bold text-[#b45309] mb-1.5">💡 下次微調建議</div>
            <p class="text-xs text-[#374151] leading-relaxed">${esc(p.coachTip)}</p>
          </div>
        </div>
      </div>
    `;
  }

  function renderRaidSeasonPanel(containerEl, seasonData, basePath, opts) {
    if (!containerEl) return;
    if (!seasonData || !seasonData.raid || !seasonData.raid.totalNights) {
      containerEl.innerHTML = "";
      return;
    }

    const state = containerEl._raidState || {
      collapsed: false,
      showAltEditor: false,
      selectedPlayer: null
    };
    containerEl._raidState = state;

    const raidData = seasonData.raid;
    const defaultGroups = opts?.globalAltGroups || seasonData.defaultAltGroups;
    const altGroups = loadAltGroups(defaultGroups);
    const catalog = buildRosterCatalog(seasonData, "raid", opts?.globalRoster);
    const catalogMap = new Map(catalog.map((c) => [c.name, c]));
    const players = computeRaidPlayers(raidData, altGroups, catalogMap);
    const fullCount = players.filter((p) => p.nightsAttended === raidData.totalNights && raidData.totalNights > 0).length;
    const altGroupCount = Object.keys(altGroups).length;

    const selectedObj = state.selectedPlayer
      ? players.find((p) => p.name === state.selectedPlayer) || null
      : null;

    const rowsHtml = players.map((p, idx) => {
      const isSelected = selectedObj && selectedObj.name === p.name;
      const altCount = Math.max(0, (p.mergedChars?.length || 1) - 1);
      const altNames = (p.mergedChars || []).filter((m) => !m.isMain).map((m) => m.name).join("、");
      const barPct = Math.min(100, p.nightAttendancePct || 0);
      const barColor = barPct === 100 ? "#16a34a" : barPct >= 66 ? "#0f766e" : "#64748b";
      return `
        <tr data-player="${esc(p.name)}" class="raid-player-row cursor-pointer border-t border-[#e5ebd8] transition ${isSelected ? "bg-[#eef4e2]" : "hover:bg-[#f8faf5]"}">
          <td class="py-2.5 pl-3 pr-2 text-xs font-mono text-[#6b7280] w-9">${idx + 1}</td>
          <td class="py-2.5 px-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs sm:text-sm font-bold" style="color:${clsColor(p.wowClass)}">${esc(p.name)}</span>
              ${p.isSelf ? `<span class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#0f3a2a] text-[#a3e635]">⭐ 本尊</span>` : ""}
              ${altCount > 0 ? `<span class="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#ede9fe] text-[#6d28d9] border border-[#ddd6fe]" title="已合併分身：${esc(altNames)}">+${altCount} 分身</span>` : ""}
              <span class="text-[11px] text-[#6b7280] hidden sm:inline">${esc(p.primarySpec)}</span>
            </div>
          </td>
          <td class="py-2.5 px-2 w-36 sm:w-44">
            <div class="flex items-center gap-2">
              <div class="flex-1 h-2 rounded-full bg-[#e5ebd8] overflow-hidden">
                <div class="h-full rounded-full" style="width:${barPct}%;background:${barColor}"></div>
              </div>
              <span class="text-xs font-mono font-bold text-[#1f2937] shrink-0">${p.nightsAttended}/${p.totalNights} 晚</span>
            </div>
          </td>
          <td class="py-2.5 px-2 text-xs font-mono text-[#374151] hidden md:table-cell">${p.pullsAttended}/${p.totalPulls} 場 <span class="text-[#6b7280]">(${p.pullAttendancePct}%)</span></td>
          <td class="py-2.5 px-2 text-center">${renderWclPill(p.avgParsePct)}</td>
          <td class="py-2.5 px-2 text-xs font-mono text-center hidden sm:table-cell ${p.deathsPerPull <= 0.2 ? "text-[#15803d] font-semibold" : p.deathsPerPull >= 0.45 ? "text-[#b45309] font-semibold" : "text-[#4b5563]"}">${p.deathsPerPull}</td>
          <td class="py-2.5 pl-2 pr-3 text-right">
            <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${isSelected ? "bg-[#0f3a2a] text-[#a3e635]" : "bg-[#f3f4f6] text-[#374151]"}">${isSelected ? "檢視中" : "看評比 →"}</span>
          </td>
        </tr>
      `;
    }).join("");

    containerEl.innerHTML = `
      <section class="card rounded-2xl p-4 sm:p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#dcfce7] text-[#15803d] border border-[#bbf7d0]">🏆 ${esc(seasonData.meta?.label || "當前賽季")}</span>
              <h2 class="text-base sm:text-lg font-extrabold text-[#0f3a2a]">團隊出席率與個人評比</h2>
            </div>
            <p class="text-xs text-[#52606d] mt-1">
              本季累計 <span class="font-bold text-[#111827]">${raidData.totalNights}</span> 個出團夜 · <span class="font-bold text-[#111827]">${raidData.totalPulls}</span> 場（擊殺 ${raidData.totalKills}） · 全勤 <span class="font-bold text-[#15803d]">${fullCount}</span> 人 · 共 ${players.length} 位團員（點擊任一團員查看個人評比）
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="toggle-alt-btn px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${state.showAltEditor ? "bg-[#0f3a2a] text-[#a3e635] border-[#0f3a2a]" : "bg-[#f8faf5] text-[#1f2937] border-[#cbd5c0] hover:bg-[#eef4e2]"}">
              ⚙️ 本尊／分身合併${altGroupCount > 0 ? `（${altGroupCount}組）` : ""}
            </button>
            <button type="button" class="toggle-collapse-btn px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#cbd5c0] text-[#52606d] hover:text-[#111827]">
              ${state.collapsed ? "展開面板 ▾" : "收合面板 ▴"}
            </button>
          </div>
        </div>

        ${state.showAltEditor ? renderAltEditorHtml(altGroups, catalog, catalogMap) : ""}
        ${selectedObj && !state.collapsed ? renderRaidPlayerDetail(selectedObj, raidData, basePath) : ""}

        ${state.collapsed ? "" : `
          <div class="mt-4 overflow-x-auto rounded-xl border border-[#d9e2ce] bg-white">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-[#f8faf5] text-[11px] font-bold text-[#52606d]">
                  <th class="py-2 pl-3 pr-2">#</th>
                  <th class="py-2 px-2">團員</th>
                  <th class="py-2 px-2">出團夜數</th>
                  <th class="py-2 px-2 hidden md:table-cell">參與場次</th>
                  <th class="py-2 px-2 text-center">擊殺 WCL%</th>
                  <th class="py-2 px-2 text-center hidden sm:table-cell">崩盤前死/場</th>
                  <th class="py-2 pl-2 pr-3 text-right">評比</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `}
      </section>
    `;

    const rerender = () => {
      renderRaidSeasonPanel(containerEl, seasonData, basePath, opts);
      if (opts && typeof opts.onAltChange === "function") opts.onAltChange();
    };

    containerEl.querySelector(".toggle-alt-btn")?.addEventListener("click", () => {
      state.showAltEditor = !state.showAltEditor;
      if (state.showAltEditor) state.collapsed = false;
      renderRaidSeasonPanel(containerEl, seasonData, basePath, opts);
    });

    containerEl.querySelector(".toggle-collapse-btn")?.addEventListener("click", () => {
      state.collapsed = !state.collapsed;
      renderRaidSeasonPanel(containerEl, seasonData, basePath, opts);
    });

    containerEl.querySelector(".close-detail-btn")?.addEventListener("click", () => {
      state.selectedPlayer = null;
      renderRaidSeasonPanel(containerEl, seasonData, basePath, opts);
    });

    containerEl.querySelectorAll(".raid-player-row").forEach((tr) => {
      tr.addEventListener("click", () => {
        const name = tr.dataset.player;
        state.selectedPlayer = state.selectedPlayer === name ? null : name;
        renderRaidSeasonPanel(containerEl, seasonData, basePath, opts);
        if (state.selectedPlayer) {
          containerEl.querySelector(".player-detail-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    });

    if (state.showAltEditor) {
      bindAltEditorEvents(containerEl, defaultGroups, rerender);
    }
  }

  // ==================== RENDER: M+ TOP 15 SEASON PANEL ====================
  function renderMplusResultDot(resultType, resultLabel) {
    if (resultType === "timed") {
      return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#dcfce7] text-[#15803d]"><span class="w-1.5 h-1.5 rounded-full bg-[#16a34a]"></span>${esc(resultLabel)}</span>`;
    }
    if (resultType === "overtime") {
      return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#fef3c7] text-[#b45309]"><span class="w-1.5 h-1.5 rounded-full bg-[#eab308]"></span>${esc(resultLabel)}</span>`;
    }
    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#fee2e2] text-[#b91c1c]"><span class="w-1.5 h-1.5 rounded-full bg-[#dc2626]"></span>${esc(resultLabel)}</span>`;
  }

  function renderMplusPlayerDetail(p, basePath) {
    const mergedBreakdown = p.mergedChars.length > 1
      ? `<div class="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span class="text-[#52606d] font-medium">已合併角色：</span>
          ${p.mergedChars.map((m) => `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#d9e2ce]">
              ${m.isMain ? `<span class="text-[10px] font-bold text-[#0f3a2a]">本尊</span>` : `<span class="text-[10px] text-[#6b7280]">分身</span>`}
              <span class="font-semibold" style="color:${clsColor(m.wowClass)}">${esc(m.name)}</span>
              <span class="text-[11px] text-[#6b7280]">${m.runs}場</span>
            </span>
          `).join("")}
        </div>`
      : "";

    const runsHtml = (p.recentRuns || []).slice(0, 8).map((r) => {
      const charTag = p.mergedChars.length > 1 && r.charName
        ? `<span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#f8fafc] border border-[#e2e8f0]" style="color:${clsColor(r.charClass)}">${esc(r.charName)}</span>`
        : "";
      return `
        <a href="${basePath}${esc(r.path)}" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#e5ebd8] hover:border-[#0f3a2a]/40 hover:bg-[#f8faf5] transition text-xs">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="font-mono text-[#6b7280]">${esc(r.date)}</span>
            <span class="font-bold text-[#111827] px-1.5 py-0.5 rounded bg-[#f3f4f6]">${esc(r.keyLevel)}</span>
            <span class="font-bold text-[#0f3a2a]">${esc(r.dungeon)}</span>
            ${renderMplusResultDot(r.resultType, r.resultLabel)}
            ${charTag}
          </div>
          <div class="flex items-center gap-2">
            ${r.dpsPct != null ? renderWclPill(r.dpsPct, "傷") : ""}
            ${r.hpsPct != null ? renderWclPill(r.hpsPct, "治") : ""}
            <span class="text-[11px] font-mono ${r.deaths === 0 ? "text-[#15803d]" : "text-[#6b7280]"}">${r.deaths}死</span>
          </div>
        </a>
      `;
    }).join("");

    return `
      <div class="player-detail-card mt-4 rounded-xl bg-gradient-to-br from-[#f8faf5] to-white border-2 border-[#0f3a2a]/30 p-4 sm:p-5 shadow-sm">
        <div class="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#d9e2ce]">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-lg font-extrabold" style="color:${clsColor(p.wowClass)}">${esc(p.name)}</span>
              ${p.isSelf ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#0f3a2a] text-[#a3e635]">⭐ 本尊</span>` : ""}
              <span class="px-2 py-0.5 rounded text-xs bg-[#ede9fe] text-[#6d28d9] font-semibold">${esc(p.primaryRole)} · ${esc(p.primarySpec)}</span>
              ${p.avgIlvl > 0 ? `<span class="px-2 py-0.5 rounded text-xs font-mono bg-[#f3f4f6] text-[#4b5563]">裝等 ${p.avgIlvl}</span>` : ""}
            </div>
            ${mergedBreakdown}
            <div class="flex flex-wrap items-center gap-1.5 mt-2">
              ${(p.badges || []).map((b) => `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-[#cbd5c0] text-[#1f2937]">${esc(b)}</span>`).join("")}
            </div>
          </div>
          <button type="button" class="close-detail-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-white border border-[#cbd5c0] text-[#52606d] hover:text-[#111827] hover:bg-[#f3f4f6]">✕ 關閉評比</button>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">同行與限時率</div>
            <div class="text-xl font-extrabold text-[#0f3a2a] mt-0.5 font-mono">${p.runs} <span class="text-xs font-semibold">場 · 限時 ${p.timedRatePct}%</span></div>
            <div class="text-[11px] text-[#6b7280] mt-0.5">🟢${p.timed} · 🟡${p.overtime} · 🔴${p.failed} · 最高 +${p.maxKeyLevel}</div>
          </div>
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">同層數 WCL 平均</div>
            <div class="flex flex-wrap items-center gap-1.5 mt-1">
              ${renderWclPill(p.avgDpsBracketPct, "輸出")}
              ${renderWclPill(p.avgHpsBracketPct, "治療")}
            </div>
            <div class="text-[11px] text-[#6b7280] mt-1">${p.primaryRole === "補師" ? `均 HPS ${fmtNum(p.avgHps)}` : `均 DPS ${fmtNum(p.avgDps)}`}${p.avgVsMedianPct != null ? ` · 中位數 ${p.avgVsMedianPct}%` : ""}</div>
          </div>
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">功能與控場節奏</div>
            <div class="text-sm font-bold text-[#1f2937] mt-1">斷法 ${p.intPerRun}/場 · 驅散 ${p.dspPerRun}/場</div>
            <div class="text-[11px] text-[#6b7280] mt-0.5">群控 ${p.ccPerRun}/場 · 戰復 ${p.brTotal} 次</div>
          </div>
          <div class="rounded-lg bg-white border border-[#d9e2ce] p-3">
            <div class="text-[11px] text-[#52606d]">生存與自救習慣</div>
            <div class="text-base font-extrabold mt-0.5 font-mono ${p.deathsPerRun <= 0.7 ? "text-[#15803d]" : p.deathsPerRun >= 1.5 ? "text-[#b45309]" : "text-[#1f2937]"}">${p.deathsPerRun} <span class="text-xs font-normal text-[#52606d]">死/場</span></div>
            <div class="text-[11px] text-[#6b7280] mt-0.5">減傷 ${p.defPerRun}/場 · 紅水/糖 ${p.potTotal + p.stoneTotal} · 爆發水 ${p.dpsPotTotal}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          <div class="rounded-lg bg-[#f0fdf4] border border-[#bbf7d0] p-3.5">
            <div class="text-xs font-bold text-[#15803d] mb-1.5">🌟 本季亮點</div>
            <ul class="space-y-1 text-xs text-[#1f2937] list-disc pl-4">
              ${(p.strengths || []).map((s) => `<li>${esc(s)}</li>`).join("")}
            </ul>
          </div>
          <div class="rounded-lg bg-[#fffbeb] border border-[#fde68a] p-3.5">
            <div class="text-xs font-bold text-[#b45309] mb-1.5">💡 下次微調建議</div>
            <p class="text-xs text-[#374151] leading-relaxed">${esc(p.coachTip)}</p>
          </div>
        </div>

        ${runsHtml ? `
          <div class="mt-4">
            <div class="text-[11px] font-semibold text-[#52606d] mb-1.5">近期同行紀錄（最多顯示最新 8 場，點擊直達戰報）</div>
            <div class="space-y-1.5">${runsHtml}</div>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderMplusSeasonPanel(containerEl, seasonData, basePath, opts) {
    if (!containerEl) return;
    if (!seasonData || !seasonData.mplus || !seasonData.mplus.totalRuns) {
      containerEl.innerHTML = "";
      return;
    }

    const state = containerEl._mplusState || {
      collapsed: false,
      showAltEditor: false,
      selectedPlayer: null
    };
    containerEl._mplusState = state;

    const mpData = seasonData.mplus;
    const defaultGroups = opts?.globalAltGroups || seasonData.defaultAltGroups;
    const altGroups = loadAltGroups(defaultGroups);
    const catalog = buildRosterCatalog(seasonData, "mplus", opts?.globalRoster);
    const catalogMap = new Map(catalog.map((c) => [c.name, c]));
    const { totalUniqueMerged, top15 } = computeMplusTop15(mpData, altGroups, catalogMap);
    const altGroupCount = Object.keys(altGroups).length;

    const selectedObj = state.selectedPlayer
      ? top15.find((p) => p.name === state.selectedPlayer) || null
      : null;

    const rowsHtml = top15.map((p, idx) => {
      const isSelected = selectedObj && selectedObj.name === p.name;
      const altCount = Math.max(0, (p.mergedChars?.length || 1) - 1);
      const altNames = (p.mergedChars || []).filter((m) => !m.isMain).map((m) => m.name).join("、");
      const barPct = mpData.totalRuns > 0 ? Math.min(100, Math.round((p.runs / mpData.totalRuns) * 100)) : 0;
      const rankBadge = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `${idx + 1}`;
      return `
        <tr data-player="${esc(p.name)}" class="mplus-player-row cursor-pointer border-t border-[#e5ebd8] transition ${isSelected ? "bg-[#eef4e2]" : "hover:bg-[#f8faf5]"}">
          <td class="py-2.5 pl-3 pr-2 text-xs font-mono font-bold text-[#6b7280] w-9">${rankBadge}</td>
          <td class="py-2.5 px-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs sm:text-sm font-bold" style="color:${clsColor(p.wowClass)}">${esc(p.name)}</span>
              ${p.isSelf ? `<span class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#0f3a2a] text-[#a3e635]">⭐ 本尊</span>` : ""}
              ${altCount > 0 ? `<span class="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#ede9fe] text-[#6d28d9] border border-[#ddd6fe]" title="已合併分身：${esc(altNames)}">+${altCount} 分身</span>` : ""}
              <span class="text-[11px] text-[#6b7280] hidden sm:inline">${esc(p.primarySpec)}</span>
            </div>
          </td>
          <td class="py-2.5 px-2 w-32 sm:w-40">
            <div class="flex items-center gap-2">
              <div class="flex-1 h-2 rounded-full bg-[#e5ebd8] overflow-hidden">
                <div class="h-full rounded-full bg-[#0f3a2a]" style="width:${barPct}%"></div>
              </div>
              <span class="text-xs font-mono font-bold text-[#1f2937] shrink-0">${p.runs} 場</span>
            </div>
          </td>
          <td class="py-2.5 px-2 text-xs font-mono hidden md:table-cell">
            <span class="text-[#15803d] font-semibold">🟢${p.timed}</span>
            <span class="text-[#b45309] ml-1">🟡${p.overtime}</span>
            <span class="text-[#dc2626] ml-1">🔴${p.failed}</span>
          </td>
          <td class="py-2.5 px-2 text-xs font-mono font-bold text-[#111827] text-center hidden sm:table-cell">+${p.maxKeyLevel}</td>
          <td class="py-2.5 px-2 text-center">${renderWclPill(p.primaryBracketPct, p.primaryRole === "補師" ? "治" : "傷")}</td>
          <td class="py-2.5 pl-2 pr-3 text-right">
            <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${isSelected ? "bg-[#0f3a2a] text-[#a3e635]" : "bg-[#f3f4f6] text-[#374151]"}">${isSelected ? "檢視中" : "看評比 →"}</span>
          </td>
        </tr>
      `;
    }).join("");

    containerEl.innerHTML = `
      <section class="card rounded-2xl p-4 sm:p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#ede9fe] text-[#6d28d9] border border-[#ddd6fe]">🏆 ${esc(seasonData.meta?.label || "當前賽季")}</span>
              <h2 class="text-base sm:text-lg font-extrabold text-[#0f3a2a]">五人 M+ 最常同行前 15 名與個人評比</h2>
            </div>
            <p class="text-xs text-[#52606d] mt-1">
              本季累計 <span class="font-bold text-[#111827]">${mpData.totalRuns}</span> 場（🟢限時 ${mpData.timed} · 🟡超時 ${mpData.overtime} · 🔴未通 ${mpData.failed} · 限時率 ${mpData.timedRatePct}% · 最高 <span class="font-bold text-[#0f3a2a]">+${mpData.maxKeyLevel}</span>） · 同行 ${totalUniqueMerged} 人（含自己，點擊任一位查看評比）
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="toggle-alt-btn px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${state.showAltEditor ? "bg-[#0f3a2a] text-[#a3e635] border-[#0f3a2a]" : "bg-[#f8faf5] text-[#1f2937] border-[#cbd5c0] hover:bg-[#eef4e2]"}">
              ⚙️ 本尊／分身合併${altGroupCount > 0 ? `（${altGroupCount}組）` : ""}
            </button>
            <button type="button" class="toggle-collapse-btn px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#cbd5c0] text-[#52606d] hover:text-[#111827]">
              ${state.collapsed ? "展開面板 ▾" : "收合面板 ▴"}
            </button>
          </div>
        </div>

        ${state.showAltEditor ? renderAltEditorHtml(altGroups, catalog, catalogMap) : ""}
        ${selectedObj && !state.collapsed ? renderMplusPlayerDetail(selectedObj, basePath) : ""}

        ${state.collapsed ? "" : `
          <div class="mt-4 overflow-x-auto rounded-xl border border-[#d9e2ce] bg-white">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-[#f8faf5] text-[11px] font-bold text-[#52606d]">
                  <th class="py-2 pl-3 pr-2">#</th>
                  <th class="py-2 px-2">夥伴</th>
                  <th class="py-2 px-2">同行場次</th>
                  <th class="py-2 px-2 hidden md:table-cell">限時／超時／未通</th>
                  <th class="py-2 px-2 text-center hidden sm:table-cell">最高層數</th>
                  <th class="py-2 px-2 text-center">同層 WCL%</th>
                  <th class="py-2 pl-2 pr-3 text-right">評比</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `}
      </section>
    `;

    const rerender = () => {
      renderMplusSeasonPanel(containerEl, seasonData, basePath, opts);
      if (opts && typeof opts.onAltChange === "function") opts.onAltChange();
    };

    containerEl.querySelector(".toggle-alt-btn")?.addEventListener("click", () => {
      state.showAltEditor = !state.showAltEditor;
      if (state.showAltEditor) state.collapsed = false;
      renderMplusSeasonPanel(containerEl, seasonData, basePath, opts);
    });

    containerEl.querySelector(".toggle-collapse-btn")?.addEventListener("click", () => {
      state.collapsed = !state.collapsed;
      renderMplusSeasonPanel(containerEl, seasonData, basePath, opts);
    });

    containerEl.querySelector(".close-detail-btn")?.addEventListener("click", () => {
      state.selectedPlayer = null;
      renderMplusSeasonPanel(containerEl, seasonData, basePath, opts);
    });

    containerEl.querySelectorAll(".mplus-player-row").forEach((tr) => {
      tr.addEventListener("click", () => {
        const name = tr.dataset.player;
        state.selectedPlayer = state.selectedPlayer === name ? null : name;
        renderMplusSeasonPanel(containerEl, seasonData, basePath, opts);
        if (state.selectedPlayer) {
          containerEl.querySelector(".player-detail-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    });

    if (state.showAltEditor) {
      bindAltEditorEvents(containerEl, defaultGroups, rerender);
    }
  }

  // ==================== RENDER: HOME PORTAL COMBINED SWITCHER ====================
  function renderPortalSeasonPanel(containerEl, seasonData, currentTab, basePath, opts) {
    if (!containerEl) return;
    if (!seasonData) {
      containerEl.innerHTML = "";
      return;
    }

    if (currentTab === "raid") {
      renderRaidSeasonPanel(containerEl, seasonData, basePath, opts);
      return;
    }
    if (currentTab === "mplus") {
      renderMplusSeasonPanel(containerEl, seasonData, basePath, opts);
      return;
    }

    // In "all" tab: provide compact toggle between Raid Attendance & M+ Top 15
    const mode = containerEl._allSubMode || "raid";
    containerEl._allSubMode = mode;

    containerEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div class="inline-flex rounded-xl p-1 bg-white border border-[#d9e2ce] shadow-sm">
          <button type="button" data-sub="raid" class="portal-sub-btn px-3 py-1.5 rounded-lg text-xs font-bold transition ${mode === "raid" ? "bg-[#0f3a2a] text-[#a3e635]" : "text-[#52606d] hover:text-[#111827]"}">🏰 本季團隊出席率</button>
          <button type="button" data-sub="mplus" class="portal-sub-btn px-3 py-1.5 rounded-lg text-xs font-bold transition ${mode === "mplus" ? "bg-[#0f3a2a] text-[#a3e635]" : "text-[#52606d] hover:text-[#111827]"}">🗝️ 本季 M+ 前 15 夥伴</button>
        </div>
        <span class="text-[11px] text-[#52606d]">本尊／分身合併設定會跨賽季記憶，並同步套用於團隊與 M+</span>
      </div>
      <div class="portal-sub-host"></div>
    `;

    const host = containerEl.querySelector(".portal-sub-host");
    // Preserve inner states across switches
    host._raidState = containerEl._sharedRaidState || { collapsed: false, showAltEditor: false, selectedPlayer: null };
    host._mplusState = containerEl._sharedMplusState || { collapsed: false, showAltEditor: false, selectedPlayer: null };
    containerEl._sharedRaidState = host._raidState;
    containerEl._sharedMplusState = host._mplusState;

    if (mode === "raid") {
      renderRaidSeasonPanel(host, seasonData, basePath, opts);
    } else {
      renderMplusSeasonPanel(host, seasonData, basePath, opts);
    }

    containerEl.querySelectorAll(".portal-sub-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        containerEl._allSubMode = btn.dataset.sub;
        renderPortalSeasonPanel(containerEl, seasonData, "all", basePath, opts);
      });
    });
  }

  global.WowSeasonStats = {
    CLASS_COLORS,
    loadAltGroups,
    saveAltGroups,
    resetAltGroups,
    normalizeAltGroups,
    computeRaidPlayers,
    computeMplusTop15,
    renderRaidSeasonPanel,
    renderMplusSeasonPanel,
    renderPortalSeasonPanel
  };
})(window);
