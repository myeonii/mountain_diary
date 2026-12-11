// 순수 유틸 함수 (DOM/상태 의존 없음)

export function ymd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
}
export function escapeAttr(s) { return escapeHtml(s); }
export function short(s) { s = String(s||""); return s.length > 5 ? s.slice(0, 5) + "…" : s; }

// 오늘 날짜 (한국 등 로컬 시간 기준). toISOString()은 UTC라 오전 9시 전엔 어제 날짜가 됨.
export function todayStr() { return ymd(new Date()); }

// 에러 → 사용자에게 보여줄 문장
export function errMsg(err) {
  if (err instanceof TypeError) return "서버에 연결할 수 없어요. 인터넷 연결을 확인하고 다시 시도해주세요.";
  const m = String(err && err.message || err);
  if (/^(401|403)\b/.test(m)) return "권한이 없어서 저장하지 못했어요. (Supabase RLS 정책 확인 필요)";
  if (/^409\b/.test(m) || /duplicate key/.test(m)) return "이미 같은 기록이 있어요. 새로고침 후 다시 확인해주세요.";
  return "문제가 생겼어요: " + m;
}
