// 현황 탭: 월별 산행 차트, 최근 인증, 다가오는 일정
import { climbedRow, state, userColor, wishRow } from "../state.js";
import { attachTooltip } from "../ui.js";
import { escapeAttr, escapeHtml } from "../utils.js";

export function renderDashboard() {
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

  // 멤버 칩 = 차트 필터: 누르면 그 멤버만, 다시 누르면 전체
  if (state.chartUser != null && !userById.has(state.chartUser)) state.chartUser = null;
  const chartUser = state.chartUser ?? null;
  const chips = state.users.map((u, i) => {
    const cnt = memberCounts.get(u.user_id) || 0;
    const cls = chartUser === null ? "" : chartUser === u.user_id ? " on" : " off";
    return `<button type="button" class="mchip${cls}" data-uid="${u.user_id}" aria-pressed="${chartUser === u.user_id}"><span class="d" style="background:${userColor(i)}"></span>${escapeHtml(u.user_name)} <b>${cnt}</b></button>`;
  }).join("");
  const chartSet = chartUser === null ? inYear : inYear.filter(c => c.user_id === chartUser);

  // 월별 산행 — 멤버별 누적 막대 (주말 산행이라 날짜 잔디보다 월 단위가 의미 있음)
  const PLOT_H = 140;                                   // 막대 영역 높이(px)
  const byMonth = Array.from({ length: 12 }, () => new Map()); // 월 → (user_id → 인증들)
  chartSet.forEach(c => {
    const mm = byMonth[c.month - 1];
    if (!mm.has(c.user_id)) mm.set(c.user_id, []);
    mm.get(c.user_id).push(c);
  });
  const monthTotals = byMonth.map(mm => [...mm.values()].reduce((a, l) => a + l.length, 0));
  const peak = Math.max(0, ...monthTotals);
  const axisMax = peak <= 4 ? 4 : Math.ceil(peak / 4) * 4;  // 눈금이 정수로 떨어지게
  const hikeDays = new Set(chartSet.map(c => c.climbed_at)).size;
  const isThisYear = sel === today.getFullYear();
  const mtnName = id => { const m = state.mountains.find(mm => mm.mountain_id === id); return m ? m.mountain_name : "?"; };

  const monthCols = byMonth.map((mm, mi) => {
    const t = monthTotals[mi];
    const future = isThisYear && mi > today.getMonth();
    // 색은 멤버를 따라감: 항상 같은 멤버 순서로 아래에서 위로 쌓음
    const present = state.users.filter(u => mm.has(u.user_id));
    const segs = present.map((u, k) => {
      const n = mm.get(u.user_id).length;
      const top = k === present.length - 1 ? " top" : "";
      return `<span class="mseg${top}" style="height:${(n / axisMax * PLOT_H).toFixed(1)}px;background:${userColor(userIdx.get(u.user_id))}"></span>`;
    }).join("");
    const tip = t === 0
      ? `${mi + 1}월\n${future ? "아직 오지 않은 달" : "산행 없음"}`
      : `${mi + 1}월 · ${t}건\n` + present.map(u =>
          `· ${u.user_name} ${mm.get(u.user_id).length}건: ${mm.get(u.user_id).map(c => mtnName(c.mountain_id)).join(", ")}`).join("\n");
    return `<div class="mcol${future ? " future" : ""}${t === peak && peak > 0 ? " peak" : ""}" tabindex="0"
        data-tip="${escapeAttr(tip).replace(/\n/g, "&#10;")}" aria-label="${escapeAttr(tip.replace(/\n/g, ", "))}">
      <div class="mbar">${segs}<span class="mtotal">${t || ""}</span></div>
      <span class="mlabel">${mi + 1}<small>월</small></span>
    </div>`;
  }).join("");

  const peakMonths = monthTotals.map((t, i) => t === peak && peak > 0 ? `${i + 1}월` : null).filter(Boolean);
  const who = chartUser === null ? "" : `<b>${escapeHtml(userById.get(chartUser).user_name)}</b> · `;
  const summary = chartSet.length === 0
    ? `${who}${sel}년에는 아직 인증이 없어요`
    : who + `산행한 날 <b>${hikeDays}</b>일 · 가장 많이 간 달 <b>${peakMonths.join(", ")}</b> (${peak}건)`;

  const chartBlock = `
    <div class="mchart-sum">${summary}</div>
    <div class="mchart" style="--plot-h:${PLOT_H}px">
      <div class="mgrid" aria-hidden="true">
        <span style="bottom:${PLOT_H}px"><i>${axisMax}</i></span>
        <span style="bottom:${PLOT_H / 2}px"><i>${axisMax / 2}</i></span>
        <span style="bottom:0"><i>0</i></span>
      </div>
      <div class="mcols">${monthCols}</div>
    </div>`;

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

  // 최근 인증 피드 — 같은 날짜 묶기, 최근 30건. 처음엔 5줄, 더보기 누르면 나머지 (스크롤)
  const FEED_SHOW = 5;
  const recent = dated.slice().sort((a,b) => b.dt - a.dt).slice(0, 30);
  const dateOrder = [];
  const dateGroups = new Map();
  recent.forEach(c => {
    if (!dateGroups.has(c.climbed_at)) { dateGroups.set(c.climbed_at, []); dateOrder.push(c.climbed_at); }
    dateGroups.get(c.climbed_at).push(c);
  });
  const feedHtml = dateOrder.length === 0
    ? '<div class="empty">아직 등록된 인증이 없어요.</div>'
    : dateOrder.map((date, idx) => {
      const extra = idx >= FEED_SHOW ? " extra" : "";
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
        return `<div class="row${extra}">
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
      return `<div class="row row-together${extra}">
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
          <div class="total">${total}<small>건<span class="total-y"> (${sel}년)</span></small></div>
          <div class="chips">${chips || '<span class="empty">멤버 없음</span>'}</div>
        </div>
        ${chartBlock}
      </div>
      <div>
        <div class="sub" style="font-weight:600;color:var(--ink);margin-bottom:6px">🕒 최근 인증</div>
        <div class="feed" id="feed">${feedHtml}</div>
        ${dateOrder.length > FEED_SHOW ? `<button class="feed-more" id="feed-more">+ 더보기</button>` : ""}
      </div>
    </div>
  `;

  // 멤버 칩 → 차트 필터
  document.querySelectorAll("#dash .mchip[data-uid]").forEach(b => {
    b.addEventListener("click", () => {
      const uid = +b.dataset.uid;
      state.chartUser = state.chartUser === uid ? null : uid;
      renderDashboard();
    });
  });

  // 연도 버튼 이벤트
  document.querySelectorAll("#dash .ybtn").forEach(b => {
    b.addEventListener("click", () => {
      state.selectedYear = +b.dataset.y;
      renderDashboard();
    });
  });

  attachTooltip(document.querySelector("#dash .mcols"), ".mcol");

  // 최근 인증 더보기 / 접기
  const moreBtn = document.getElementById("feed-more");
  if (moreBtn) moreBtn.addEventListener("click", () => {
    const feed = document.getElementById("feed");
    // 펼쳐도 높이는 5줄 그대로, 나머지는 스크롤로
    if (!feed.classList.contains("open")) feed.style.maxHeight = feed.offsetHeight + "px";
    const open = feed.classList.toggle("open");
    if (!open) { feed.style.maxHeight = ""; feed.scrollTop = 0; }
    moreBtn.textContent = open ? "− 접기" : "+ 더보기";
  });
}

export function renderUpcomingHome() {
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
