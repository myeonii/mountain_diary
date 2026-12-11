// 진입점: 데이터 로드, 전체 렌더, 탭 전환
import { Q } from "./api.js";
import { setRenderer, state } from "./state.js";
import { renderLogList, renderQuickLog } from "./tabs/log.js";
import { renderTable } from "./tabs/table.js";
import { renderWishTab } from "./tabs/wish.js";
import { hideBanner, setBanner, showLoadError } from "./ui.js";
import { fitHeatmap, renderDashboard, renderUpcomingHome } from "./views/dashboard.js";
import { renderMap } from "./views/map.js";
import { renderMembers, renderStats } from "./views/members.js";
import { renderRecos } from "./views/recos.js";

// ============================================================================
// 데이터 로드
// ============================================================================
let loading = false;
async function loadAll() {
  if (loading) return;
  loading = true;
  const refreshBtn = document.getElementById("btn-refresh");
  refreshBtn.disabled = true; refreshBtn.textContent = "↻ 불러오는 중…";
  // 이미 화면에 데이터가 있으면(새로고침) 배너 대신 버튼 상태로만 표시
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
        "⚠️ mountain 테이블이 비어있어요. 시트 데이터로 100산을 한 번에 넣어드릴까요? '멤버/관리' 버튼 → '100산 시드 채우기'.");
    } else if (users.length === 0) {
      setBanner("info",
        "👋 user 테이블이 비어있어요. '멤버/관리' 버튼에서 멤버를 추가하세요.");
    } else {
      hideBanner();
    }
    renderAll();
  } catch (e) {
    showLoadError(e, loadAll);
  } finally {
    loading = false;
    refreshBtn.disabled = false; refreshBtn.textContent = "↻ 새로고침";
  }
}

function renderAll() {
  renderMembers();
  renderStats();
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
  // 홈 탭으로 돌아오면 히트맵 다시 맞춰야 (display:none 동안 clientWidth = 0)
  if (tabName === "home") {
    setTimeout(fitHeatmap, 50);
  }
}
document.getElementById("tabs").addEventListener("click", e => {
  const b = e.target.closest(".tab");
  if (b) switchTab(b.dataset.tab);
});

document.getElementById("btn-refresh").addEventListener("click", loadAll);

setRenderer(renderAll);
window.__app = { state, renderAll }; // 콘솔 디버깅용
loadAll();
