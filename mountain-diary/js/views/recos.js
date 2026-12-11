// 현황 탭: 분석 카드 캐러셀
import { climbedRow, climberIds, state, userClimbCount } from "../state.js";
import { escapeHtml } from "../utils.js";

export function renderRecos() {
  const total = state.users.length;
  const counts = state.mountains.map(m => ({m, ids: climberIds(m.mountain_id)}));
  const now = new Date();

  // --- 카드 1: 누적 고도 리포트 ---
  const totalHeight = counts.reduce((acc, o) => acc + (Number(o.m.height || 0) * o.ids.length), 0);
  const everestCount = (totalHeight / 8848).toFixed(1);
  const elevationHtml = `<li><span><b>우리 팀 누적 고도</b> <span class="who">${totalHeight.toLocaleString()}m</span></span>
      <span class="who">에베레스트 정복 x${everestCount}</span></li>`;
  const userHeights = state.users.map(u => {
    const t = counts.reduce((acc, o) => o.ids.includes(u.user_id) ? acc + Number(o.m.height || 0) : acc, 0);
    return { name: u.user_name, total: t };
  }).sort((a, b) => b.total - a.total);
  const userHeightsHtml = userHeights.map(uh => `
    <li><span><b>${escapeHtml(uh.name)}</b> <span class="who">${uh.total.toLocaleString()}m</span></span>
      <span class="who">${(uh.total / 8848).toFixed(1)} 에베레스트</span></li>`).join("");

  // --- 카드 2: 산행 궁합 (Best Duo) ---
  const pairsMap = {};
  counts.forEach(o => {
    const p = o.ids;
    if (p.length < 2) return;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const u1 = state.users.find(u => u.user_id === p[i])?.user_name || p[i];
        const u2 = state.users.find(u => u.user_id === p[j])?.user_name || p[j];
        const pair = [u1, u2].sort().join(' & ');
        pairsMap[pair] = (pairsMap[pair] || 0) + 1;
      }
    }
  });
  const sortedPairs = Object.entries(pairsMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const DUOTAGS = ["💎 전설의 듀오","🔥 불멸의 파티원","🛡️ 든든한 등반 동료","⚔️ 숙련된 모험가","🌱 파티 모집 중"];
  const chemistryHtml = sortedPairs.length === 0
    ? '<li class="who">아직 파티가 결성되지 않았습니다.</li>'
    : sortedPairs.map(([pair, count], i) => `
        <li><span><b style="color:#6366f1;margin-right:8px">RANK ${i+1}</b><b>${escapeHtml(pair)}</b></span>
          <span class="who">${DUOTAGS[i]} <small style="opacity:.8">(${count}회)</small></span></li>`).join("");

  // --- 카드 3: 완등 예상일 계산기 ---
  const completionHtml = state.users.length === 0
    ? '<li class="who">멤버가 없어요</li>'
    : state.users.map(u => {
        const cnt = userClimbCount(u.user_id);
        const remaining = state.mountains.length - cnt;
        if (remaining === 0) return `<li><span><b>${escapeHtml(u.user_name)}</b></span><span class="who" style="color:#ec4899">🎉 완등!</span></li>`;
        const dates = [];
        state.checks.forEach(c => {
          if (c.user_id === u.user_id && climbedRow(c) && c.climbed_at) {
            const d = new Date(c.climbed_at);
            if (!isNaN(d)) dates.push(d);
          }
        });
        if (dates.length < 2) return `<li><span><b>${escapeHtml(u.user_name)}</b> <span class="who">${cnt}좌 달성</span></span><span class="who">데이터 부족</span></li>`;
        dates.sort((a, b) => a - b);
        const monthsElapsed = (now - dates[0]) / (1000 * 60 * 60 * 24 * 30.44);
        const rate = monthsElapsed > 0 ? cnt / monthsElapsed : 0;
        if (rate <= 0) return `<li><span><b>${escapeHtml(u.user_name)}</b> <span class="who">${cnt}좌 달성</span></span><span class="who">계산 불가</span></li>`;
        const expected = new Date(now.getTime() + (remaining / rate) * 30.44 * 24 * 60 * 60 * 1000);
        return `<li><span><b>${escapeHtml(u.user_name)}</b> <span class="who">${remaining}좌 남음 · 월 ${rate.toFixed(1)}좌 페이스</span></span>
          <span class="who">${expected.getFullYear()}년 ${expected.getMonth()+1}월 예상</span></li>`;
      }).join("");

  // --- 카드 4: 최장 산행 공백 ---
  const gapItems = state.users.map(u => {
    const dates = [];
    state.checks.forEach(c => {
      if (c.user_id === u.user_id && climbedRow(c) && c.climbed_at) {
        const d = new Date(c.climbed_at);
        if (!isNaN(d)) dates.push(d);
      }
    });
    if (dates.length === 0) return { name: u.user_name, days: null, last: null };
    const last = dates.reduce((a, b) => a > b ? a : b);
    return { name: u.user_name, days: Math.floor((now - last) / 86400000), last };
  }).sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  const gapHtml = gapItems.length === 0
    ? '<li class="who">멤버가 없어요</li>'
    : gapItems.map(g => {
        if (g.days === null) return `<li><span><b>${escapeHtml(g.name)}</b></span><span class="who">기록 없음</span></li>`;
        const tag = g.days >= 60 ? "😴 오랫동안 쉬는 중" : g.days >= 30 ? "🥱 슬슬 가야할 때" : g.days >= 14 ? "🙂 잠시 충전 중" : "🔥 활발하게 활동 중";
        const mo = g.last.getMonth() + 1, da = g.last.getDate();
        return `<li><span><b>${escapeHtml(g.name)}</b> <span class="who">마지막 ${mo}/${da}</span></span>
          <span class="who">${g.days}일 공백 · ${tag}</span></li>`;
      }).join("");

  // --- 캐러셀 렌더 (2개씩 2세트) ---
  const pages = [
    [
      { title: "🏔️ 누적 고도 리포트",    body: elevationHtml + '<li style="list-style:none;margin:4px 0 2px"><small class="who">🏃 멤버별 기여도</small></li>' + userHeightsHtml },
      { title: "🤝 산행 궁합 (Best Duo)", body: chemistryHtml },
    ],
    [
      { title: "📅 완등 예상일 계산기",   body: completionHtml },
      { title: "😴 최장 산행 공백",       body: gapHtml },
    ],
  ];

  if (state.recoIdx === undefined) state.recoIdx = 0;
  state.recoIdx = Math.min(Math.max(state.recoIdx, 0), pages.length - 1);
  const idx = state.recoIdx;

  const dots = pages.map((_, i) => `<span class="rdot${i === idx ? ' active' : ''}"></span>`).join("");
  const animClass = state.recoDir ? ` anim-${state.recoDir}` : "";
  state.recoDir = null;
  const gridHtml = pages[idx].map(c => `<div class="reco"><h3>${c.title}</h3><ul>${c.body}</ul></div>`).join("");

  document.getElementById("recos").innerHTML = `
    <div class="reco-nav-row">
      <button class="reco-nav-btn" id="reco-prev" ${idx === 0 ? 'disabled' : ''}>‹</button>
      <span class="reco-nav-label">${idx + 1} / ${pages.length}</span>
      <button class="reco-nav-btn" id="reco-next" ${idx === pages.length - 1 ? 'disabled' : ''}>›</button>
    </div>
    <div class="recos-grid${animClass}">${gridHtml}</div>
    <div class="reco-dots">${dots}</div>
  `;

  document.getElementById("reco-prev").onclick = () => { state.recoDir = "prev"; state.recoIdx = idx - 1; renderRecos(); };
  document.getElementById("reco-next").onclick = () => { state.recoDir = "next"; state.recoIdx = idx + 1; renderRecos(); };
}
