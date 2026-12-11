// 현황 탭: 멤버 카드, 상단 통계
import { climberIds, state, userClimbCount, userColor } from "../state.js";
import { escapeHtml } from "../utils.js";

export function renderMembers() {
  const host = document.getElementById("members");
  host.innerHTML = "";
  if (state.users.length === 0) {
    host.innerHTML = `<div class="mcard"><div class="sub">멤버가 없어요. 관리자에게 멤버 추가를 부탁해주세요.</div></div>`;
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

  ranked.forEach((row, rank) => {
    const u = row.u;
    const cnt = row.cnt;
    const pct = total ? Math.round(cnt / total * 100) : 0;
    const i = origIdx.get(u.user_id);
    const c = userColor(i);
    const medal = (rank < 3 && cnt > 0) ? MEDAL[rank] : "";
    const cls = "mcard" + (rank < 3 && cnt > 0 ? " " + RANKCLS[rank] : "");
    const card = document.createElement("div");
    card.className = cls;
    card.innerHTML = `
      ${medal ? `<span class="medal" title="${rank+1}위">${medal}</span>` : ""}
      <div class="name"><span class="dot" style="background:${c}"></span>${escapeHtml(u.user_name)}</div>
      <div class="count">${cnt}<small> / ${total}</small></div>
      <div class="sub">${pct}% 완등 · ${rank+1}위</div>
      <div class="bar"><span style="width:${pct}%; background:${c}"></span></div>
    `;
    host.appendChild(card);
  });
}

// 팀 현황 숫자 (분석 카드 "📊 팀 현황"에서 씀)
export function teamStats() {
  const counts = state.mountains.map(m => climberIds(m.mountain_id).length);
  const total = state.users.length;
  const all = total === 0 ? 0 : counts.filter(n => n === total).length;
  const none = counts.filter(n => n === 0).length;
  const one = counts.filter(n => n === 1).length;
  const sum = counts.reduce((a, b) => a + b, 0);
  const avg = (state.mountains.length === 0 || total === 0) ? 0
    : Math.round(sum / (total * state.mountains.length) * 100);
  return { all, none, one, avg };
}
