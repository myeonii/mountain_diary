// ============================================================================
// 설정 — 본인 Supabase 정보
// ============================================================================
const SUPABASE_URL = "https://toelsfsukrjhndypyvgv.supabase.co";
const SUPABASE_KEY = "sb_publishable_U6KBnGyta7UEvCAOqNZqQg_Yqypr5Ds";
const REST = SUPABASE_URL.replace(/\/$/, "") + "/rest/v1";

const HEADERS = {
  "apikey": SUPABASE_KEY,
  "Authorization": "Bearer " + SUPABASE_KEY,
  "Content-Type": "application/json",
};

const COLORS = ["#0ea5e9","#ec4899","#8b5cf6","#f59e0b","#10b981","#ef4444","#6366f1","#14b8a6","#a855f7","#f97316"];

// ============================================================================
// API 헬퍼
// ============================================================================
async function api(path, opts = {}) {
  const url = REST + path;
  const res = await fetch(url, {
    headers: { ...HEADERS, ...(opts.headers || {}) },
    method: opts.method || "GET",
    body: opts.body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} — ${text}`);
  }
  if (res.status === 204) return null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  return res.text();
}

const Q = {
  mountains: () => api("/mountain?select=*&order=mountain_id.asc"),
  users:     () => api("/user?select=*&order=user_id.asc"),
  checks:    () => api("/mountain_check?select=*"),

  addCheck: (mountain_id, user_id, climbed_at) => api("/mountain_check", {
    method: "POST",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify({
      mountain_id, user_id, status: 1,
      climbed_at: climbed_at || new Date().toISOString().slice(0,10),
    }),
  }),
  removeCheck: (mountain_id, user_id) => api(
    `/mountain_check?mountain_id=eq.${mountain_id}&user_id=eq.${user_id}&status=eq.1`,
    { method: "DELETE", headers: { "Prefer": "return=minimal" } }
  ),
  // 위시리스트 (status=0). climbed_at 을 "갈 예정 날짜"로 함께 사용.
  addWish: (mountain_id, user_id, planned_at) => api("/mountain_check", {
    method: "POST",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify({
      mountain_id, user_id, status: 0,
      climbed_at: planned_at || null,
    }),
  }),
  // 위시 날짜만 변경
  updateWishDate: (id, planned_at) => api(
    `/mountain_check?id=eq.${id}`,
    { method: "PATCH", headers: { "Prefer": "return=representation" }, body: JSON.stringify({ climbed_at: planned_at || null }) }
  ),
  removeWish: (mountain_id, user_id) => api(
    `/mountain_check?mountain_id=eq.${mountain_id}&user_id=eq.${user_id}&status=eq.0`,
    { method: "DELETE", headers: { "Prefer": "return=minimal" } }
  ),
  // 위시 → 인증 전환 (id 로 직접 PATCH)
  completeWish: (id, climbed_at) => api(
    `/mountain_check?id=eq.${id}`,
    { method: "PATCH", headers: { "Prefer": "return=representation" },
      body: JSON.stringify({ status: 1, climbed_at: climbed_at || new Date().toISOString().slice(0,10) }) }
  ),
  // 인증 날짜 수정
  updateClimbedAt: (id, climbed_at) => api(
    `/mountain_check?id=eq.${id}`,
    { method: "PATCH", headers: { "Prefer": "return=representation" }, body: JSON.stringify({ climbed_at }) }
  ),
};

// ============================================================================
// 상태
// ============================================================================
let state = {
  mountains: [],            // [{mountain_id, region, mountain_name, spot, height, address, note}]
  users: [],                // [{user_id, user_name}]
  checks: new Map(),        // key = `${mountain_id}:${user_id}`
  edit: false,
  filters: { region:"", status:"", member:"", memberState:"not", search:"" },
};


// ============================================================================
// 데이터 로드
// ============================================================================
async function loadAll() {
  setBanner("info", "Supabase에서 데이터 가져오는 중…");
  try {
    const [mountains, users, checks] = await Promise.all([Q.mountains(), Q.users(), Q.checks()]);
    state.mountains = mountains;
    state.users = users;
    state.checks = new Map();
    checks.forEach(c => state.checks.set(c.mountain_id + ":" + c.user_id, c));

    // 비어있는 케이스 처리
    if (mountains.length === 0) {
      setBanner("info",
        "⚠️ mountain 테이블이 비어있어요. 시트 데이터로 100산을 한 번에 넣어드릴까요? '멤버/관리' 버튼 → '100산 시드 채우기'.");
    } else if (users.length === 0) {
      setBanner("info",
        "👋 user 테이블이 비어있어요. '멤버/관리' 버튼에서 멤버를 추가하세요.");
    } else {
      hideBanner();
    }
    renderAll();
  } catch (e) {
    setBanner("err", "데이터를 불러오지 못했어요.\n\n" + e.message + "\n\n[체크리스트]\n• Supabase RLS가 켜져 있고 정책이 없으면 publishable 키로 접근이 막혀요.\n• 개발 중엔 RLS 끄거나, 세 테이블에 anon select/insert/delete 정책을 추가하세요.\n• URL과 publishable 키가 정확한지 확인.");
  }
}

function setBanner(kind, msg) {
  const b = document.getElementById("banner");
  b.className = "banner " + kind;
  b.style.display = "flex";
  b.innerHTML = msg.includes("\n")
    ? msg.split("\n").map((l, i) => i === 0 ? `<b>${l}</b>` : `<div>${l}</div>`).join("")
    : `<b>${msg}</b>`;
}
function hideBanner() { document.getElementById("banner").style.display = "none"; }

// ============================================================================
// 렌더링
// ============================================================================
function userColor(idx) { return COLORS[idx % COLORS.length]; }

// status 헬퍼: status===1 → 인증, status===0 → 위시. status 없거나 null인 레거시 row는 climbed_at 있으면 인증으로 간주.
function climbedRow(c) {
  if (!c) return false;
  if (c.status === 1 || c.status === true) return true;
  if (c.status === 0 || c.status === false) return false;
  return !!c.climbed_at;
}
function wishRow(c) {
  return !!c && (c.status === 0 || c.status === false);
}

function isClimbed(mid, uid) { return climbedRow(state.checks.get(mid + ":" + uid)); }
function isWish(mid, uid)    { return wishRow(state.checks.get(mid + ":" + uid)); }

function userClimbCount(uid) {
  let n = 0;
  state.checks.forEach((c, k) => { if (k.endsWith(":" + uid) && climbedRow(c)) n++; });
  return n;
}
function userWishCount(uid) {
  let n = 0;
  state.checks.forEach((c, k) => { if (k.endsWith(":" + uid) && wishRow(c)) n++; });
  return n;
}
function climberIds(mid) {
  const ids = [];
  state.users.forEach(u => { if (isClimbed(mid, u.user_id)) ids.push(u.user_id); });
  return ids;
}
function wisherIds(mid) {
  const ids = [];
  state.users.forEach(u => { if (isWish(mid, u.user_id)) ids.push(u.user_id); });
  return ids;
}
function regionGroup(reg) { return (reg || "").split(/[\/ ]/)[0]; }

function computeTitles() {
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

function renderMembers() {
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

function renderStats() {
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

// 계절별 (월별) 추천 — 큐레이션
const SEASONAL = {
  1:  { emoji: "🌨️", title: "1월 — 새해 일출 & 상고대", picks: [
    { name: "태백산",        reason: "천제단 새해 일출 + 주목 상고대" },
    { name: "덕유산",        reason: "향적봉 상고대 명소" },
    { name: "한라산",        reason: "백록담 설경" },
    { name: "함백산",        reason: "은하수·새해 일출" },
  ]},
  2:  { emoji: "❄️", title: "2월 — 한겨울 설경", picks: [
    { name: "태백산",        reason: "주목 상고대 절정기" },
    { name: "덕유산",        reason: "상고대 + 설경" },
    { name: "한라산",        reason: "윗세오름 설경" },
    { name: "가야산(경상)",  reason: "겨울 산행의 운치" },
  ]},
  3:  { emoji: "🌷", title: "3월 — 매화·이른 봄", picks: [
    { name: "마이산",        reason: "탑사 일대 벚꽃 시작" },
    { name: "내변산",        reason: "변산반도 해안 봄꽃" },
    { name: "천관산",        reason: "동백·진달래" },
    { name: "무등산",        reason: "서석대에 깨어나는 봄" },
  ]},
  4:  { emoji: "🌸", title: "4월 — 벚꽃·진달래", picks: [
    { name: "비슬산",        reason: "참꽃(진달래) 군락 (4월 중하)" },
    { name: "천관산",        reason: "진달래 능선" },
    { name: "마이산",        reason: "벚꽃 명소" },
    { name: "대둔산",        reason: "케이블카·진달래" },
  ]},
  5:  { emoji: "🌺", title: "5월 — 철쭉·신록", picks: [
    { name: "황매산",        reason: "철쭉제 (5월 초중)" },
    { name: "지리산(바래봉)", reason: "바래봉 철쭉 군락 (5월 중하)" },
    { name: "소백산",        reason: "비로봉 철쭉 (5월 말~6월 초)" },
    { name: "가야산(경상)",  reason: "철쭉과 신록" },
  ]},
  6:  { emoji: "🌿", title: "6월 — 야생화·신록", picks: [
    { name: "태백산",        reason: "야생화·시원한 능선" },
    { name: "함백산",        reason: "야생화 만개한 천상의 화원" },
    { name: "계방산",        reason: "신록 절정" },
    { name: "화악산",        reason: "수도권 신록 산행" },
  ]},
  7:  { emoji: "🌧️", title: "7월 — 운해·계곡", picks: [
    { name: "설악산",        reason: "토왕성폭포·운해" },
    { name: "지리산(천왕봉)", reason: "천왕일출·운해" },
    { name: "무등산",        reason: "서석대 시원함" },
    { name: "함백산",        reason: "고지대 청량감" },
  ]},
  8:  { emoji: "🏞️", title: "8월 — 한여름 계곡 피서", picks: [
    { name: "대야산",        reason: "용추계곡" },
    { name: "응봉산",        reason: "덕풍계곡" },
    { name: "계방산",        reason: "운두령 계곡" },
    { name: "가리왕산",      reason: "한적한 청정 계곡" },
  ]},
  9:  { emoji: "🍃", title: "9월 — 가을의 시작", picks: [
    { name: "한라산",        reason: "단풍 가장 먼저" },
    { name: "함백산",        reason: "가을 야생화" },
    { name: "백덕산",        reason: "고요한 능선" },
    { name: "오대산(비로봉)", reason: "이른 단풍" },
  ]},
  10: { emoji: "🍁", title: "10월 — 단풍 절정 (북부)", picks: [
    { name: "설악산",        reason: "10월 중순 단풍 절정" },
    { name: "오대산(비로봉)", reason: "단풍 명소" },
    { name: "치악산",        reason: "가을 능선" },
    { name: "주왕산",        reason: "주산지 반영" },
  ]},
  11: { emoji: "🍂", title: "11월 — 늦단풍 (남부)", picks: [
    { name: "내장산",        reason: "11월 초중 단풍 절정" },
    { name: "무등산",        reason: "서석대 단풍" },
    { name: "두륜산",        reason: "남도 단풍·동백" },
    { name: "가야산(경상)",  reason: "만추 능선" },
  ]},
  12: { emoji: "⛄", title: "12월 — 초겨울 설경", picks: [
    { name: "태백산",        reason: "첫 상고대" },
    { name: "덕유산",        reason: "향적봉 상고대" },
    { name: "한라산",        reason: "백록담 첫눈" },
    { name: "무등산",        reason: "서석대 설경" },
  ]},
};

function renderRecos() {
  const total = state.users.length;
  const counts = state.mountains.map(m => ({m, ids: climberIds(m.mountain_id)}));
  const now = new Date();

  // --- 카드 1: 한 명만 빠진 산 ---
  const catchup = total >= 2
    ? counts.filter(o => o.ids.length === total - 1).sort(() => Math.random() - 0.5).slice(0, 6)
    : [];

  function who(ids) {
    return state.users.filter(u => !ids.includes(u.user_id)).map(u => u.user_name).join(", ");
  }

  const catchupHtml = catchup.length === 0
    ? '<li class="who">해당 없음</li>'
    : catchup.map(o => `
        <li><span><b>${escapeHtml(o.m.mountain_name)}</b> <span class="who">${escapeHtml(o.m.region)}</span></span>
          <span class="who">${escapeHtml(who(o.ids))} 만 안 감</span></li>`).join("");

  // --- 카드 2: 누적 고도 리포트 ---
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

  // --- 카드 3: 산행 궁합 (Best Duo) ---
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

  // --- 카드 4: 정복 못 한 최고봉 TOP 5 ---
  const unclimbed = state.mountains
    .filter(m => climberIds(m.mountain_id).length === 0)
    .sort((a, b) => b.height - a.height)
    .slice(0, 5);
  const topUnclimbedHtml = unclimbed.length === 0
    ? '<li class="who">팀이 간 적 없는 산이 없어요! 🎉</li>'
    : unclimbed.map((m, i) => `
        <li><span><b>${i+1}. ${escapeHtml(m.mountain_name)}</b> <span class="who">${escapeHtml(m.region)}</span></span>
          <span class="who">${Number(m.height).toLocaleString()}m</span></li>`).join("");

  // --- 카드 5: 완등 예상일 계산기 ---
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

  // --- 카드 6: 최장 산행 공백 ---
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

  // --- 캐러셀 렌더 (3개씩 2세트) ---
  const pages = [
    [
      { title: "🎯 한 명만 빠진 산",     body: catchupHtml },
      { title: "🏔️ 누적 고도 리포트",    body: elevationHtml + '<li style="list-style:none;margin:4px 0 2px"><small class="who">🏃 멤버별 기여도</small></li>' + userHeightsHtml },
      { title: "🤝 산행 궁합 (Best Duo)", body: chemistryHtml },
    ],
    [
      { title: "🏔️ 아직 못 간 최고봉 TOP 5", body: topUnclimbedHtml },
      { title: "📅 완등 예상일 계산기",        body: completionHtml },
      { title: "😴 최장 산행 공백",            body: gapHtml },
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

// ============================================================================
// 대시보드: 히트맵 + 멤버별 통계 + 최근 인증
// ============================================================================
function ymd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}

function renderDashboard() {
  const dated = [];
  state.checks.forEach(c => {
    if (!climbedRow(c)) return;  // 위시는 제외
    if (c.climbed_at) {
      const d = new Date(c.climbed_at);
      if (!isNaN(d)) dated.push({...c, dt: d, year: d.getFullYear(), month: d.getMonth()+1});
    }
  });

  const allYears = Array.from(new Set(dated.map(d => d.year))).sort((a,b)=>b-a);
  const today = new Date();
  if (state.selectedYear === undefined) {
    state.selectedYear = allYears[0] || today.getFullYear();
  }
  const sel = state.selectedYear;

  // 연도 버튼
  const yearBtns = [...allYears, today.getFullYear()].filter((v,i,a) => a.indexOf(v) === i)
    .sort((a,b)=>b-a)
    .map(y => `<button class="ybtn ${y === sel ? "active" : ""}" data-y="${y}">${y}</button>`).join("");

  // 선택된 연도 데이터
  const inYear = dated.filter(d => d.year === sel);
  const total = inYear.length;
  const userById = new Map(state.users.map(u => [u.user_id, u]));
  const userIdx = new Map(state.users.map((u,i) => [u.user_id, i]));

  const memberCounts = new Map();
  inYear.forEach(c => memberCounts.set(c.user_id, (memberCounts.get(c.user_id) || 0) + 1));

  const chips = state.users.map((u, i) => {
    const cnt = memberCounts.get(u.user_id) || 0;
    return `<span class="mchip"><span class="d" style="background:${userColor(i)}"></span>${escapeHtml(u.user_name)} <b>${cnt}</b></span>`;
  }).join("");

  // 히트맵 데이터
  const dayMap = new Map();
  inYear.forEach(c => {
    const k = c.climbed_at;
    if (!dayMap.has(k)) dayMap.set(k, []);
    dayMap.get(k).push(c);
  });

  // 그리드: Jan 1 이전 일요일부터 Dec 31 이후 토요일까지
  const yStart = new Date(sel, 0, 1);
  const yEnd = new Date(sel, 11, 31);
  const gStart = new Date(yStart);
  gStart.setDate(yStart.getDate() - yStart.getDay()); // 직전 일요일
  const gEnd = new Date(yEnd);
  gEnd.setDate(yEnd.getDate() + (6 - yEnd.getDay())); // 다음 토요일

  // 셀 생성 — 배열에 모아두고 나중에 분할/단일 모드 선택
  const cellsArr = [];
  const monthCols = []; // {month, col}
  let col = 0;
  let prevMonth = -1;
  for (let d = new Date(gStart); d <= gEnd; d.setDate(d.getDate()+1)) {
    const inRange = d >= yStart && d <= yEnd;
    const k = ymd(d);
    const list = inRange ? (dayMap.get(k) || []) : [];
    const cnt = list.length;
    let cls = "hcell";
    if (!inRange) cls += " empty";
    else if (cnt === 0) cls += "";
    else if (cnt === 1) cls += " l1";
    else if (cnt === 2) cls += " l2";
    else if (cnt <= 4) cls += " l3";
    else cls += " l4";

    let title = "";
    if (inRange) {
      if (cnt === 0) title = `${k}\n인증 없음`;
      else {
        const lines = list.map(c => {
          const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
          const u = userById.get(c.user_id);
          return `· ${u ? u.user_name : '?'} → ${m ? m.mountain_name : '?'}`;
        });
        title = `${k}\n${lines.join("\n")}`;
      }
    }
    const tipAttr = escapeAttr(title).replace(/\n/g, "&#10;");
    cellsArr.push(`<div class="${cls}" data-tip="${tipAttr}"></div>`);

    if (d.getDay() === 0 && d > gStart) col++;
    if (inRange && d.getMonth() !== prevMonth) {
      monthCols.push({ month: d.getMonth()+1, col });
      prevMonth = d.getMonth();
    }
  }

  // 모바일이면 1~6월 / 7~12월 두 줄로 분할
  const totalCols = col + 1;
  const isSplit = window.innerWidth < 600;
  state.heatmapMobile = isSplit;

  let heatmapBlock;
  if (isSplit) {
    // Jul 1 이 속한 주의 일요일 기준으로 분할
    const julyFirst = new Date(sel, 6, 1);
    const splitSun = new Date(julyFirst);
    splitSun.setDate(julyFirst.getDate() - julyFirst.getDay());
    const splitIdx = Math.round((splitSun - gStart) / 86400000); // 셀 인덱스
    const splitCol = splitIdx / 7; // 정확히 7의 배수

    const cells1 = cellsArr.slice(0, splitIdx).join("");
    const cells2 = cellsArr.slice(splitIdx).join("");
    const cols1 = splitCol;
    const cols2 = totalCols - splitCol;

    const labels1 = monthCols.filter(o => o.col < splitCol)
      .map(o => `<span style="grid-column:${o.col + 1}">${o.month}월</span>`).join("");
    const labels2 = monthCols.filter(o => o.col >= splitCol)
      .map(o => `<span style="grid-column:${o.col - splitCol + 1}">${o.month}월</span>`).join("");

    heatmapBlock = `
      <div class="month-row" id="heatmap-months">${labels1}</div>
      <div class="heatmap" id="heatmap-grid" data-cols="${cols1}">${cells1}</div>
      <div class="month-row" id="heatmap-months-2" style="margin-top:10px">${labels2}</div>
      <div class="heatmap" id="heatmap-grid-2" data-cols="${cols2}">${cells2}</div>
    `;
  } else {
    const monthLabels = monthCols.map(o => `<span style="grid-column:${o.col + 1}">${o.month}월</span>`).join("");
    heatmapBlock = `
      <div class="month-row" id="heatmap-months">${monthLabels}</div>
      <div class="heatmap" id="heatmap-grid" data-cols="${totalCols}">${cellsArr.join("")}</div>
    `;
  }

  // 이번 달 현황
  const thisMonth = today.getMonth() + 1;
  const thisYear = today.getFullYear();
  const thisMonthChecks = dated.filter(c => c.year === thisYear && c.month === thisMonth);
  const monthUserMap = {};
  thisMonthChecks.forEach(c => monthUserMap[c.user_id] = (monthUserMap[c.user_id] || 0) + 1);
  const topMonthEntry = Object.entries(monthUserMap).sort((a,b) => b[1]-a[1])[0];
  const topMonthUser = topMonthEntry ? userById.get(+topMonthEntry[0]) : null;
  const monthMiniHtml = `<div class="dash-mini">
    <span class="dm-label">📅 ${thisMonth}월</span>
    <span class="dm-sep">·</span>
    <span class="dm-val">${thisMonthChecks.length}<small>건</small></span>
    ${topMonthUser ? `<span class="dm-sep">·</span><span class="dm-sub">🏃 ${escapeHtml(topMonthUser.user_name)} ${topMonthEntry[1]}건 최다</span>` : `<span class="dm-sep">·</span><span class="dm-sub">아직 기록 없음</span>`}
  </div>`;

  // 오늘 이 날
  const onThisDayList = dated.filter(c => {
    const d = new Date(c.climbed_at);
    return d.getMonth() === today.getMonth() && d.getDate() === today.getDate() && d.getFullYear() !== today.getFullYear();
  }).sort((a, b) => b.dt - a.dt).slice(0, 3);
  const onThisDayHtml = onThisDayList.length === 0 ? "" : `<div class="onthisday">
    <div class="otd-title">📸 오늘 이 날</div>
    ${onThisDayList.map(c => {
      const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
      const u = userById.get(c.user_id);
      const i = userIdx.get(c.user_id) ?? 0;
      return `<div class="otd-row">
        <span class="who" style="background:${userColor(i)};font-size:10px;padding:1px 7px">${u ? escapeHtml(u.user_name) : "?"}</span>
        <span class="otd-name">${m ? escapeHtml(m.mountain_name) : "?"}</span>
        <span style="color:var(--muted);font-size:11px;white-space:nowrap;flex-shrink:0">${new Date(c.climbed_at).getFullYear()}년</span>
      </div>`;
    }).join("")}
  </div>`;

  // 최근 인증 피드 — 같은 날짜 묶기, 최근 30건
  const recent = dated.slice().sort((a,b) => b.dt - a.dt).slice(0, 30);
  const dateOrder = [];
  const dateGroups = new Map();
  recent.forEach(c => {
    if (!dateGroups.has(c.climbed_at)) { dateGroups.set(c.climbed_at, []); dateOrder.push(c.climbed_at); }
    dateGroups.get(c.climbed_at).push(c);
  });
  const feedHtml = dateOrder.length === 0
    ? '<div class="empty">아직 등록된 인증이 없어요.</div>'
    : dateOrder.map(date => {
      const entries = dateGroups.get(date);
      const distinctUsers = new Set(entries.map(c => c.user_id));
      const isTogether = distinctUsers.size > 1; // 실제 여러 명인 경우만 함께

      if (!isTogether) {
        // 한 명이 산 하나 or 여러 개 — 일반 행으로
        const uid = entries[0].user_id;
        const u = userById.get(uid);
        const i = userIdx.get(uid) ?? 0;
        const mtns = entries.map(c => {
          const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
          return m ? escapeHtml(m.mountain_name) : "?";
        }).join('<span class="feed-dot">·</span>');
        return `<div class="row">
          <div class="date">${date}</div>
          <div class="mtn"><span class="mtn-names">${mtns}</span><span class="who" style="background:${userColor(i)}">${u ? escapeHtml(u.user_name) : "?"}</span></div>
        </div>`;
      }

      // 여러 명이 같은 날 — 산별 유저셋 묶기 (중복 뱃지 방지)
      const mtnMap = new Map();
      entries.forEach(c => {
        const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
        const key = m ? m.mountain_id : "?";
        if (!mtnMap.has(key)) mtnMap.set(key, { name: m ? escapeHtml(m.mountain_name) : "?", userMap: new Map() });
        const u = userById.get(c.user_id);
        const i = userIdx.get(c.user_id) ?? 0;
        mtnMap.get(key).userMap.set(c.user_id, `<span class="who" style="background:${userColor(i)}">${u ? escapeHtml(u.user_name) : "?"}</span>`);
      });
      // 같은 유저셋인 산들을 묶어 뱃지 중복 방지
      const sigMap = new Map();
      mtnMap.forEach(({ name, userMap }) => {
        const sig = Array.from(userMap.keys()).sort().join(",");
        if (!sigMap.has(sig)) sigMap.set(sig, { names: [], badges: Array.from(userMap.values()) });
        sigMap.get(sig).names.push(name);
      });
      const pills = Array.from(sigMap.values())
        .map(({ names, badges }) => `<span class="mtn-names">${names.join('<span class="feed-dot">·</span>')}</span>${badges.join("")}`)
        .join('<span class="feed-dot">·</span>');
      return `<div class="row row-together">
        <div class="date">${date}</div>
        <div class="mtn together-mtns">${pills}</div>
      </div>`;
    }).join("");

  // 다가오는 위시 일정
  const upcoming = [];
  state.checks.forEach(c => {
    if (wishRow(c) && c.climbed_at) {
      const d = new Date(c.climbed_at);
      if (!isNaN(d) && d >= today) {
        const u = userById.get(c.user_id);
        const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
        if (u && m) upcoming.push({ ...c, dt: d, u, m });
      }
    }
  });
  upcoming.sort((a, b) => a.dt - b.dt);
  const upcomingHtml = upcoming.length === 0 ? "" : `<div class="upcoming-wish">
    <div class="uw-title">🗓️ 다가오는 위시 일정</div>
    ${upcoming.slice(0, 3).map(w => {
      const i = userIdx.get(w.user_id) ?? 0;
      const daysLeft = Math.ceil((w.dt - today) / 86400000);
      return `<div class="uw-row">
        <span class="who" style="background:${userColor(i)};font-size:10px;padding:1px 7px">${escapeHtml(w.u.user_name)}</span>
        <span class="uw-name">${escapeHtml(w.m.mountain_name)}</span>
        <span class="uw-days">${daysLeft}일 후</span>
      </div>`;
    }).join("")}
  </div>`;

  document.getElementById("dash").innerHTML = `
    <h3>📊 인증 활동 <span class="yearbtns">${yearBtns}</span></h3>
    <div class="dash-grid">
      <div>
        <div class="bigstat">
          <div class="total">${total}<small> 건 (${sel}년)</small></div>
        </div>
        <div class="chips">${chips || '<span class="empty">멤버 없음</span>'}</div>
        <div class="heatmap-wrap">
          ${heatmapBlock}
        </div>
        <div class="scale">
          적게
          <span class="swatch">
            <span style="background:#eff2ef"></span>
            <span style="background:#c6e0d0"></span>
            <span style="background:#8fc7a8"></span>
            <span style="background:#5fad81"></span>
            <span style="background:#2f6a48"></span>
          </span>
          많이 · 셀 hover 시 상세
        </div>
      </div>
      <div>
        ${onThisDayHtml}
        <div class="sub" style="font-weight:600;color:var(--ink);margin-bottom:6px">🕒 최근 인증</div>
        <div class="feed feed-scroll">${feedHtml}</div>
      </div>
    </div>
  `;

  // 연도 버튼 이벤트
  document.querySelectorAll("#dash .ybtn").forEach(b => {
    b.addEventListener("click", () => {
      state.selectedYear = +b.dataset.y;
      renderDashboard();
    });
  });

  // 히트맵 셀 크기 정확하게 박기 (CSS aspect-ratio 가 grid stretch 와 충돌하는 문제 회피)
  fitHeatmap();
  attachHeatmapTooltip();
}

// 커스텀 툴팁 (셀 hover 시 날짜+멤버+산 표시)
function getHeatmapTooltip() {
  let tt = document.getElementById("__htip");
  if (!tt) {
    tt = document.createElement("div");
    tt.id = "__htip";
    tt.className = "htooltip";
    document.body.appendChild(tt);
  }
  return tt;
}
function attachHeatmapTooltip() {
  const tt = getHeatmapTooltip();
  document.querySelectorAll(".heatmap[data-cols]").forEach(grid => {
    grid.addEventListener("mousemove", e => {
      const cell = e.target.closest(".hcell");
      if (!cell || !cell.dataset.tip) { tt.classList.remove("show"); return; }
      tt.textContent = cell.dataset.tip;
      tt.classList.add("show");
      const tw = tt.offsetWidth, th = tt.offsetHeight;
      let x = e.clientX + 12;
      let y = e.clientY + 12;
      if (x + tw > window.innerWidth - 8) x = e.clientX - tw - 12;
      if (y + th > window.innerHeight - 8) y = e.clientY - th - 12;
      tt.style.left = x + "px";
      tt.style.top = y + "px";
    });
    grid.addEventListener("mouseleave", () => {
      tt.classList.remove("show");
    });
    // 모바일 터치 — 탭한 셀 정보 잠깐 표시
    grid.addEventListener("touchstart", e => {
      const cell = e.target.closest(".hcell");
      if (!cell || !cell.dataset.tip) return;
      tt.textContent = cell.dataset.tip;
      tt.classList.add("show");
      const r = cell.getBoundingClientRect();
      const tw = tt.offsetWidth, th = tt.offsetHeight;
      let x = r.left + r.width/2 - tw/2;
      let y = r.top - th - 8;
      if (y < 8) y = r.bottom + 8;
      if (x < 8) x = 8;
      if (x + tw > window.innerWidth - 8) x = window.innerWidth - tw - 8;
      tt.style.left = x + "px";
      tt.style.top = y + "px";
      clearTimeout(grid.__tipHide);
      grid.__tipHide = setTimeout(() => tt.classList.remove("show"), 2200);
    }, { passive: true });
  });
}

function fitHeatmap() {
  const wrap = document.querySelector(".heatmap-wrap");
  if (!wrap) return;
  wrap.classList.remove("scroll");
  const w = wrap.clientWidth;
  if (w <= 0) return;

  // 두 그리드(분할 모드) 모두 처리. 컨테이너에 정확히 맞춰서 절대 overflow 안 나게.
  const grids = wrap.querySelectorAll(".heatmap[data-cols]");
  grids.forEach(grid => {
    const cols = +grid.dataset.cols || 53;
    const gap = 2;
    // floor 로 떨어진 잔여 픽셀(0~cols-1)은 컨테이너 우측에 자연스럽게 남김
    let cell = Math.floor((w - (cols - 1) * gap) / cols);
    if (cell < 3) cell = 3; // 극단적으로 좁은 뷰포트 방어
    grid.style.gridTemplateColumns = `repeat(${cols}, ${cell}px)`;
    grid.style.gridTemplateRows = `repeat(7, ${cell}px)`;
    const months = grid.previousElementSibling;
    if (months && months.classList.contains("month-row")) {
      months.style.gridTemplateColumns = `repeat(${cols}, ${cell}px)`;
    }
  });
}

// 창 리사이즈/오리엔테이션 변경 시 다시 맞춤. 600px 경계 넘으면 분할/단일 재구성
window.addEventListener("resize", () => {
  if (window.__hmTimer) clearTimeout(window.__hmTimer);
  window.__hmTimer = setTimeout(() => {
    const isSplit = window.innerWidth < 600;
    if (isSplit !== state.heatmapMobile) renderDashboard();
    else fitHeatmap();
  }, 100);
});

function renderTable() {
  // header
  const head = document.getElementById("thead-row");
  head.innerHTML = `
    <th class="num">#</th>
    <th>산 이름</th>
    <th>지역</th>
    <th>인증지</th>
    <th class="num">높이</th>
    ${state.users.map((u, i) => `<th class="center"><span style="display:inline-block;width:10px;height:10px;background:${userColor(i)};border-radius:50%;margin-right:4px"></span>${escapeHtml(short(u.user_name))}</th>`).join("")}
    <th class="center">합</th>
    <th>참고</th>
  `;

  // legend
  const lg = document.getElementById("legend");
  lg.innerHTML = state.users.map((u, i) => `<span><span class="dot" style="background:${userColor(i)}"></span>${escapeHtml(u.user_name)}</span>`).join("") +
    ` <span style="margin-left:auto">♥ = 다같이 완등 · 편집모드 ON 시 체크박스 클릭</span>`;

  // region filter options
  const sel = document.getElementById("f-region");
  const cur = sel.value;
  const set = Array.from(new Set(state.mountains.map(m => m.region))).sort();
  sel.innerHTML = '<option value="">전체</option>' + set.map(r => `<option value="${escapeAttr(r)}">${escapeHtml(r)}</option>`).join("");
  sel.value = cur;

  // member filter
  const ms = document.getElementById("f-member");
  const curM = ms.value;
  ms.innerHTML = '<option value="">전체</option>' + state.users.map(u => `<option value="${u.user_id}">${escapeHtml(u.user_name)}</option>`).join("");
  ms.value = curM;

  // rows (테이블 + 카드 동시 빌드)
  const tb = document.getElementById("rows");
  const cardHost = document.getElementById("m-cards");
  let tableHtml = "";
  let cardsHtml = "";
  let shown = 0;
  for (const m of state.mountains) {
    if (!passFilter(m)) continue;
    const ids = climberIds(m.mountain_id);
    const cnt = ids.length;
    let sumCell;
    if (state.users.length > 0 && cnt === state.users.length) sumCell = '<span class="all-done">♥</span>';
    else if (cnt === 0) sumCell = '<span class="none-done">·</span>';
    else sumCell = cnt;

    // 테이블용 체크박스
    const checks = state.users.map((u, i) => {
      const on = ids.includes(u.user_id);
      const cls = "ck" + (on ? " on" : "") + (state.edit ? "" : " locked");
      const style = on ? `style="background:${userColor(i)}"` : "";
      return `<td class="center"><span class="${cls}" data-mid="${m.mountain_id}" data-uid="${u.user_id}" ${style}>${on ? "✓" : ""}</span></td>`;
    }).join("");

    tableHtml += `<tr>
      <td class="num">${m.mountain_id}</td>
      <td class="name">${escapeHtml(m.mountain_name)}<br><span class="sub" style="font-size:11px">${escapeHtml(m.spot || "")}</span></td>
      <td><span class="tag">${escapeHtml(m.region || "")}</span></td>
      <td>${escapeHtml(m.address || "")}</td>
      <td class="num">${m.height ? m.height.toLocaleString() + "m" : ""}</td>
      ${checks}
      <td class="center"><b>${sumCell}</b></td>
      <td class="note">${escapeHtml(m.note || "")}</td>
    </tr>`;

    // 카드용 칩 (모바일) — 인증/위시/없음 3가지 상태
    const chips = state.users.map((u, i) => {
      const on = ids.includes(u.user_id);
      const wishing = !on && isWish(m.mountain_id, u.user_id);
      let cls = "mck";
      if (on) cls += " on";
      else if (wishing) cls += " wish";
      if (!state.edit) cls += " locked";
      let style = "";
      if (on) style = `style="background:${userColor(i)};border-color:${userColor(i)}"`;
      else if (wishing) style = `style="border-color:${userColor(i)};color:${userColor(i)}"`;
      return `<button class="${cls}" data-mid="${m.mountain_id}" data-uid="${u.user_id}" ${style}>${on ? "✓ " : ""}${escapeHtml(u.user_name)}</button>`;
    }).join("");

    let cardSum;
    if (state.users.length > 0 && cnt === state.users.length) cardSum = '<span class="all-done">♥</span>';
    else if (cnt === 0) cardSum = `<span class="none-done">0/${state.users.length}</span>`;
    else cardSum = `${cnt}/${state.users.length}`;

    cardsHtml += `<div class="m-card">
      <div class="head">
        <span class="num">#${m.mountain_id}</span>
        <span class="name">${escapeHtml(m.mountain_name)}${m.spot ? `<small>${escapeHtml(m.spot)}</small>` : ""}</span>
        <span class="tag">${escapeHtml(m.region || "")}</span>
        <span class="sum">${cardSum}</span>
      </div>
      ${m.height ? `<div class="meta">${m.height.toLocaleString()}m${m.address ? " · " + escapeHtml(m.address) : ""}</div>` : (m.address ? `<div class="meta">${escapeHtml(m.address)}</div>` : "")}
      <div class="chips">${chips}</div>
      ${m.note ? `<div class="note">⚠ ${escapeHtml(m.note)}</div>` : ""}
    </div>`;

    shown++;
  }
  if (!tableHtml) {
    tableHtml = `<tr><td colspan="20" style="padding:24px;text-align:center;color:var(--muted)">조건에 맞는 산이 없어요</td></tr>`;
    cardsHtml = `<div class="empty" style="text-align:center;padding:24px">조건에 맞는 산이 없어요</div>`;
  }
  tb.innerHTML = tableHtml;
  if (cardHost) cardHost.innerHTML = cardsHtml;

  tb.querySelectorAll(".ck").forEach(el => el.addEventListener("click", onToggleCheck));
  if (cardHost) cardHost.querySelectorAll(".mck").forEach(el => el.addEventListener("click", onToggleCheck));
}

function passFilter(m) {
  const f = state.filters;
  const ids = climberIds(m.mountain_id);
  const sum = ids.length;
  const total = state.users.length;
  if (f.region && m.region !== f.region) return false;
  if (f.status === "all" && (total === 0 || sum !== total)) return false;
  if (f.status === "none" && sum !== 0) return false;
  if (f.status === "one" && sum !== 1) return false;
  if (f.status === "catchup" && (total < 2 || sum !== total - 1)) return false;
  if (f.status === "open" && (total > 0 && sum === total)) return false;
  if (f.member !== "") {
    const uid = +f.member;
    const went = ids.includes(uid);
    if (f.memberState === "not" && went) return false;
    if (f.memberState === "went" && !went) return false;
  }
  if (f.search) {
    const q = f.search.toLowerCase();
    const hay = [m.mountain_name, m.region, m.address, m.spot].filter(Boolean).join(" ").toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function renderUpcomingHome() {
  const el = document.getElementById("upcoming-home");
  if (!el) return;
  const today = new Date();
  const userById = new Map(state.users.map(u => [u.user_id, u]));
  const userIdx = new Map(state.users.map((u, i) => [u.user_id, i]));
  const mtnById = new Map(state.mountains.map(m => [m.mountain_id, m]));
  const upcoming = [];
  state.checks.forEach(c => {
    if (!wishRow(c) || !c.climbed_at) return;
    const d = new Date(c.climbed_at);
    if (isNaN(d) || d < today) return;
    upcoming.push({ ...c, dt: d, daysLeft: Math.ceil((d - today) / 86400000) });
  });
  upcoming.sort((a, b) => a.dt - b.dt);
  if (upcoming.length === 0) { el.innerHTML = ""; return; }
  // 같은 산끼리 묶기 — 가장 가까운 날짜 기준
  const grouped = new Map();
  upcoming.forEach(w => {
    const key = w.mountain_id;
    if (!grouped.has(key)) grouped.set(key, { mountain_id: key, entries: [], minDays: w.daysLeft });
    const g = grouped.get(key);
    g.entries.push(w);
    if (w.daysLeft < g.minDays) g.minDays = w.daysLeft;
  });
  const groups = Array.from(grouped.values()).sort((a, b) => a.minDays - b.minDays).slice(0, 5);

  const items = groups.map(g => {
    const m = mtnById.get(g.mountain_id);
    const people = g.entries.map(w => {
      const i = userIdx.get(w.user_id) ?? 0;
      const u = userById.get(w.user_id);
      return `<span style="display:inline-flex;align-items:center;gap:3px;font-size:11px;color:var(--muted)"><span style="width:7px;height:7px;border-radius:50%;background:${userColor(i)};flex-shrink:0"></span>${escapeHtml(u ? u.user_name : "?")}</span>`;
    }).join('<span style="color:var(--line)">·</span>');
    const badge = g.minDays === 0 ? "🔥 D-day" : `D-${g.minDays}`;
    const badgeCls = g.minDays <= 3 ? "urgent" : "future";
    return `<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 10px;background:white;border:1px solid #fcd34d;border-radius:99px;font-size:12px">
      <b>${escapeHtml(m ? m.mountain_name : "?")}</b>
      ${people}
      <span class="dbadge ${badgeCls}">${badge}</span>
    </span>`;
  }).join("");
  el.innerHTML = `<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:10px 14px;margin-bottom:14px">
    <div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:8px">🗓️ 다가오는 일정</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px">${items}</div>
  </div>`;
}

function renderAll() {
  renderMembers();
  renderStats();
  renderRecos();
  renderUpcomingHome();
  renderDashboard();
  renderMap();
  renderQuickLog();
  renderLogList();
  renderWishTab();
  renderTable();
  document.getElementById("btn-edit").textContent = state.edit ? "🔒 편집 끄기" : "✏️ 편집모드";
  document.getElementById("btn-edit").classList.toggle("primary", state.edit);
}

// ============================================================================
// 탭 네비게이션
// ============================================================================
state.tab = "home";
function switchTab(tabName) {
  state.tab = tabName;
  document.querySelectorAll("#tabs .tab").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-pane").forEach(p => {
    p.style.display = (p.id === "tab-" + tabName) ? "" : "none";
  });
  // 홈 탭으로 돌아오면 히트맵 다시 맞춰야 (display:none 동안 clientWidth = 0)
  if (tabName === "home") {
    setTimeout(fitHeatmap, 50);
  }
}
document.getElementById("tabs").addEventListener("click", e => {
  const b = e.target.closest(".tab");
  if (b) switchTab(b.dataset.tab);
});

// ============================================================================
// 내 인증 기록 (인증 탭)
// ============================================================================
function renderLogList() {
  const sel = document.getElementById("log-filter-user");
  if (!sel) return;
  const lastUid = localStorage.getItem(LS_LASTUSER);

  // 드롭다운: "전체 멤버" + 각 멤버
  const cur = sel.value || lastUid || "";
  sel.innerHTML = '<option value="">전체 멤버</option>' +
    state.users.map(u => `<option value="${u.user_id}">${escapeHtml(u.user_name)}</option>`).join("");
  sel.value = cur;

  const uidFilter = sel.value;
  const userIdx = new Map(state.users.map((u, i) => [u.user_id, i]));
  const userById = new Map(state.users.map(u => [u.user_id, u]));

  // 인증 데이터 모으기 — status=1 만 (위시는 별도 탭에서)
  const all = [];
  state.checks.forEach(c => {
    if (!climbedRow(c)) return;
    if (uidFilter && String(c.user_id) !== uidFilter) return;
    all.push(c);
  });
  // 날짜 내림차순, 날짜 없는 건 맨 뒤
  all.sort((a, b) => {
    if (!a.climbed_at && !b.climbed_at) return 0;
    if (!a.climbed_at) return 1;
    if (!b.climbed_at) return -1;
    return b.climbed_at.localeCompare(a.climbed_at);
  });

  const cntEl = document.getElementById("log-count");
  if (cntEl) cntEl.textContent = `${all.length}건`;

  const rowsEl = document.getElementById("log-list-rows");
  if (!rowsEl) return;
  if (all.length === 0) {
    rowsEl.innerHTML = `<div class="empty">기록이 없어요. 위 폼에서 인증을 등록해보세요.</div>`;
    return;
  }
  rowsEl.innerHTML = all.map(c => {
    const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
    const u = userById.get(c.user_id);
    const i = userIdx.get(c.user_id) ?? 0;
    const date = c.climbed_at || "—";
    return `<div class="log-row" data-id="${c.id || ''}" data-mid="${c.mountain_id}" data-uid="${c.user_id}">
      <div class="ldate">${escapeHtml(date)}</div>
      <div class="lmtn">${m ? escapeHtml(m.mountain_name) : '?'}<small>${m ? escapeHtml(m.region) : ''}${m && m.height ? ' · ' + m.height + 'm' : ''}</small></div>
      <span class="luser" style="background:${userColor(i)}">${u ? escapeHtml(u.user_name) : '?'}</span>
      <button class="ldel">삭제</button>
    </div>`;
  }).join("");

  rowsEl.querySelectorAll(".ldel").forEach(btn => {
    btn.addEventListener("click", async e => {
      const row = e.target.closest(".log-row");
      const mid = +row.dataset.mid;
      const uid = +row.dataset.uid;
      const id = row.dataset.id;
      const m = state.mountains.find(mm => mm.mountain_id === mid);
      const u = state.users.find(uu => uu.user_id === uid);
      if (!confirm(`${u ? u.user_name : '?'}님의 ${m ? m.mountain_name : '?'} 인증을 지울까요?`)) return;
      btn.disabled = true; btn.textContent = "지우는중…";
      try {
        // id가 있으면 그 행만, 없으면 (mountain_id, user_id) 조합으로
        if (id) {
          await api(`/mountain_check?id=eq.${id}`, { method: "DELETE", headers: { "Prefer": "return=minimal" } });
        } else {
          await Q.removeCheck(mid, uid);
        }
        state.checks.delete(mid + ":" + uid);
        renderAll();
        flash("✓ 삭제됨");
      } catch (err) {
        alert("삭제 실패: " + err.message);
        btn.disabled = false; btn.textContent = "삭제";
      }
    });
  });
}

// 필터 드롭다운 변경 시 다시 렌더
document.addEventListener("change", e => {
  if (e.target && e.target.id === "log-filter-user") {
    renderLogList();
  }
  if (e.target && e.target.id === "wish-filter-user") {
    renderWishList();
  }
  if (e.target && e.target.id === "wish-user" && e.target.value) {
    localStorage.setItem(LS_LASTUSER, e.target.value);
  }
});

// ============================================================================
// 위시리스트 (status=0 인 mountain_check 행)
// ============================================================================
function renderWishTab() {
  const u  = document.getElementById("wish-user");
  const f  = document.getElementById("wish-filter-user");
  const ml = document.getElementById("wish-mountain-list");
  if (!u || !f) return;

  const lastUid = localStorage.getItem(LS_LASTUSER);

  // 등록 폼: 이름 드롭다운
  const curU = u.value || lastUid || "";
  u.innerHTML = '<option value="">이름 선택…</option>' +
    state.users.map(usr => `<option value="${usr.user_id}">${escapeHtml(usr.user_name)}</option>`).join("");
  u.value = curU;

  // 산 자동완성
  if (ml) {
    ml.innerHTML = state.mountains.map(mt =>
      `<option value="${escapeAttr(mt.mountain_name)} (${escapeAttr(mt.region)})">`
    ).join("");
  }

  // 필터 드롭다운
  const curF = f.value || lastUid || "";
  f.innerHTML = '<option value="">전체 멤버</option>' +
    state.users.map(usr => `<option value="${usr.user_id}">${escapeHtml(usr.user_name)}</option>`).join("");
  f.value = curF;

  renderWishList();
}

// D-day 계산: 오늘 기준 며칠 차이. null = 날짜 없음
function dDay(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr); if (isNaN(d)) return null;
  const today = new Date();
  d.setHours(0,0,0,0); today.setHours(0,0,0,0);
  return Math.round((d - today) / 86400000);
}
function dDayBadge(dateStr) {
  const d = dDay(dateStr);
  if (d === null) return `<span class="dbadge none">언젠가</span>`;
  if (d === 0)   return `<span class="dbadge urgent">🔥 D-day</span>`;
  if (d > 0)     return `<span class="dbadge future">D-${d}</span>`;
  return `<span class="dbadge past">${-d}일 지남</span>`;
}

function renderWishList() {
  const f = document.getElementById("wish-filter-user");
  if (!f) return;
  const uidFilter = f.value;
  const userIdx = new Map(state.users.map((u, i) => [u.user_id, i]));
  const userById = new Map(state.users.map(u => [u.user_id, u]));

  // 위시 모으기
  const wishes = [];
  state.checks.forEach(c => {
    if (!wishRow(c)) return;
    if (uidFilter && String(c.user_id) !== uidFilter) return;
    wishes.push(c);
  });
  // 정렬: 임박한 미래 → 지난 일정 → 날짜 없음
  wishes.sort((a, b) => {
    const da = dDay(a.climbed_at);
    const db = dDay(b.climbed_at);
    const ba = da === null ? 3 : da >= 0 ? 1 : 2;
    const bb = db === null ? 3 : db >= 0 ? 1 : 2;
    if (ba !== bb) return ba - bb;
    if (ba === 1) return da - db;          // 미래는 가까운 거 먼저 (D-1, D-7...)
    if (ba === 2) return db - da;          // 지난 건 최근 거 먼저
    return (b.id || 0) - (a.id || 0);     // 날짜 없는 건 최근 추가 순
  });

  const cntEl = document.getElementById("wish-count");
  if (cntEl) cntEl.textContent = `${wishes.length}건`;

  // 위시 리스트
  const rowsEl = document.getElementById("wish-list-rows");
  if (rowsEl) {
    if (wishes.length === 0) {
      rowsEl.innerHTML = `<div class="empty">위시리스트가 비어있어요. 위 폼에서 추가해보세요.</div>`;
    } else {
      rowsEl.innerHTML = wishes.map(c => {
        const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
        const u = userById.get(c.user_id);
        const i = userIdx.get(c.user_id) ?? 0;
        const dateInfo = c.climbed_at
          ? `<span class="wish-date-text">${escapeHtml(c.climbed_at)}</span> ${dDayBadge(c.climbed_at)}`
          : dDayBadge(null);
        return `<div class="log-row wish-row" data-cid="${c.id || ''}" data-mid="${c.mountain_id}" data-uid="${c.user_id}" data-date="${c.climbed_at || ''}">
          <div class="lmtn">${m ? escapeHtml(m.mountain_name) : '?'}<small>${m ? escapeHtml(m.region) : ''}${m && m.height ? ' · ' + m.height + 'm' : ''}</small><div class="wish-date-row">${dateInfo}</div></div>
          <span class="luser" style="background:${userColor(i)}">${u ? escapeHtml(u.user_name) : '?'}</span>
          <button class="ldate" title="날짜 변경">📅</button>
          <button class="ldone" title="다녀와서 인증으로 전환">✓ 다녀옴</button>
          <button class="ldel" title="위시에서 빼기">삭제</button>
        </div>`;
      }).join("");
      // 핸들러
      rowsEl.querySelectorAll(".ldone").forEach(btn => btn.addEventListener("click", onWishComplete));
      rowsEl.querySelectorAll(".ldel").forEach(btn => btn.addEventListener("click", onWishDelete));
      rowsEl.querySelectorAll(".ldate").forEach(btn => btn.addEventListener("click", onWishDateChange));
    }
  }

  // 다같이 가고싶은 산 (2명 이상)
  const togetherEl = document.getElementById("wish-together-rows");
  if (!togetherEl) return;
  const mountainWishes = new Map();
  state.checks.forEach(c => {
    if (!wishRow(c)) return;
    if (!mountainWishes.has(c.mountain_id)) mountainWishes.set(c.mountain_id, []);
    mountainWishes.get(c.mountain_id).push({ uid: c.user_id, date: c.climbed_at });
  });
  const together = [];
  mountainWishes.forEach((entries, mid) => {
    if (entries.length >= 2) {
      // 멤버별 가장 가까운 미래 날짜 찾기 (또는 가장 빠른 날짜)
      const dates = entries.map(e => e.date).filter(Boolean).sort();
      const earliest = dates[0] || null;
      together.push({ mid, entries, earliest });
    }
  });
  // 정렬: 가까운 미래 일정 → 미정/먼 일정. 인원수도 가중치
  together.sort((a, b) => {
    const da = dDay(a.earliest);
    const db = dDay(b.earliest);
    const ba = da === null ? 3 : da >= 0 ? 1 : 2;
    const bb = db === null ? 3 : db >= 0 ? 1 : 2;
    if (ba !== bb) return ba - bb;
    if (ba === 1) return da - db;
    if (ba === 2) return db - da;
    return b.entries.length - a.entries.length;
  });

  if (together.length === 0) {
    togetherEl.innerHTML = `<div class="empty">아직 같이 가고 싶은 산이 없어요. 같은 산을 2명 이상 위시에 추가하면 여기 떠요.</div>`;
  } else {
    togetherEl.innerHTML = together.map(o => {
      const m = state.mountains.find(mm => mm.mountain_id === o.mid);
      const chips = o.entries.map(en => {
        const usr = state.users.find(x => x.user_id === en.uid);
        const i = userIdx.get(en.uid) ?? 0;
        const dateLabel = en.date ? ` <span style="opacity:.85;font-size:10px">(${en.date.slice(5)})</span>` : "";
        return `<span class="luser" style="background:${userColor(i)};margin-right:4px">${usr ? escapeHtml(usr.user_name) : '?'}${dateLabel}</span>`;
      }).join("");
      const dateBadge = o.earliest ? `${dDayBadge(o.earliest)}` : dDayBadge(null);
      return `<div class="log-row">
        <div class="lmtn">${m ? escapeHtml(m.mountain_name) : '?'}<small>${m ? escapeHtml(m.region) : ''}${m && m.height ? ' · ' + m.height + 'm' : ''}</small><div class="wish-date-row">${dateBadge}${o.earliest ? ' · 가장 빠른 일정 <b>'+escapeHtml(o.earliest)+'</b>' : ''}</div></div>
        <span class="sub" style="font-weight:700;font-size:13px;color:var(--accent)">${o.entries.length}명</span>
        <div style="display:flex;flex-wrap:wrap">${chips}</div>
      </div>`;
    }).join("");
  }
}

async function onWishComplete(e) {
  const row = e.target.closest(".log-row");
  const cid = row.dataset.cid;
  const mid = +row.dataset.mid;
  const uid = +row.dataset.uid;
  const planned = row.dataset.date || "";
  const m = state.mountains.find(x => x.mountain_id === mid);
  const u = state.users.find(x => x.user_id === uid);
  const today = new Date().toISOString().slice(0,10);
  // 계획일이 과거면 그날, 아니면 오늘을 기본값으로
  const def = (planned && new Date(planned) <= new Date(today)) ? planned : today;
  const date = prompt(`${u ? u.user_name : '?'}님이 ${m ? m.mountain_name : '?'} 다녀온 날짜 (YYYY-MM-DD)`, def);
  if (!date) return;
  e.target.disabled = true; e.target.textContent = "처리중…";
  try {
    const rows = await Q.completeWish(+cid, date);
    const newRow = Array.isArray(rows) ? rows[0] : rows;
    state.checks.set(mid + ":" + uid, newRow);
    renderAll();
    flash(`🎉 ${m ? m.mountain_name : '?'} 인증 완료!`);
  } catch (err) {
    alert("실패: " + err.message);
    e.target.disabled = false; e.target.textContent = "✓ 다녀옴";
  }
}

async function onWishDateChange(e) {
  const row = e.target.closest(".log-row");
  const cid = row.dataset.cid;
  const mid = +row.dataset.mid;
  const uid = +row.dataset.uid;
  const cur = row.dataset.date || "";
  const newDate = prompt(`갈 예정 날짜 (YYYY-MM-DD)\n비워두면 '언젠가'로 바뀝니다.`, cur);
  if (newDate === null) return; // 취소
  const cleaned = newDate.trim() || null;
  e.target.disabled = true;
  try {
    const rows = await Q.updateWishDate(+cid, cleaned);
    const newRow = Array.isArray(rows) ? rows[0] : rows;
    state.checks.set(mid + ":" + uid, newRow);
    renderAll();
    flash(cleaned ? `📅 ${cleaned}로 변경됨` : "📅 '언젠가'로 변경됨");
  } catch (err) {
    alert("날짜 변경 실패: " + err.message);
  } finally {
    e.target.disabled = false;
  }
}

async function onWishDelete(e) {
  const row = e.target.closest(".log-row");
  const mid = +row.dataset.mid;
  const uid = +row.dataset.uid;
  const m = state.mountains.find(x => x.mountain_id === mid);
  const u = state.users.find(x => x.user_id === uid);
  if (!confirm(`${u ? u.user_name : '?'}님의 ${m ? m.mountain_name : '?'} 위시를 지울까요?`)) return;
  e.target.disabled = true; e.target.textContent = "지우는중…";
  try {
    await Q.removeWish(mid, uid);
    state.checks.delete(mid + ":" + uid);
    renderAll();
    flash("✓ 삭제됨");
  } catch (err) {
    alert("삭제 실패: " + err.message);
    e.target.disabled = false; e.target.textContent = "삭제";
  }
}

// 위시 추가 버튼
document.addEventListener("click", async e => {
  if (!e.target || e.target.id !== "wish-add") return;
  const btn = e.target;
  const uidStr = document.getElementById("wish-user").value;
  const mtnText = document.getElementById("wish-mountain").value.trim();
  const plannedDate = document.getElementById("wish-date").value || null;
  if (!uidStr) { alert("이름을 골라주세요"); return; }
  if (!mtnText) { alert("산을 골라주세요"); return; }

  // 산 매칭 (qlog와 동일 로직)
  const txt = mtnText;
  let mtn = state.mountains.find(mm => mm.mountain_name === txt);
  if (!mtn) {
    const m1 = txt.match(/^(.+?)\s+\(([^()]+)\)\s*$/);
    if (m1) {
      const [, n, r] = m1;
      mtn = state.mountains.find(mm => mm.mountain_name === n && mm.region === r);
    }
  }
  if (!mtn) {
    const partial = state.mountains.filter(mm => mm.mountain_name.includes(txt));
    if (partial.length === 1) mtn = partial[0];
  }
  if (!mtn) { alert(`'${txt}'에 맞는 산을 찾지 못했어요.`); return; }

  const uid = +uidStr;
  const u = state.users.find(x => x.user_id === uid);
  const key = mtn.mountain_id + ":" + uid;
  const existing = state.checks.get(key);
  if (climbedRow(existing)) {
    alert(`${u.user_name}는 이미 ${mtn.mountain_name} 인증한 산이에요!`);
    return;
  }
  if (wishRow(existing)) {
    alert(`이미 위시리스트에 있어요.`);
    return;
  }

  btn.disabled = true; btn.textContent = "저장중…";
  try {
    const rows = await Q.addWish(mtn.mountain_id, uid, plannedDate);
    const row = Array.isArray(rows) ? rows[0] : rows;
    state.checks.set(key, row);
    document.getElementById("wish-mountain").value = "";
    document.getElementById("wish-date").value = "";
    renderAll();
    const dateMsg = plannedDate ? ` (${plannedDate})` : "";
    flash(`🎯 ${mtn.mountain_name} 위시리스트 추가${dateMsg}!`);
  } catch (err) {
    alert("저장 실패: " + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "+ 위시리스트 추가";
  }
});

// ============================================================================
// 지역별 지도 (한국 컨셉 타일)
// ============================================================================
// 그리드 좌표 (row, col, rowSpan, colSpan) — 4컬럼 × 5행, 한국 모양 컨셉
const REGION_LAYOUT = {
  "인천": [1, 1], "서울": [1, 2], "경기": [1, 3], "강원": [1, 4],
  "충남": [2, 1], "충북": [2, 2], "경북": [2, 3], "울산": [2, 4],
  "전북": [3, 1], "광주": [3, 2], "대구": [3, 3], "부산": [3, 4],
  "전남": [4, 1, 1, 2], "경남": [4, 3, 1, 2],
  "제주": [5, 1, 1, 4],
};
const REGION_ALIAS = {
  "전남/광주": "전남",
  "경북 대구": "대구",
};

function renderMap() {
  // 지역별 집계
  const groups = new Map();
  state.mountains.forEach(m => {
    const raw = (m.region || "").trim();
    const reg = REGION_ALIAS[raw] || regionGroup(raw);
    if (!REGION_LAYOUT[reg]) return;
    if (!groups.has(reg)) groups.set(reg, { mountains: [], climbs: 0, allClimbed: 0 });
    const g = groups.get(reg);
    g.mountains.push(m);
    const cnt = climberIds(m.mountain_id).length;
    g.climbs += cnt;
    if (state.users.length > 0 && cnt === state.users.length) g.allClimbed++;
  });

  // 1등 (다같이 간 산 비율 최고) 찾기
  let topReg = null, topRatio = -1;
  groups.forEach((g, reg) => {
    const r = g.mountains.length === 0 ? 0 : g.allClimbed / g.mountains.length;
    if (r > topRatio) { topRatio = r; topReg = reg; }
  });

  // 선택된 지역 자동 설정 (없으면 첫 번째 데이터 있는 지역)
  if (!state.selectedRegion || !groups.has(state.selectedRegion)) {
    state.selectedRegion = topReg || (groups.size > 0 ? groups.keys().next().value : null);
  }

  let tiles = "";
  Object.entries(REGION_LAYOUT).forEach(([reg, pos]) => {
    const [r, c, rs = 1, cs = 1] = pos;
    const g = groups.get(reg) || { mountains: [], climbs: 0, allClimbed: 0 };
    const total = g.mountains.length;
    const maxClimbs = total * Math.max(state.users.length, 1);
    const pct = maxClimbs ? Math.round(g.climbs / maxClimbs * 100) : 0;
    const lvl = total === 0 ? "l0"
              : pct === 0 ? "l0"
              : pct < 25 ? "l1"
              : pct < 50 ? "l2"
              : pct < 75 ? "l3" : "l4";
    const crown = (reg === topReg && g.allClimbed > 0) ? '<span class="rcrown" title="다같이 간 비율 최고">👑</span>' : '';
    const sub = total === 0
      ? '<div class="rnum">(없음)</div>'
      : `<div class="rnum">${g.allClimbed}/${total} 완등</div>`;
    const active = (reg === state.selectedRegion) ? " active" : "";
    tiles += `
      <div class="ktile ${lvl}${active}" data-r="${escapeAttr(reg)}"
           style="grid-row:${r} / span ${rs}; grid-column:${c} / span ${cs}"
           title="${escapeAttr(reg)} · ${total}산 · 다같이 ${g.allClimbed}/${total} · 팀완성도 ${pct}%">
        ${crown}
        <div class="rname">${escapeHtml(reg)}</div>
        ${sub}
        <div class="rpct">${pct}%</div>
      </div>`;
  });

  // 선택 지역의 상세 패널
  const detailHtml = renderRegionDetail(state.selectedRegion, groups);

  document.getElementById("kmap").innerHTML = `
    <h3>🗺️ 지역별 진행도 <span class="sub" style="font-weight:400;margin-left:8px">타일을 클릭하면 그 지역 산 목록 · 색 진할수록 팀 완성도 ↑ · 👑 = 다같이 간 비율 1위</span></h3>
    <div class="kmap-body">
      <div>
        <div class="kmap-grid">${tiles}</div>
        <div class="kmap-legend">
          0%
          <span class="swatch">
            <span style="background:#f4f6f3"></span>
            <span style="background:#dceadf"></span>
            <span style="background:#b6d8c0"></span>
            <span style="background:#7fb78c"></span>
            <span style="background:#2f6a48"></span>
          </span>
          100%
        </div>
      </div>
      <div class="kmap-detail">${detailHtml}</div>
    </div>
  `;

  // 타일 클릭 → 지역 선택
  document.querySelectorAll("#kmap .ktile").forEach(el => {
    el.addEventListener("click", () => {
      state.selectedRegion = el.dataset.r;
      renderMap();
    });
  });
}

function renderRegionDetail(reg, groups) {
  if (!reg) {
    return '<div class="kmd-empty">아직 데이터가 없어요.</div>';
  }
  const g = groups.get(reg);
  if (!g || g.mountains.length === 0) {
    return `<h4>${escapeHtml(reg)} <span class="pill">0산</span></h4>
            <div class="kmd-empty">이 지역에는 등록된 산이 없어요.</div>`;
  }
  // 원래 인덱스(색깔)
  const origIdx = new Map(state.users.map((u, i) => [u.user_id, i]));

  // 정렬: 다같이 간 산 먼저, 그 다음 인증인원 많은 순, 산이름순
  const sorted = g.mountains.slice().sort((a, b) => {
    const ca = climberIds(a.mountain_id).length;
    const cb = climberIds(b.mountain_id).length;
    if (cb !== ca) return cb - ca;
    return (a.mountain_name || "").localeCompare(b.mountain_name || "");
  });

  const rows = sorted.map(m => {
    const ids = climberIds(m.mountain_id);
    const went = state.users.filter(u => ids.includes(u.user_id));
    const notWent = state.users.filter(u => !ids.includes(u.user_id));
    const wentChips = went.map(u => {
      const i = origIdx.get(u.user_id);
      return `<span class="kmd-mem" style="background:${userColor(i)}">✓ ${escapeHtml(u.user_name)}</span>`;
    }).join("");
    const noChips = notWent.map(u =>
      `<span class="kmd-mem no">${escapeHtml(u.user_name)}</span>`
    ).join("");
    const allDone = state.users.length > 0 && went.length === state.users.length;
    return `
      <div class="kmd-row">
        <div class="kmd-name">${allDone ? '<span style="color:#ec4899">♥ </span>' : ''}${escapeHtml(m.mountain_name)}
          <small>${escapeHtml(m.spot || "")} ${m.height ? "· " + m.height + "m" : ""}</small>
        </div>
        <div class="kmd-mems">${wentChips}${noChips || (state.users.length === 0 ? '<span class="kmd-empty">멤버 없음</span>' : '')}</div>
      </div>`;
  }).join("");

  const total = g.mountains.length;
  return `<h4>${escapeHtml(reg)} <span class="pill">${total}산 · 다같이 ${g.allClimbed}/${total}</span></h4>${rows}`;
}

// ============================================================================
// 퀵 로그: 누구나 자기 이름 + 산 + 날짜 등록
// ============================================================================
const LS_LASTUSER = "bac100_lastUser";

function renderQuickLog() {
  const u = document.getElementById("qlog-user");
  const m = document.getElementById("qlog-mountain");
  const list = document.getElementById("qlog-mountain-list");
  const date = document.getElementById("qlog-date");

  const lastUid = localStorage.getItem(LS_LASTUSER);
  u.innerHTML = '<option value="">이름 선택…</option>' + state.users.map(usr =>
    `<option value="${usr.user_id}" ${String(usr.user_id) === lastUid ? "selected" : ""}>${escapeHtml(usr.user_name)}</option>`
  ).join("");

  list.innerHTML = state.mountains.map(mt =>
    `<option value="${escapeAttr(mt.mountain_name)} (${escapeAttr(mt.region)})">`
  ).join("");

  if (!date.value) date.value = ymd(new Date());
}

document.addEventListener("change", e => {
  if (e.target && e.target.id === "qlog-user") {
    if (e.target.value) localStorage.setItem(LS_LASTUSER, e.target.value);
  }
});

document.addEventListener("click", async e => {
  if (e.target && e.target.id === "qlog-add") {
    const btn = e.target;
    const uidStr = document.getElementById("qlog-user").value;
    const mtnText = document.getElementById("qlog-mountain").value.trim();
    const date = document.getElementById("qlog-date").value;
    if (!uidStr) { alert("이름을 골라주세요"); return; }
    if (!mtnText) { alert("산을 골라주세요"); return; }
    if (!date) { alert("날짜를 골라주세요"); return; }

    // 산 매칭: 1) 정확 일치 → 2) "이름 (지역)" 형식 → 3) 부분 일치
    const txt = mtnText.trim();
    let mtn = state.mountains.find(mm => mm.mountain_name === txt);
    if (!mtn) {
      const m1 = txt.match(/^(.+?)\s+\(([^()]+)\)\s*$/);
      if (m1) {
        const [, n, r] = m1;
        mtn = state.mountains.find(mm => mm.mountain_name === n && mm.region === r);
      }
    }
    if (!mtn) {
      const partial = state.mountains.filter(mm => mm.mountain_name.includes(txt));
      if (partial.length === 1) mtn = partial[0];
    }
    if (!mtn) {
      alert(`'${txt}'에 맞는 산을 찾지 못했어요. 자동완성 목록에서 골라주세요.`);
      return;
    }

    const uid = +uidStr;
    const key = mtn.mountain_id + ":" + uid;
    const existing = state.checks.get(key);
    const u = state.users.find(x => x.user_id === uid);

    if (climbedRow(existing)) {
      if (!confirm(`${u.user_name}는 이미 ${mtn.mountain_name} 인증 기록이 있어요. 날짜를 ${date}로 바꿀까요?`)) return;
    }

    btn.disabled = true; btn.textContent = "저장중…";
    try {
      let row;
      if (climbedRow(existing) && existing.id) {
        // 이미 인증된 산 → 날짜만 수정
        const rows = await Q.updateClimbedAt(existing.id, date);
        row = Array.isArray(rows) ? rows[0] : rows;
        flash(`✓ ${mtn.mountain_name} 날짜 변경됨`);
      } else if (wishRow(existing) && existing.id) {
        // 위시리스트에 있던 산 → 인증으로 전환
        const rows = await Q.completeWish(existing.id, date);
        row = Array.isArray(rows) ? rows[0] : rows;
        flash(`🎉 ${mtn.mountain_name} 위시리스트 → 인증 완료!`);
      } else {
        // 새 인증 등록
        const rows = await Q.addCheck(mtn.mountain_id, uid, date);
        row = Array.isArray(rows) ? rows[0] : rows;
        flash(`✓ ${mtn.mountain_name} 등록됨`);
      }
      state.checks.set(key, row);
      document.getElementById("qlog-mountain").value = "";
      renderAll();
    } catch (err) {
      alert("저장 실패: " + err.message);
    } finally {
      btn.disabled = false; btn.textContent = "+ 인증 등록";
    }
  }
});

function flash(msg) {
  let t = document.getElementById("__toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "__toast";
    t.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1f2a25;color:white;padding:10px 18px;border-radius:99px;font-size:13px;box-shadow:0 8px 20px rgba(0,0,0,.2);z-index:100;transition:opacity .3s;";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.opacity = "1";
  clearTimeout(t._h);
  t._h = setTimeout(() => { t.style.opacity = "0"; }, 1800);
}

// ============================================================================
// 편집: 체크박스 토글 → Supabase 동기화
// ============================================================================
async function onToggleCheck(e) {
  if (!state.edit) return;
  const el = e.currentTarget;
  const mid = +el.dataset.mid;
  const uid = +el.dataset.uid;
  const key = mid + ":" + uid;
  const existing = state.checks.get(key);
  const wasClimbed = climbedRow(existing);

  el.classList.add("busy");
  try {
    if (wasClimbed) {
      // 인증 해제 → row 삭제
      await Q.removeCheck(mid, uid);
      state.checks.delete(key);
    } else if (existing && wishRow(existing) && existing.id) {
      // 위시리스트에 있던 산 → 인증으로 전환 (status: 0 → 1)
      const rows = await Q.completeWish(existing.id);
      const row = Array.isArray(rows) ? rows[0] : rows;
      state.checks.set(key, row);
    } else {
      // 새로 인증 추가
      const rows = await Q.addCheck(mid, uid);
      const row = Array.isArray(rows) ? rows[0] : rows;
      state.checks.set(key, row);
    }
    renderAll();
  } catch (err) {
    alert("저장 실패: " + err.message + "\n\nRLS 정책 또는 네트워크 문제일 수 있어요.");
  } finally {
    el.classList.remove("busy");
  }
}

// ============================================================================
// 멤버 관리 모달
// ============================================================================
// 관리자 권한 설정 (나중에 실제 로그인 로직과 연결하세요)
function openManage() {
  const body = document.getElementById("modal-body");
  body.innerHTML = `
    <div>
      <div class="sub" style="margin-bottom:6px">멤버 (${state.users.length}명)</div>
      <div style="background:#fff4f4; color:#d32f2f; padding:8px; border-radius:4px; font-size:12px; margin-bottom:10px; border:1px solid #f8d7da;">
        ⚠️ 멤버 관리는 관리자에게 문의하세요.
      </div>
      <div class="userlist" id="userlist"></div>
    </div>
  `;
  renderUserList();
  document.getElementById("modal-title").textContent = "멤버/관리";
  document.getElementById("modal").classList.add("open");
}

function renderUserList() {
  const host = document.getElementById("userlist");
  host.innerHTML = state.users.map((u, i) => `
    <span class="userchip">
      <span style="width:8px;height:8px;background:${userColor(i)};border-radius:50%"></span>
      <span>${escapeHtml(u.user_name)}</span>
    </span>
  `).join("");
}

// ============================================================================
// 이벤트 바인딩
// ============================================================================
document.getElementById("f-region").addEventListener("change", e => { state.filters.region = e.target.value; renderTable(); });
document.getElementById("f-status").addEventListener("change", e => { state.filters.status = e.target.value; renderTable(); });
document.getElementById("f-member").addEventListener("change", e => { state.filters.member = e.target.value; renderTable(); });
document.getElementById("f-member-state").addEventListener("change", e => { state.filters.memberState = e.target.value; renderTable(); });
document.getElementById("f-search").addEventListener("input", e => { state.filters.search = e.target.value; renderTable(); });

document.getElementById("btn-edit").addEventListener("click", () => { state.edit = !state.edit; renderAll(); });
document.getElementById("btn-refresh").addEventListener("click", loadAll);
document.getElementById("btn-manage").addEventListener("click", openManage);
document.getElementById("modal-close").addEventListener("click", () => document.getElementById("modal").classList.remove("open"));
document.getElementById("modal").addEventListener("click", (e) => { if (e.target.id === "modal") document.getElementById("modal").classList.remove("open"); });

// ============================================================================
// 유틸
// ============================================================================
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
}
function escapeAttr(s) { return escapeHtml(s); }
function short(s) { s = String(s||""); return s.length > 5 ? s.slice(0, 5) + "…" : s; }

// 시작
loadAll();
