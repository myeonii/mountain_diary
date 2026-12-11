// 진입점: 데이터 로드, 전체 렌더, 탭 전환
import { Q } from "./api.js";
import { setRenderer, state } from "./state.js";
import { renderLogList, renderQuickLog } from "./tabs/log.js";
import { renderTable } from "./tabs/table.js";
import { renderWishTab } from "./tabs/wish.js";
import { hideBanner, setBanner, showLoadError } from "./ui.js";
import { renderDashboard, renderUpcomingHome } from "./views/dashboard.js";
import { renderMap } from "./views/map.js";
import { renderMembers } from "./views/members.js";
import { openReceipt } from "./views/receipt.js";
import { renderRecos } from "./views/recos.js";

// ============================================================================
// 데이터 로드
// ============================================================================
let loading = false;
async function loadAll() {
  if (loading) return;
  loading = true;
  // 처음 불러올 때만 "불러오는 중" 배너 (오류 후 다시 시도 땐 화면 유지)
  if (state.mountains.length === 0) setBanner("info", "⛰️ 데이터를 불러오는 중이에요…");
  try {
    const [mountains, users, checks] = await Promise.all([Q.mountains(), Q.users(), Q.checks()]);
    state.mountains = mountains;
    state.users = users;
    state.checks = new Map();
    checks.forEach(c => state.checks.set(c.mountain_id + ":" + c.user_id, c));

    // 비어있는 케이스 처리
    if (mountains.length === 0) {
      setBanner("info",
        "⚠️ mountain 테이블이 비어있어요. 관리자에게 100산 데이터를 넣어 달라고 해주세요.");
    } else if (users.length === 0) {
      setBanner("info",
        "👋 user 테이블이 비어있어요. 관리자에게 멤버 추가를 부탁해주세요.");
    } else {
      hideBanner();
    }
    renderAll();
  } catch (e) {
    showLoadError(e, loadAll);
  } finally {
    loading = false;
  }
}

function renderAll() {
  renderMembers();
  renderRecos();
  renderUpcomingHome();
  renderDashboard();
  renderMap();
  renderQuickLog();
  renderLogList();
  renderWishTab();
  renderTable();
  document.getElementById("btn-edit").textContent = state.edit ? "🔒 편집 끄기" : "✏️ 편집모드";
  document.getElementById("btn-edit").classList.toggle("primary", state.edit);
}

// ============================================================================
// 탭 네비게이션
// ============================================================================
state.tab = "home";
function switchTab(tabName) {
  state.tab = tabName;
  document.querySelectorAll("#tabs .tab").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-pane").forEach(p => {
    p.style.display = (p.id === "tab-" + tabName) ? "" : "none";
  });
}
document.getElementById("tabs").addEventListener("click", e => {
  const b = e.target.closest(".tab");
  if (b) switchTab(b.dataset.tab);
});

// 기록 탭 안의 인증 / 위시 전환 — 마지막 선택을 브라우저에 기억
const LS_LOGSUB = "bac100_logSub";
function switchSub(sub) {
  state.logSub = sub;
  localStorage.setItem(LS_LOGSUB, sub);
  document.querySelectorAll(".subseg button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.sub === sub)));
  document.getElementById("sub-check").style.display = sub === "check" ? "" : "none";
  document.getElementById("sub-wish").style.display = sub === "wish" ? "" : "none";
}
document.querySelector(".subseg").addEventListener("click", e => {
  const b = e.target.closest("button[data-sub]");
  if (b) switchSub(b.dataset.sub);
});
switchSub(localStorage.getItem(LS_LOGSUB) === "wish" ? "wish" : "check");

// 연말정산 알림은 11월 ~ 1월에만. 1월엔 지난해 영수증
const receiptBtn = document.getElementById("btn-receipt");
const nowDate = new Date();
const rcptMonth = nowDate.getMonth();          // 0 = 1월, 10 = 11월, 11 = 12월
const rcptYear = rcptMonth === 0 ? nowDate.getFullYear() - 1 : nowDate.getFullYear();
receiptBtn.addEventListener("click", () => openReceipt(String(rcptYear)));
if (rcptMonth === 10 || rcptMonth === 11 || rcptMonth === 0) {
  document.getElementById("rcpt-banner-year").textContent = `${rcptYear}년`;
  receiptBtn.hidden = false;
}

// 맨 위로 버튼: 화면 1.5개 이상 내려가면 보임
const toTop = document.getElementById("to-top");
let toTopOn = false;
window.addEventListener("scroll", () => {
  const on = window.scrollY > window.innerHeight * 1.5;
  if (on === toTopOn) return;
  toTopOn = on;
  if (on) { toTop.hidden = false; requestAnimationFrame(() => toTop.classList.add("show")); }
  else { toTop.classList.remove("show"); setTimeout(() => { if (!toTopOn) toTop.hidden = true; }, 200); }
}, { passive: true });
toTop.addEventListener("click", () => {
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
});

setRenderer(renderAll);
window.__app = { state, renderAll }; // 콘솔 디버깅용
loadAll();
