// 인증 탭: 100산 목록 표/카드, 필터, 편집모드 토글
import { Q } from "../api.js";
import { climbedRow, climberIds, isWish, rerender, state, userColor, wishRow } from "../state.js";
import { uiError } from "../ui.js";
import { escapeAttr, escapeHtml, short } from "../utils.js";

export function renderTable() {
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

  // 지역 필터 옵션 (산 개수 표시)
  const sel = document.getElementById("f-region");
  const regionCount = new Map();
  state.mountains.forEach(m => regionCount.set(m.region, (regionCount.get(m.region) || 0) + 1));
  const regions = Array.from(regionCount.keys()).filter(Boolean).sort((a, b) => a.localeCompare(b, "ko"));
  sel.innerHTML = '<option value="">전체 지역</option>' +
    regions.map(r => `<option value="${escapeAttr(r)}">${escapeHtml(r)} (${regionCount.get(r)})</option>`).join("");
  sel.value = state.filters.region;

  // 멤버 필터: "지은이 안 간 산 / 간 산"을 한 칸에서 고름 (값 = "uid:not" | "uid:went")
  const ms = document.getElementById("f-member");
  ms.innerHTML = '<option value="">전체 멤버</option>' + state.users.map(u => {
    const n = escapeHtml(u.user_name);
    return `<optgroup label="${escapeAttr(u.user_name)}">
      <option value="${u.user_id}:not">${n} — 안 간 산</option>
      <option value="${u.user_id}:went">${n} — 간 산</option>
    </optgroup>`;
  }).join("");
  ms.value = state.filters.member ? `${state.filters.member}:${state.filters.memberState}` : "";
  if (ms.selectedIndex < 0) { ms.value = ""; state.filters.member = ""; } // 없는 멤버면 해제

  document.getElementById("f-status").value = state.filters.status;
  syncFilterUi();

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

  const total = state.mountains.length;
  document.getElementById("f-count").innerHTML = shown === total
    ? `전체 <b>${total}</b>산`
    : `<b>${shown}</b> / ${total}산`;

  tb.querySelectorAll(".ck").forEach(el => el.addEventListener("click", onToggleCheck));
  if (cardHost) cardHost.querySelectorAll(".mck").forEach(el => el.addEventListener("click", onToggleCheck));
}

export function passFilter(m) {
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

// ============================================================================
// 편집: 체크박스 토글 → Supabase 동기화
// ============================================================================
export async function onToggleCheck(e) {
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
    rerender();
  } catch (err) {
    uiError("저장하지 못했어요", err);
  } finally {
    el.classList.remove("busy");
  }
}

// 적용 중인 필터 강조 + 초기화 버튼 표시
function syncFilterUi() {
  const f = state.filters;
  const on = { "f-region": !!f.region, "f-status": !!f.status, "f-member": !!f.member, "f-search": !!f.search.trim() };
  Object.entries(on).forEach(([id, active]) => document.getElementById(id).classList.toggle("active", active));
  document.getElementById("f-reset").hidden = !Object.values(on).some(Boolean);
}

document.getElementById("f-region").addEventListener("change", e => { state.filters.region = e.target.value; renderTable(); });
document.getElementById("f-status").addEventListener("change", e => { state.filters.status = e.target.value; renderTable(); });
document.getElementById("f-member").addEventListener("change", e => {
  const [uid = "", mode = "not"] = e.target.value.split(":");
  state.filters.member = uid;
  state.filters.memberState = mode;
  renderTable();
});
document.getElementById("f-search").addEventListener("input", e => { state.filters.search = e.target.value.trim(); renderTable(); });
document.getElementById("f-reset").addEventListener("click", () => {
  Object.assign(state.filters, { region: "", status: "", member: "", memberState: "not", search: "" });
  document.getElementById("f-search").value = "";
  renderTable();
});

document.getElementById("btn-edit").addEventListener("click", () => { state.edit = !state.edit; rerender(); });
