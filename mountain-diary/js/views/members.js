// 현황 탭: 멤버 카드, 상단 통계
import { climbedRow, climberIds, isClimbed, regionGroup, state, userClimbCount, userColor, userWishCount } from "../state.js";
import { escapeHtml } from "../utils.js";

export function computeTitles() {
  if (state.users.length === 0) return new Map();

  const stats = state.users.map(u => {
    const uid = u.user_id;
    const cnt = userClimbCount(uid);

    let maxHeight = 0;
    state.mountains.forEach(m => {
      if (isClimbed(m.mountain_id, uid) && m.height > maxHeight) maxHeight = m.height;
    });

    let solo = 0;
    state.mountains.forEach(m => {
      const ids = climberIds(m.mountain_id);
      if (ids.length === 1 && ids[0] === uid) solo++;
    });

    const regions = new Set();
    state.mountains.forEach(m => {
      if (isClimbed(m.mountain_id, uid)) regions.add(regionGroup(m.region));
    });

    const dates = [];
    state.checks.forEach(c => {
      if (c.user_id === uid && climbedRow(c) && c.climbed_at) {
        const d = new Date(c.climbed_at);
        if (!isNaN(d)) dates.push(d);
      }
    });
    dates.sort((a, b) => a - b);
    let avgGap = Infinity;
    if (dates.length >= 2) {
      let sum = 0;
      for (let i = 1; i < dates.length; i++) sum += (dates[i] - dates[i-1]) / 86400000;
      avgGap = sum / (dates.length - 1);
    }

    return { uid, cnt, maxHeight, solo, wishes: userWishCount(uid), regions: regions.size, avgGap };
  });

  const titles = new Map();
  const assigned = new Set();

  function award(stat, icon, label) {
    if (stat && !titles.has(stat.uid)) {
      titles.set(stat.uid, { icon, label });
      assigned.add(stat.uid);
    }
  }

  const best = (key, higher = true) => stats.reduce((a, b) =>
    higher ? (b[key] > a[key] ? b : a) : (b[key] < a[key] ? b : a), stats[0]);

  award(stats.find(s => s.cnt > 0 && s.cnt === best("cnt").cnt), "🧙", "산신령");
  award(stats.find(s => s.maxHeight > 0 && s.maxHeight === best("maxHeight").maxHeight), "🏔️", "고봉 헌터");
  award(stats.find(s => s.solo > 0 && s.solo === best("solo").solo), "🚶", "고독한 산꾼");
  award(stats.find(s => s.regions > 0 && s.regions === best("regions").regions), "🗺️", "전국 탐험가");
  award(stats.find(s => s.wishes > 0 && s.wishes === best("wishes").wishes), "🎯", "꿈꾸는 등산가");
  const freqStat = stats.filter(s => s.avgGap !== Infinity);
  if (freqStat.length) award(freqStat.reduce((a, b) => b.avgGap < a.avgGap ? b : a), "💨", "바람의 등산가");

  stats.forEach(s => {
    if (!titles.has(s.uid))
      titles.set(s.uid, s.cnt === 0 ? { icon: "🌱", label: "등산 새싹" } : { icon: "🥾", label: "등산 마니아" });
  });

  return titles;
}

export function renderMembers() {
  const host = document.getElementById("members");
  host.innerHTML = "";
  if (state.users.length === 0) {
    host.innerHTML = `<div class="mcard"><div class="sub">멤버가 없어요. ⚙️ '멤버/관리'에서 추가하세요.</div></div>`;
    return;
  }

  // 원래 인덱스(색깔 매핑용) 보존
  const origIdx = new Map(state.users.map((u, i) => [u.user_id, i]));

  // 완등수 내림차순 정렬 (동률은 user_id 오름차순)
  const ranked = state.users.slice()
    .map(u => ({ u, cnt: userClimbCount(u.user_id) }))
    .sort((a, b) => b.cnt - a.cnt || a.u.user_id - b.u.user_id);

  const total = state.mountains.length || 100;
  const MEDAL = ["🥇","🥈","🥉"];
  const RANKCLS = ["gold","silver","bronze"];

  const titles = computeTitles();

  ranked.forEach((row, rank) => {
    const u = row.u;
    const cnt = row.cnt;
    const pct = total ? Math.round(cnt / total * 100) : 0;
    const i = origIdx.get(u.user_id);
    const c = userColor(i);
    const medal = (rank < 3 && cnt > 0) ? MEDAL[rank] : "";
    const cls = "mcard" + (rank < 3 && cnt > 0 ? " " + RANKCLS[rank] : "");
    const t = titles.get(u.user_id);
    const card = document.createElement("div");
    card.className = cls;
    card.innerHTML = `
      ${medal ? `<span class="medal" title="${rank+1}위">${medal}</span>` : ""}
      <div class="name"><span class="dot" style="background:${c}"></span>${escapeHtml(u.user_name)}</div>
      ${/* t ? `<div class="title-badge">${t.icon} ${t.label}</div>` : */ ""}
      <div class="count">${cnt}<small> / ${total}</small></div>
      <div class="sub">${pct}% 완등 · ${rank+1}위</div>
      <div class="bar"><span style="width:${pct}%; background:${c}"></span></div>
    `;
    host.appendChild(card);
  });
}

export function renderStats() {
  const counts = state.mountains.map(m => climberIds(m.mountain_id).length);
  const total = state.users.length;
  const all = total === 0 ? 0 : counts.filter(n => n === total).length;
  const none = counts.filter(n => n === 0).length;
  const one = counts.filter(n => n === 1).length;
  const sum = counts.reduce((a,b)=>a+b,0);
  const avg = (state.mountains.length === 0 || total === 0) ? 0
    : Math.round(sum / (total * state.mountains.length) * 100);
  document.getElementById("s-all").textContent = all + " 개";
  document.getElementById("s-none").textContent = none + " 개";
  document.getElementById("s-one").textContent = one + " 개";
  document.getElementById("s-avg").textContent = avg + " %";
}
