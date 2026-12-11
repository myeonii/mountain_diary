// 앱 전역 상태 + 상태 조회 헬퍼 + 다시 그리기 훅
import { COLORS } from "./config.js";

export const state = {
  mountains: [],            // [{mountain_id, region, mountain_name, spot, height, address, note}]
  users: [],                // [{user_id, user_name}]
  checks: new Map(),        // key = `${mountain_id}:${user_id}`
  edit: false,
  filters: { region:"", status:"", member:"", memberState:"not", search:"" },
};

export const LS_LASTUSER = "bac100_lastUser";

export function userColor(idx) { return COLORS[idx % COLORS.length]; }

// status 헬퍼: status===1 → 인증, status===0 → 위시. status 없거나 null인 레거시 row는 climbed_at 있으면 인증으로 간주.
export function climbedRow(c) {
  if (!c) return false;
  if (c.status === 1 || c.status === true) return true;
  if (c.status === 0 || c.status === false) return false;
  return !!c.climbed_at;
}
export function wishRow(c) {
  return !!c && (c.status === 0 || c.status === false);
}

export function isClimbed(mid, uid) { return climbedRow(state.checks.get(mid + ":" + uid)); }
export function isWish(mid, uid)    { return wishRow(state.checks.get(mid + ":" + uid)); }

export function userClimbCount(uid) {
  let n = 0;
  state.checks.forEach((c, k) => { if (k.endsWith(":" + uid) && climbedRow(c)) n++; });
  return n;
}
export function userWishCount(uid) {
  let n = 0;
  state.checks.forEach((c, k) => { if (k.endsWith(":" + uid) && wishRow(c)) n++; });
  return n;
}
export function climberIds(mid) {
  const ids = [];
  state.users.forEach(u => { if (isClimbed(mid, u.user_id)) ids.push(u.user_id); });
  return ids;
}
export function wisherIds(mid) {
  const ids = [];
  state.users.forEach(u => { if (isWish(mid, u.user_id)) ids.push(u.user_id); });
  return ids;
}
export function regionGroup(reg) { return (reg || "").split(/[\/ ]/)[0]; }

// 다시 그리기 훅 — 각 탭은 데이터를 바꾼 뒤 rerender()만 부르면 되고,
// 실제 renderAll 은 main.js 가 등록한다 (탭 모듈 ↔ main 순환 참조 방지).
let renderer = () => {};
export function setRenderer(fn) { renderer = fn; }
export function rerender() { renderer(); }
