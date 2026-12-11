// 현황 탭: 인증 활동 히트맵, 최근 인증, 다가오는 일정
import { climbedRow, state, userColor, wishRow } from "../state.js";
import { escapeAttr, escapeHtml, ymd } from "../utils.js";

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
export function getHeatmapTooltip() {
  let tt = document.getElementById("__htip");
  if (!tt) {
    tt = document.createElement("div");
    tt.id = "__htip";
    tt.className = "htooltip";
    document.body.appendChild(tt);
  }
  return tt;
}
export function attachHeatmapTooltip() {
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

export function fitHeatmap() {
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
