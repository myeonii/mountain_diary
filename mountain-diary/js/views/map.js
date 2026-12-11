// 현황 탭: 지역별 진행도
//   팀 진행  — 지역마다 산 1개 = 칸 1개. 칸 수가 곧 지역 규모, 진하기 = 다녀온 멤버 수
//   멤버별   — 지역 × 멤버 표. 칸마다 "간 산 / 지역 산 수"
//   어느 쪽이든 지역을 누르면 오른쪽에 그 지역 산 목록 (모바일은 그 줄 아래로 펼침)
import { climberIds, regionGroup, state, userColor } from "../state.js";
import { escapeAttr, escapeHtml } from "../utils.js";

// 0명 → 0, 전원 → 4, 그 사이는 1~3 (멤버 수가 달라져도 5단계 유지)
function level(cnt, n) {
  if (cnt <= 0 || n <= 0) return 0;
  if (cnt >= n) return 4;
  return 1 + Math.floor((cnt - 1) * 3 / Math.max(n - 1, 1));
}
// 비율 → 0~4 (멤버별 표의 칸 진하기)
function ratioLevel(r) {
  if (r <= 0) return 0;
  if (r < 0.25) return 1;
  if (r < 0.5) return 2;
  if (r < 0.75) return 3;
  return 4;
}

// 지역별 집계: 산이 있는 지역만, 산 많은 순
function buildRegions() {
  const map = new Map();
  state.mountains.forEach(m => {
    const reg = regionGroup((m.region || "").trim()) || "기타";
    if (!map.has(reg)) map.set(reg, { name: reg, mountains: [] });
    map.get(reg).mountains.push({ m, ids: climberIds(m.mountain_id) });
  });
  const n = state.users.length;
  const regions = [...map.values()].map(g => {
    g.mountains.sort((a, b) => b.ids.length - a.ids.length ||
      (a.m.mountain_name || "").localeCompare(b.m.mountain_name || "", "ko"));
    g.allClimbed = n ? g.mountains.filter(x => x.ids.length === n).length : 0;
    g.none = g.mountains.filter(x => x.ids.length === 0).length;
    g.byUser = new Map(state.users.map(u => [u.user_id, g.mountains.filter(x => x.ids.includes(u.user_id)).length]));
    return g;
  });
  regions.sort((a, b) => b.mountains.length - a.mountains.length || a.name.localeCompare(b.name, "ko"));
  return regions;
}

export function renderMap() {
  const regions = buildRegions();
  const n = state.users.length;
  if (!state.mapMode) state.mapMode = "team";
  if (!state.selectedRegion || !regions.some(r => r.name === state.selectedRegion)) {
    state.selectedRegion = regions[0] ? regions[0].name : null;
  }
  const sel = state.selectedRegion;
  const maxCount = Math.max(1, ...regions.map(r => r.mountains.length));

  let body;
  if (state.mapMode === "team") {
    // ---- 팀 진행: 산 1개 = 칸 1개 ----
    const rows = regions.map(g => {
      // 칸은 그림만 (산 이름은 지역을 누르면 나오는 목록에서)
      const cells = g.mountains.map(({ ids }) => `<span class="rcell l${level(ids.length, n)}"></span>`).join("");
      const tot = g.mountains.length;
      return `<button class="rrow${g.name === sel ? " active" : ""}" data-r="${escapeAttr(g.name)}"
          aria-label="${escapeAttr(`${g.name} ${tot}산, 다 같이 간 산 ${g.allClimbed}, 아무도 안 간 산 ${g.none}`)}">
        <span class="rname">${escapeHtml(g.name)}<small>${tot}산</small></span>
        <span class="rcells" style="grid-template-columns:repeat(${maxCount}, minmax(0, 1fr))">${cells}</span>
        <span class="rsum"><b>${g.allClimbed}</b>/${tot}</span>
      </button>`;
    }).join("");
    const steps = [0, 1, 2, 3, 4];
    const stepLabel = lv => n === 4 ? (lv === 4 ? "♥ 4명" : `${lv}명`)
      : lv === 0 ? "0명" : lv === 4 ? `♥ ${n}명` : "";
    body = `
      <div class="rlegend">
        <span>다녀온 멤버 수</span>
        ${steps.map(lv => `<span class="rl"><span class="rcell l${lv}"></span>${stepLabel(lv)}</span>`).join("")}
        <span class="rlegend-right">오른쪽 숫자 = 다 같이 간 산</span>
      </div>
      <div class="rrows" id="kmap-rows">${rows}</div>`;
  } else {
    // ---- 멤버별: 지역 × 멤버 표 ----
    const head = state.users.map((u, i) =>
      `<th><span class="dot" style="background:${userColor(i)}"></span>${escapeHtml(u.user_name)}</th>`).join("");
    const rows = regions.map(g => {
      const tot = g.mountains.length;
      const best = Math.max(0, ...g.byUser.values());
      const cells = state.users.map(u => {
        const c = g.byUser.get(u.user_id);
        const lv = ratioLevel(c / tot);
        const top = c > 0 && c === best ? " best" : "";
        return `<td class="mc l${lv}${top}">${c}<small>/${tot}</small></td>`;
      }).join("");
      return `<tr class="${g.name === sel ? "active" : ""}" data-r="${escapeAttr(g.name)}">
        <th scope="row">${escapeHtml(g.name)}<small>${tot}산</small></th>
        ${cells}
        <td class="mc together${g.allClimbed ? "" : " zero"}">${g.allClimbed ? `♥ ${g.allClimbed}` : "·"}</td>
      </tr>`;
    }).join("");
    body = `
      <div class="rlegend">
        <span>칸 = 그 멤버가 지역에서 간 산 / 지역 산 수 · 진할수록 많이 감 · <b>굵게</b> = 그 지역 1등</span>
      </div>
      <div class="mtable-wrap" id="kmap-rows">
        <table class="mtable">
          <thead><tr><th>지역</th>${head}<th>다같이</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  const detailHtml = renderRegionDetail(regions.find(r => r.name === sel));

  document.getElementById("kmap").innerHTML = `
    <h3>🗺️ 지역별 진행도
      <span class="seg" role="tablist">
        <button role="tab" data-mode="team" aria-selected="${state.mapMode === "team"}">팀 진행</button>
        <button role="tab" data-mode="member" aria-selected="${state.mapMode === "member"}">멤버별</button>
      </span>
    </h3>
    <div class="kmap-body">
      <div class="kmap-main">${body}</div>
      <div class="kmap-detail">${detailHtml}</div>
    </div>
  `;

  const root = document.getElementById("kmap");
  root.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => {
    state.mapMode = b.dataset.mode;
    renderMap();
  }));
  // 데스크톱: 지역 선택 → 오른쪽 상세만 바꿈 (전체를 다시 그리지 않아 탭한 칸의 툴팁 유지)
  // 모바일: 지역을 누르면 그 줄 바로 아래로 산 목록이 펼쳐지고, 다시 누르면 접힘
  const findRegion = name => regions.find(r => r.name === name);
  root.querySelectorAll("[data-r]").forEach(el => el.addEventListener("click", () => {
    const name = el.dataset.r;
    if (MQ.matches) {
      state.openRegion = state.openRegion === name ? null : name;
      syncAccordion(root, findRegion);
      return;
    }
    if (state.selectedRegion === name) return;
    state.selectedRegion = name;
    root.querySelectorAll("[data-r]").forEach(x => x.classList.toggle("active", x === el));
    const detail = root.querySelector(".kmap-detail");
    detail.innerHTML = renderRegionDetail(findRegion(name));
    detail.scrollTop = 0;
  }));
  if (MQ.matches) syncAccordion(root, findRegion);
  if (!mqBound) {
    mqBound = true;
    MQ.addEventListener("change", () => renderMap());
  }
}

const MQ = window.matchMedia("(max-width: 900px)");
let mqBound = false;

// 모바일 펼치기: 열린 지역 줄 아래에 목록 삽입 (하나만 열림)
function syncAccordion(root, findRegion) {
  root.querySelectorAll(".racc-wrap").forEach(x => x.remove());
  const open = state.openRegion;
  root.querySelectorAll("[data-r]").forEach(x => {
    const on = x.dataset.r === open;
    x.classList.toggle("open", on);
    x.classList.toggle("active", on);
    x.setAttribute("aria-expanded", String(on));
  });
  const g = open && findRegion(open);
  if (!g) { state.openRegion = null; return; }
  const el = root.querySelector(`[data-r="${CSS.escape(open)}"]`);
  if (!el) return;
  let wrap;
  if (el.tagName === "TR") {
    wrap = document.createElement("tr");
    wrap.className = "racc-wrap";
    wrap.innerHTML = `<td colspan="${state.users.length + 2}">${renderAccordion(g)}</td>`;
  } else {
    wrap = document.createElement("div");
    wrap.className = "racc-wrap";
    wrap.innerHTML = renderAccordion(g);
  }
  el.after(wrap);
}

// 산 하나 = 한 줄: ♥ · 이름 · 높이 · 멤버 이름 칩(간 사람만 색칠)
function renderAccordion(g) {
  const n = state.users.length;
  const rows = g.mountains.map(({ m, ids }) => {
    const all = n > 0 && ids.length === n;
    const chips = state.users.map((u, i) => {
      const went = ids.includes(u.user_id);
      return `<span class="rac-chip${went ? "" : " no"}"${went ? ` style="background:${userColor(i)}"` : ""}
        title="${escapeAttr(`${u.user_name} ${went ? "다녀옴" : "아직"}`)}">${escapeHtml(u.user_name)}</span>`;
    }).join("");
    return `<li class="rac-row">
      <span class="rac-heart">${all ? "♥" : ""}</span>
      <span class="rac-name">${escapeHtml(m.mountain_name)}</span>
      <span class="rac-h">${m.height ? m.height + "m" : ""}</span>
      <span class="rac-chips">${chips}</span>
    </li>`;
  }).join("");
  return `<div class="racc">
    <div class="racc-head">${escapeHtml(g.name)} ${g.mountains.length}산 · 다같이 ${g.allClimbed} · 아무도 ${g.none}</div>
    <ul>${rows}</ul>
  </div>`;
}

function renderRegionDetail(g) {
  if (!g) return '<div class="kmd-empty">아직 데이터가 없어요.</div>';
  const origIdx = new Map(state.users.map((u, i) => [u.user_id, i]));
  const n = state.users.length;
  const rows = g.mountains.map(({ m, ids }) => {
    const went = state.users.filter(u => ids.includes(u.user_id));
    const notWent = state.users.filter(u => !ids.includes(u.user_id));
    const wentChips = went.map(u =>
      `<span class="kmd-mem" style="background:${userColor(origIdx.get(u.user_id))}">✓ ${escapeHtml(u.user_name)}</span>`).join("");
    const noChips = notWent.map(u => `<span class="kmd-mem no">${escapeHtml(u.user_name)}</span>`).join("");
    const allDone = n > 0 && went.length === n;
    return `
      <div class="kmd-row">
        <div class="kmd-name">${allDone ? '<span style="color:#ec4899">♥ </span>' : ''}${escapeHtml(m.mountain_name)}
          <small>${escapeHtml(m.spot || "")} ${m.height ? "· " + m.height + "m" : ""}</small>
        </div>
        <div class="kmd-mems">${wentChips}${noChips || (n === 0 ? '<span class="kmd-empty">멤버 없음</span>' : '')}</div>
      </div>`;
  }).join("");
  const tot = g.mountains.length;
  return `<h4>${escapeHtml(g.name)} <span class="pill">${tot}산 · 다같이 ${g.allClimbed} · 아무도 ${g.none}</span></h4>${rows}`;
}
