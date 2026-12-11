// 멤버 관리 모달
import { state, userColor } from "./state.js";
import { escapeHtml } from "./utils.js";

// ============================================================================
// 멤버 관리 모달
// ============================================================================
// 관리자 권한 설정 (나중에 실제 로그인 로직과 연결하세요)
export function openManage() {
  const body = document.getElementById("modal-body");
  body.innerHTML = `
    <div>
      <div class="sub" style="margin-bottom:6px">멤버 (${state.users.length}명)</div>
      <div style="background:#fff4f4; color:#d32f2f; padding:8px; border-radius:4px; font-size:12px; margin-bottom:10px; border:1px solid #f8d7da;">
        ⚠️ 멤버 관리는 관리자에게 문의하세요.
      </div>
      <div class="userlist" id="userlist"></div>
    </div>
  `;
  renderUserList();
  document.getElementById("modal-title").textContent = "멤버/관리";
  document.getElementById("modal").classList.add("open");
}

export function renderUserList() {
  const host = document.getElementById("userlist");
  host.innerHTML = state.users.map((u, i) => `
    <span class="userchip">
      <span style="width:8px;height:8px;background:${userColor(i)};border-radius:50%"></span>
      <span>${escapeHtml(u.user_name)}</span>
    </span>
  `).join("");
}

document.getElementById("btn-manage").addEventListener("click", openManage);
document.getElementById("modal-close").addEventListener("click", () => document.getElementById("modal").classList.remove("open"));
document.getElementById("modal").addEventListener("click", (e) => { if (e.target.id === "modal") document.getElementById("modal").classList.remove("open"); });
