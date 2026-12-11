// 현황 탭: 분석 카드 (팀 현황+누적 고도, 산행 궁합, 완등 예상일, 올해 vs 작년)
import { climbedRow, climberIds, state, userClimbCount, userColor } from "../state.js";
import { escapeAttr, escapeHtml, todayStr } from "../utils.js";
import { teamStats } from "./members.js";

export function renderRecos() {
  const counts = state.mountains.map(m => ({m, ids: climberIds(m.mountain_id)}));
  const now = new Date();

  // --- 누적 고도 (팀 현황 카드 아래쪽) ---
  const totalHeight = counts.reduce((acc, o) => acc + (Number(o.m.height || 0) * o.ids.length), 0);
  const everestCount = (totalHeight / 8848).toFixed(1);
  const elevationHtml = `<li class="thero">
      <span class="thero-l">⛰️ 팀 누적 고도 <b>${totalHeight.toLocaleString()}m</b></span>
      <span class="thero-pill">에베레스트 ×${everestCount}</span></li>`;
  const userHeights = state.users.map((u, i) => {
    const t = counts.reduce((acc, o) => o.ids.includes(u.user_id) ? acc + Number(o.m.height || 0) : acc, 0);
    return { name: u.user_name, total: t, color: userColor(i) };
  }).sort((a, b) => b.total - a.total);
  // 멤버별 기여도: 색 막대 하나(비율) + 아래 2열 범례
  const heightSum = userHeights.reduce((acc, x) => acc + x.total, 0);
  const userHeightsHtml = state.users.length === 0 ? "" : `
    <li class="tbar">${heightSum === 0 ? "" : userHeights.filter(x => x.total > 0).map(x =>
      `<span style="flex:${x.total};background:${x.color}" title="${escapeAttr(`${x.name} ${x.total.toLocaleString()}m (${Math.round(x.total / heightSum * 100)}%)`)}"></span>`).join("")}</li>`
    + userHeights.map(x => `
    <li class="tleg"><span class="tleg-n"><i style="background:${x.color}"></i>${escapeHtml(x.name)}</span><span class="tleg-v">${x.total.toLocaleString()}m</span></li>`).join("");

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
  // 멤버별 예상 완등일 모아서 맨 아래 "전원 완등" 줄에 씀 (완등 = 지금, 계산 불가 = null)
  const finishAt = [];
  const completionList = state.users.map(u => {
        const cnt = userClimbCount(u.user_id);
        const remaining = state.mountains.length - cnt;
        if (remaining === 0) { finishAt.push({ u, d: now }); return `<li><span><b>${escapeHtml(u.user_name)}</b></span><span class="who" style="color:#ec4899">🎉 완등!</span></li>`; }
        const dates = [];
        state.checks.forEach(c => {
          if (c.user_id === u.user_id && climbedRow(c) && c.climbed_at) {
            const d = new Date(c.climbed_at);
            if (!isNaN(d)) dates.push(d);
          }
        });
        if (dates.length < 2) { finishAt.push({ u, d: null }); return `<li><span><b>${escapeHtml(u.user_name)}</b> <span class="who">${cnt}좌 달성</span></span><span class="who">데이터 부족</span></li>`; }
        dates.sort((a, b) => a - b);
        const monthsElapsed = (now - dates[0]) / (1000 * 60 * 60 * 24 * 30.44);
        const rate = monthsElapsed > 0 ? cnt / monthsElapsed : 0;
        if (rate <= 0) { finishAt.push({ u, d: null }); return `<li><span><b>${escapeHtml(u.user_name)}</b> <span class="who">${cnt}좌 달성</span></span><span class="who">계산 불가</span></li>`; }
        const expected = new Date(now.getTime() + (remaining / rate) * 30.44 * 24 * 60 * 60 * 1000);
        finishAt.push({ u, d: expected });
        return `<li><span><b>${escapeHtml(u.user_name)}</b> <span class="who">${remaining}좌 남음 · 월 ${rate.toFixed(1)}좌 페이스</span></span>
          <span class="who">${expected.getFullYear()}년 ${expected.getMonth()+1}월 예상</span></li>`;
      });
  // 빨리 끝나는 순 (완등 → 예상일 이른 순 → 계산 불가는 맨 뒤)
  const finishTime = new Map(finishAt.map(x => [x.u, x.d ? x.d.getTime() : Number.MAX_SAFE_INTEGER]));
  const completionRows = state.users.length === 0
    ? '<li class="who">멤버가 없어요</li>'
    : state.users.map((u, i) => ({ u, html: completionList[i] }))
        .sort((a, b) => finishTime.get(a.u) - finishTime.get(b.u))
        .map(x => x.html).join("");
  // 맨 아래: 전원 완등 = 가장 늦게 끝나는 사람 기준
  const known = finishAt.filter(x => x.d);
  const last = known.length && known.length === finishAt.length
    ? known.reduce((a, b) => (b.d > a.d ? b : a)) : null;
  const completionHtml = completionRows + (state.users.length === 0 ? ""
    : last ? `<li class="streak"><span>🏁 전원 완등 예상</span><span><b>${last.d.getFullYear()}년 ${last.d.getMonth() + 1}월</b> <span class="who">(${escapeHtml(last.u.user_name)} 기준)</span></span></li>`
    : `<li class="streak"><span>🏁 전원 완등 예상</span><span class="who">기록이 더 쌓이면 계산돼요</span></li>`);

  const dot = u => `<span class="tdot" style="background:${userColor(state.users.indexOf(u))}"></span>`;

  // --- 카드 4: 올해 vs 작년 (같은 기간: 1/1 ~ 오늘 날짜) ---
  const today = todayStr();                       // "YYYY-MM-DD"
  const Y = +today.slice(0, 4), mmdd = today.slice(5);
  const climbs = uid => [...state.checks.values()].filter(c => c.user_id === uid && climbedRow(c) && c.climbed_at);
  const yoy = state.users.map(u => {
    const list = climbs(u.user_id);
    const cur = list.filter(c => c.climbed_at >= `${Y}-01-01` && c.climbed_at <= today).length;
    const prev = list.filter(c => c.climbed_at >= `${Y - 1}-01-01` && c.climbed_at <= `${Y - 1}-${mmdd}`).length;
    // 연속 산행 개월: 이번 달(진행 중이라 비어 있으면 지난달)부터 거꾸로
    const months = new Set(list.map(c => c.climbed_at.slice(0, 7)));
    const d = new Date(Y, +today.slice(5, 7) - 1, 1);
    const key = () => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!months.has(key())) d.setMonth(d.getMonth() - 1);
    let streak = 0;
    while (months.has(key())) { streak++; d.setMonth(d.getMonth() - 1); }
    return { u, cur, prev, diff: cur - prev, streak };
  }).sort((a, b) => b.cur - a.cur || b.diff - a.diff);
  const delta = x => x.diff > 0 ? `<span class="up">▲${x.diff}</span>`
    : x.diff < 0 ? `<span class="down">▼${-x.diff}</span>` : `<span class="same">–</span>`;
  const bestStreak = Math.max(0, ...yoy.map(x => x.streak));
  const streakers = yoy.filter(x => x.streak === bestStreak && bestStreak >= 2).map(x => x.u.user_name);
  const yoyHtml = (state.users.length === 0 ? '<li class="who">멤버가 없어요</li>'
    : yoy.map(x => `<li><span>${dot(x.u)}<b>${escapeHtml(x.u.user_name)}</b> <span class="who">${x.cur}좌</span></span>
        <span class="who">작년 이맘때 ${x.prev}좌 ${delta(x)}</span></li>`).join(""))
    + (streakers.length ? `<li class="streak"><span>🔥 연속 산행</span><span><b>${escapeHtml(streakers.join(", "))}</b> ${bestStreak}개월째</span></li>` : "");

  // --- 카드 0: 팀 현황 (숫자 4개) ---
  const ts = teamStats();
  // 한 줄에 4칸: 짧은 이름, 원래 뜻은 툴팁으로
  const tile = (id, label, full, v, unit) =>
    `<li class="tstat" title="${full}"><span class="label">${label}</span><b id="${id}">${v}<small>${unit}</small></b></li>`;
  const teamHtml = tile("s-all", "♥ 다같이", "다 같이 간 산", ts.all, "개") + tile("s-none", "아무도", "아무도 안 간 산", ts.none, "개")
    + tile("s-one", "한 명만", "한 명만 간 산", ts.one, "개") + tile("s-avg", "평균", "팀 평균 달성률", ts.avg, "%");

  // --- 카드 렌더 ---
  const cards = [
    { title: "📊 팀 현황",               body: teamHtml + elevationHtml + userHeightsHtml, cls: "tstats" },
    { title: "🤝 산행 궁합 (Best Duo)", body: chemistryHtml },
    { title: "📅 완등 예상일 계산기",   body: completionHtml },
    { title: `📈 올해 vs 작년 <small class="who">1/1~${+mmdd.slice(0, 2)}/${+mmdd.slice(3)}</small>`, body: yoyHtml },
  ];
  // 데스크톱: 3개 한 줄. 모바일(≤900px): 한 칸에 하나, 스와이프 / ‹ › / 자동 넘김
  document.getElementById("recos").innerHTML = `
    <div class="recos-wrap">
      <div class="recos-grid" id="recos-track">
        ${cards.map((c, i) => `<div class="reco" role="group" aria-roledescription="카드" aria-label="${i + 1} / ${cards.length}"><h3>${c.title}</h3><ul${c.cls ? ` class="${c.cls}"` : ""}>${c.body}</ul></div>`).join("")}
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
