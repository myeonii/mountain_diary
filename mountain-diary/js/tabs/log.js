// 인증 탭: 인증 등록 폼, 내 인증 기록
import { Q, api } from "../api.js";
import { LS_LASTUSER, climbedRow, rerender, state, userColor, wishRow } from "../state.js";
import { renderWishList } from "./wish.js";
import { flash, invalid, uiConfirm, uiError } from "../ui.js";
import { escapeAttr, escapeHtml, ymd } from "../utils.js";

// ============================================================================
// 내 인증 기록 (인증 탭)
// ============================================================================
// 한 번에 보여줄 개수: 10개씩, 더보기 누르면 10개 더 (멤버 필터 바꾸면 처음부터)
const LOG_PAGE = 10;
let logLimit = LOG_PAGE;

export function renderLogList() {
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
  // 한 줄 = [월.일] [멤버] [산 이름 · 지역·높이] [✕]. 연도는 바뀔 때만 구분선으로
  let prevYear = null;
  const rest = all.length - logLimit;
  rowsEl.innerHTML = all.slice(0, logLimit).map(c => {
    const m = state.mountains.find(mm => mm.mountain_id === c.mountain_id);
    const u = userById.get(c.user_id);
    const i = userIdx.get(c.user_id) ?? 0;
    const [y, mo, d] = (c.climbed_at || "").split("-");
    const year = y || "날짜 없음";
    const divider = year !== prevYear ? `<div class="lyear">${escapeHtml(year)}</div>` : "";
    prevYear = year;
    const md = mo && d ? `${mo}.${d}` : "—";
    const meta = m ? [m.region, m.height ? m.height + "m" : ""].filter(Boolean).join("·") : "";
    const name = m ? m.mountain_name : "?";
    return `${divider}<div class="lrow" data-id="${c.id || ''}" data-mid="${c.mountain_id}" data-uid="${c.user_id}">
      <span class="ldt" title="${escapeAttr(c.climbed_at || "")}">${md}</span>
      <span class="luser" style="background:${userColor(i)}">${u ? escapeHtml(u.user_name) : '?'}</span>
      <span class="lname"><b>${escapeHtml(name)}</b><small>${escapeHtml(meta)}</small></span>
      <button class="ldel" aria-label="${escapeAttr(`${u ? u.user_name : '?'} ${name} 인증 삭제`)}" title="삭제">✕</button>
    </div>`;
  }).join("") + (rest > 0 ? `<button type="button" class="feed-more" id="log-more">+ 더보기 (${rest})</button>` : "");

  const more = document.getElementById("log-more");
  if (more) more.addEventListener("click", () => { logLimit += LOG_PAGE; renderLogList(); });

  rowsEl.querySelectorAll(".ldel").forEach(btn => {
    btn.addEventListener("click", async e => {
      const row = btn.closest(".lrow");
      const mid = +row.dataset.mid;
      const uid = +row.dataset.uid;
      const id = row.dataset.id;
      const m = state.mountains.find(mm => mm.mountain_id === mid);
      const u = state.users.find(uu => uu.user_id === uid);
      const ok = await uiConfirm("인증 삭제",
        `${u ? u.user_name : '?'}님의 ${m ? m.mountain_name : '?'} 인증을 지울까요?\n지운 기록은 되돌릴 수 없어요.`, "삭제", true);
      if (!ok) return;
      btn.disabled = true; btn.textContent = "…";
      try {
        // id가 있으면 그 행만, 없으면 (mountain_id, user_id) 조합으로
        if (id) {
          await api(`/mountain_check?id=eq.${id}`, { method: "DELETE", headers: { "Prefer": "return=minimal" } });
        } else {
          await Q.removeCheck(mid, uid);
        }
        state.checks.delete(mid + ":" + uid);
        rerender();
        flash("✓ 삭제됨");
      } catch (err) {
        uiError("삭제하지 못했어요", err);
        btn.disabled = false; btn.textContent = "✕";
      }
    });
  });
}

// 필터 드롭다운 변경 시 다시 렌더
document.addEventListener("change", e => {
  if (e.target && e.target.id === "log-filter-user") {
    logLimit = LOG_PAGE;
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
// 퀵 로그: 누구나 자기 이름 + 산 + 날짜 등록
// ============================================================================

export function renderQuickLog() {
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
    if (!uidStr) return invalid("이름을 골라주세요", "qlog-user");
    if (!mtnText) return invalid("산을 골라주세요", "qlog-mountain");
    if (!date) return invalid("날짜를 골라주세요", "qlog-date");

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
      return invalid(`'${txt}'에 맞는 산을 찾지 못했어요. 자동완성 목록에서 골라주세요.`, "qlog-mountain");
    }

    const uid = +uidStr;
    const key = mtn.mountain_id + ":" + uid;
    const existing = state.checks.get(key);
    const u = state.users.find(x => x.user_id === uid);

    if (climbedRow(existing)) {
      const ok = await uiConfirm("이미 인증한 산이에요",
        `${u.user_name}님은 ${mtn.mountain_name} 인증 기록이 있어요 (${existing.climbed_at || '날짜 없음'}).
날짜를 ${date}로 바꿀까요?`, "날짜 바꾸기");
      if (!ok) return;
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
      rerender();
    } catch (err) {
      uiError("인증을 저장하지 못했어요", err);
    } finally {
      btn.disabled = false; btn.textContent = "+ 인증 등록";
    }
  }
});
