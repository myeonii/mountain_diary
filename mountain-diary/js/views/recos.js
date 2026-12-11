// 현황 탭: 분석 카드 (누적 고도, 산행 궁합, 완등 예상일)
import { climbedRow, climberIds, state, userClimbCount } from "../state.js";
import { escapeHtml } from "../utils.js";

export function renderRecos() {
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

  // --- 카드 렌더 ---
  const cards = [
    { title: "🏔️ 누적 고도 리포트",    body: elevationHtml + '<li style="list-style:none;margin:4px 0 2px"><small class="who">🏃 멤버별 기여도</small></li>' + userHeightsHtml },
    { title: "🤝 산행 궁합 (Best Duo)", body: chemistryHtml },
    { title: "📅 완등 예상일 계산기",   body: completionHtml },
  ];
  // 데스크톱: 3개 한 줄. 모바일(≤900px): 한 칸에 하나, 스와이프 / ‹ › / 자동 넘김
  document.getElementById("recos").innerHTML = `
    <div class="recos-wrap">
      <div class="recos-grid" id="recos-track">
        ${cards.map((c, i) => `<div class="reco" role="group" aria-roledescription="카드" aria-label="${i + 1} / ${cards.length}"><h3>${c.title}</h3><ul>${c.body}</ul></div>`).join("")}
      </div>
      <button class="reco-arrow prev" aria-label="이전 카드">‹</button>
      <button class="reco-arrow next" aria-label="다음 카드">›</button>
    </div>
    <div class="reco-dots">${cards.map((_, i) => `<button class="rdot" data-i="${i}" aria-label="${i + 1}번 카드"></button>`).join("")}</div>`;
  setupCarousel(cards.length);
}

// ============================================================================
// 모바일 캐러셀 — 스크롤 스냅 위에 버튼/점/자동 넘김만 얹음 (스와이프는 브라우저 기본)
// ============================================================================
const AUTO_MS = 5000;        // 자동 넘김 간격
const PAUSE_MS = 10000;      // 사용자가 만지면 이만큼 자동 넘김 쉼
const mobileMq = window.matchMedia("(max-width: 900px)");
const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
let autoTimer = null;
let pausedUntil = 0;

function setupCarousel(count) {
  const track = document.getElementById("recos-track");
  const root = document.getElementById("recos");
  const dots = [...root.querySelectorAll(".rdot")];
  const current = () => Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
  const go = i => {
    const n = (i + count) % count;               // 끝에서 다음 → 처음으로
    track.scrollTo({ left: n * track.clientWidth, behavior: reducedMq.matches ? "auto" : "smooth" });
  };
  const paint = () => {
    const i = current();
    dots.forEach((d, k) => d.classList.toggle("active", k === i));
    if (state) state.recoIdx = i;
  };
  const pause = () => { pausedUntil = Date.now() + PAUSE_MS; };

  // 다시 그려져도 보던 카드 유지
  if (state.recoIdx) track.scrollLeft = state.recoIdx * track.clientWidth;
  paint();

  let t;
  track.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(paint, 60); }, { passive: true });
  track.addEventListener("touchstart", pause, { passive: true });
  track.addEventListener("pointerdown", pause);
  root.querySelector(".reco-arrow.prev").onclick = () => { pause(); go(current() - 1); };
  root.querySelector(".reco-arrow.next").onclick = () => { pause(); go(current() + 1); };
  dots.forEach(d => d.onclick = () => { pause(); go(+d.dataset.i); });

  clearInterval(autoTimer);
  autoTimer = setInterval(() => {
    const visible = mobileMq.matches && !reducedMq.matches && !document.hidden
      && state.tab === "home" && Date.now() >= pausedUntil;
    if (visible) go(current() + 1);
  }, AUTO_MS);
}
