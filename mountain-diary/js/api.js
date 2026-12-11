// Supabase REST API 헬퍼와 쿼리 모음
import { SUPABASE_KEY, SUPABASE_URL } from "./config.js";
import { todayStr } from "./utils.js";

const REST = SUPABASE_URL.replace(/\/$/, "") + "/rest/v1";

const HEADERS = {
  "apikey": SUPABASE_KEY,
  "Authorization": "Bearer " + SUPABASE_KEY,
  "Content-Type": "application/json",
};

// ============================================================================
// API 헬퍼
// ============================================================================
export async function api(path, opts = {}) {
  const url = REST + path;
  const res = await fetch(url, {
    headers: { ...HEADERS, ...(opts.headers || {}) },
    method: opts.method || "GET",
    body: opts.body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} — ${text}`);
  }
  if (res.status === 204) return null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  return res.text();
}

export const Q = {
  mountains: () => api("/mountain?select=*&order=mountain_id.asc"),
  users:     () => api("/user?select=*&order=user_id.asc"),
  checks:    () => api("/mountain_check?select=*"),

  addCheck: (mountain_id, user_id, climbed_at) => api("/mountain_check", {
    method: "POST",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify({
      mountain_id, user_id, status: 1,
      climbed_at: climbed_at || todayStr(),
    }),
  }),
  removeCheck: (mountain_id, user_id) => api(
    `/mountain_check?mountain_id=eq.${mountain_id}&user_id=eq.${user_id}&status=eq.1`,
    { method: "DELETE", headers: { "Prefer": "return=minimal" } }
  ),
  // 위시리스트 (status=0). climbed_at 을 "갈 예정 날짜"로 함께 사용.
  addWish: (mountain_id, user_id, planned_at) => api("/mountain_check", {
    method: "POST",
    headers: { "Prefer": "return=representation" },
    body: JSON.stringify({
      mountain_id, user_id, status: 0,
      climbed_at: planned_at || null,
    }),
  }),
  // 위시 날짜만 변경
  updateWishDate: (id, planned_at) => api(
    `/mountain_check?id=eq.${id}`,
    { method: "PATCH", headers: { "Prefer": "return=representation" }, body: JSON.stringify({ climbed_at: planned_at || null }) }
  ),
  removeWish: (mountain_id, user_id) => api(
    `/mountain_check?mountain_id=eq.${mountain_id}&user_id=eq.${user_id}&status=eq.0`,
    { method: "DELETE", headers: { "Prefer": "return=minimal" } }
  ),
  // 위시 → 인증 전환 (id 로 직접 PATCH)
  completeWish: (id, climbed_at) => api(
    `/mountain_check?id=eq.${id}`,
    { method: "PATCH", headers: { "Prefer": "return=representation" },
      body: JSON.stringify({ status: 1, climbed_at: climbed_at || todayStr() }) }
  ),
  // 인증 날짜 수정
  updateClimbedAt: (id, climbed_at) => api(
    `/mountain_check?id=eq.${id}`,
    { method: "PATCH", headers: { "Prefer": "return=representation" }, body: JSON.stringify({ climbed_at }) }
  ),
};
