// 현황 탭: 지역별 진행도 타일 지도
import { climberIds, regionGroup, state, userColor } from "../state.js";
import { escapeAttr, escapeHtml } from "../utils.js";

// ============================================================================
// 지역별 지도 (한국 컨셉 타일)
// ============================================================================
// 그리드 좌표 (row, col, rowSpan, colSpan) — 4컬럼 × 5행, 한국 모양 컨셉
export const REGION_LAYOUT = {
  "인천": [1, 1], "서울": [1, 2], "경기": [1, 3], "강원": [1, 4],
  "충남": [2, 1], "충북": [2, 2], "경북": [2, 3], "울산": [2, 4],
  "전북": [3, 1], "광주": [3, 2], "대구": [3, 3], "부산": [3, 4],
  "전남": [4, 1, 1, 2], "경남": [4, 3, 1, 2],
  "제주": [5, 1, 1, 4],
};
export const REGION_ALIAS = {
  "전남/광주": "전남",
  "경북 대구": "대구",
};

export function renderMap() {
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

export function renderRegionDetail(reg, groups) {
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
