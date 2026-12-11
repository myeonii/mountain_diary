// 위시 탭: 위시 등록, 위시리스트, 다같이 가고싶은 산
import { Q } from "../api.js";
import { LS_LASTUSER, climbedRow, rerender, state, userColor, wishRow } from "../state.js";
import { flash, invalid, openDialog, uiConfirm, uiError } from "../ui.js";
import { escapeAttr, escapeHtml, todayStr } from "../utils.js";

// ============================================================================
// 위시리스트 (status=0 인 mountain_check 행)
// ============================================================================
export function renderWishTab() {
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
export function dDay(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr); if (isNaN(d)) return null;
  const today = new Date();
  d.setHours(0,0,0,0); today.setHours(0,0,0,0);
  return Math.round((d - today) / 86400000);
}
export function dDayBadge(dateStr) {
  const d = dDay(dateStr);
  if (d === null) return `<span class="dbadge none">언젠가</span>`;
  if (d === 0)   return `<span class="dbadge urgent">🔥 D-day</span>`;
  if (d > 0)     return `<span class="dbadge future">D-${d}</span>`;
  return `<span class="dbadge past">${-d}일 지남</span>`;
}

export function renderWishList() {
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

export async function onWishComplete(e) {
  const btn = e.currentTarget;
  const row = btn.closest(".log-row");
  const cid = row.dataset.cid;
  const mid = +row.dataset.mid;
  const uid = +row.dataset.uid;
  const planned = row.dataset.date || "";
  const m = state.mountains.find(x => x.mountain_id === mid);
  const u = state.users.find(x => x.user_id === uid);
  const today = todayStr();
  // 계획일이 과거면 그날, 아니면 오늘을 기본값으로
  const def = (planned && new Date(planned) <= new Date(today)) ? planned : today;
  const date = await openDialog({
    title: `🎉 ${m ? m.mountain_name : '?'} 다녀왔어요!`,
    message: `${u ? u.user_name : '?'}님이 다녀온 날짜를 골라주세요.`,
    input: { value: def, max: today, required: true },
    okText: "인증으로 전환",
  });
  if (!date) return;
  btn.disabled = true; btn.textContent = "처리중…";
  try {
    const rows = await Q.completeWish(+cid, date);
    const newRow = Array.isArray(rows) ? rows[0] : rows;
    if (newRow && newRow.user_id != null) {
      state.checks.set(newRow.mountain_id + ":" + newRow.user_id, newRow);
    } else {
      // 응답이 비어도 로컬 상태는 갱신 (undefined 저장 방지)
      const existing = state.checks.get(mid + ":" + uid);
      if (existing) { existing.status = 1; existing.climbed_at = date; }
    }
    rerender();
    flash(`🎉 ${m ? m.mountain_name : '?'} 인증 완료!`);
  } catch (err) {
    uiError("인증으로 전환하지 못했어요", err);
    btn.disabled = false; btn.textContent = "✓ 다녀옴";
  }
}

export async function onWishDateChange(e) {
  const btn = e.currentTarget;
  const row = btn.closest(".log-row");
  const cid = row.dataset.cid;
  const mid = +row.dataset.mid;
  const uid = +row.dataset.uid;
  const cur = row.dataset.date || "";
  const m = state.mountains.find(x => x.mountain_id === mid);
  const newDate = await openDialog({
    title: `📅 ${m ? m.mountain_name : '?'} 갈 날짜`,
    message: "날짜를 고르거나, 아직 모르면 '언젠가'를 눌러주세요.",
    input: { value: cur },
    okText: "저장",
    extra: { text: "언젠가", value: "" },
  });
  if (newDate === null) return; // 취소
  const cleaned = newDate.trim() || null;
  if (cleaned === (cur || null)) return; // 변경 없음
  btn.disabled = true;
  try {
    const rows = await Q.updateWishDate(+cid, cleaned);
    const newRow = Array.isArray(rows) ? rows[0] : rows;
    state.checks.set(mid + ":" + uid, newRow);
    rerender();
    flash(cleaned ? `📅 ${cleaned}로 변경됨` : "📅 '언젠가'로 변경됨");
  } catch (err) {
    uiError("날짜를 바꾸지 못했어요", err);
  } finally {
    btn.disabled = false;
  }
}

export async function onWishDelete(e) {
  const btn = e.currentTarget;
  const row = btn.closest(".log-row");
  const mid = +row.dataset.mid;
  const uid = +row.dataset.uid;
  const m = state.mountains.find(x => x.mountain_id === mid);
  const u = state.users.find(x => x.user_id === uid);
  const ok = await uiConfirm("위시 삭제",
    `${u ? u.user_name : '?'}님의 ${m ? m.mountain_name : '?'} 위시를 지울까요?`, "삭제", true);
  if (!ok) return;
  btn.disabled = true; btn.textContent = "지우는중…";
  try {
    await Q.removeWish(mid, uid);
    state.checks.delete(mid + ":" + uid);
    rerender();
    flash("✓ 삭제됨");
  } catch (err) {
    uiError("삭제하지 못했어요", err);
    btn.disabled = false; btn.textContent = "삭제";
  }
}

// 위시 추가 버튼
document.addEventListener("click", async e => {
  if (!e.target || e.target.id !== "wish-add") return;
  const btn = e.target;
  const uidStr = document.getElementById("wish-user").value;
  const mtnText = document.getElementById("wish-mountain").value.trim();
  const plannedDate = document.getElementById("wish-date").value || null;
  if (!uidStr) return invalid("이름을 골라주세요", "wish-user");
  if (!mtnText) return invalid("산을 골라주세요", "wish-mountain");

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
  if (!mtn) return invalid(`'${txt}'에 맞는 산을 찾지 못했어요. 자동완성 목록에서 골라주세요.`, "wish-mountain");

  const uid = +uidStr;
  const u = state.users.find(x => x.user_id === uid);
  const key = mtn.mountain_id + ":" + uid;
  const existing = state.checks.get(key);
  if (climbedRow(existing)) {
    flash(`${u.user_name}님은 이미 ${mtn.mountain_name} 인증한 산이에요!`, "err");
    return;
  }
  if (wishRow(existing)) {
    flash("이미 위시리스트에 있어요.", "err");
    return;
  }

  btn.disabled = true; btn.textContent = "저장중…";
  try {
    const rows = await Q.addWish(mtn.mountain_id, uid, plannedDate);
    const row = Array.isArray(rows) ? rows[0] : rows;
    state.checks.set(key, row);
    document.getElementById("wish-mountain").value = "";
    document.getElementById("wish-date").value = "";
    rerender();
    const dateMsg = plannedDate ? ` (${plannedDate})` : "";
    flash(`🎯 ${mtn.mountain_name} 위시리스트 추가${dateMsg}!`);
  } catch (err) {
    uiError("위시를 저장하지 못했어요", err);
  } finally {
    btn.disabled = false; btn.textContent = "+ 위시리스트 추가";
  }
});
