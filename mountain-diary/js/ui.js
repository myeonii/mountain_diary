// 공용 UI: 상단 배너, 토스트, 다이얼로그
import { errMsg, escapeHtml } from "./utils.js";

export function showLoadError(e, onRetry) {
  const offline = e instanceof TypeError; // fetch 자체 실패 = 네트워크/DNS/서버 정지
  const denied = /^(401|403)\b/.test(e.message || "");
  const desc = offline
    ? "서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.\n계속 안 되면 Supabase 프로젝트가 일시정지됐을 수 있어요 (대시보드에서 Restore)."
    : denied
      ? "데이터 접근 권한이 없어요. Supabase RLS 정책을 확인해 주세요."
      : "잠시 후 다시 시도해 주세요.";
  const b = document.getElementById("banner");
  b.className = "banner err";
  b.style.display = "flex";
  b.setAttribute("role", "alert");
  b.innerHTML = `
    <div class="b-title">😢 데이터를 불러오지 못했어요</div>
    <div class="b-desc">${escapeHtml(desc).replace(/\n/g, "<br>")}</div>
    <details><summary>자세한 오류</summary><pre>${escapeHtml(e.message || String(e))}</pre></details>
    <button class="btn primary b-retry" id="btn-retry">↻ 다시 시도</button>`;
  document.getElementById("btn-retry").onclick = onRetry;
}

export function setBanner(kind, msg) {
  const b = document.getElementById("banner");
  b.className = "banner " + kind;
  b.style.display = "flex";
  b.removeAttribute("role");
  b.innerHTML = msg.includes("\n")
    ? msg.split("\n").map((l, i) => i === 0 ? `<b>${escapeHtml(l)}</b>` : `<div>${escapeHtml(l)}</div>`).join("")
    : `<b>${escapeHtml(msg)}</b>`;
}
export function hideBanner() { document.getElementById("banner").style.display = "none"; }

export function flash(msg, kind = "") {
  let t = document.getElementById("__toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "__toast";
    t.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1f2a25;color:white;padding:10px 18px;border-radius:99px;font-size:13px;box-shadow:0 8px 20px rgba(0,0,0,.2);z-index:100;transition:opacity .3s;";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = kind;
  t.setAttribute("role", "status");
  t.style.opacity = "1";
  clearTimeout(t._h);
  t._h = setTimeout(() => { t.style.opacity = "0"; }, kind === "err" ? 2600 : 1800);
}

// 폼 검증 실패: 토스트 + 해당 입력칸 포커스/강조
export function invalid(msg, fieldId) {
  flash(msg, "err");
  const el = fieldId && document.getElementById(fieldId);
  if (el) {
    el.focus();
    el.classList.add("invalid");
    setTimeout(() => el.classList.remove("invalid"), 1600);
  }
}

// ============================================================================
// 공용 다이얼로그 — alert / confirm / prompt 대체
//   반환값: 취소 → null, 확인 → (입력 있으면 입력값, 없으면 true), 보조버튼 → extra.value
// ============================================================================
export function openDialog({ title, message = "", input = null, okText = "확인", cancelText = "취소",
                      showCancel = true, danger = false, extra = null }) {
  return new Promise(resolve => {
    const bg = document.getElementById("dlg");
    const $ = id => document.getElementById(id);
    const okBtn = $("dlg-ok"), cancelBtn = $("dlg-cancel"), extraBtn = $("dlg-extra");
    const inWrap = $("dlg-input-wrap"), inEl = $("dlg-input");
    const prevFocus = document.activeElement;

    $("dlg-title").textContent = title;
    $("dlg-msg").textContent = message;
    $("dlg-msg").style.display = message ? "" : "none";

    inWrap.style.display = input ? "" : "none";
    if (input) {
      inEl.value = input.value || "";
      inEl.max = input.max || "";
      inEl.required = !!input.required;
    }
    const syncOk = () => { okBtn.disabled = !!(input && input.required && !inEl.value); };
    syncOk();

    okBtn.textContent = okText;
    okBtn.classList.toggle("danger-ok", danger);
    cancelBtn.textContent = cancelText;
    cancelBtn.style.display = showCancel ? "" : "none";
    extraBtn.style.display = extra ? "" : "none";
    if (extra) extraBtn.textContent = extra.text;

    function close(result) {
      bg.classList.remove("open");
      okBtn.onclick = cancelBtn.onclick = extraBtn.onclick = bg.onclick = inEl.oninput = null;
      document.removeEventListener("keydown", onKey, true);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(result);
    }
    function submit() {
      if (okBtn.disabled) return;
      close(input ? inEl.value : true);
    }
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); close(showCancel ? null : true); }
      else if (e.key === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); submit(); }
    }

    okBtn.onclick = submit;
    cancelBtn.onclick = () => close(null);
    extraBtn.onclick = () => close(extra.value);
    bg.onclick = e => { if (e.target === bg) close(showCancel ? null : true); };
    inEl.oninput = syncOk;
    document.addEventListener("keydown", onKey, true);

    bg.classList.add("open");
    setTimeout(() => (input ? inEl : okBtn).focus(), 30);
  });
}
export const uiAlert   = (title, message = "") => openDialog({ title, message, showCancel: false });
export const uiConfirm = (title, message = "", okText = "확인", danger = false) =>
  openDialog({ title, message, okText, danger }).then(r => r === true);
export const uiError   = (title, err) => uiAlert(title, errMsg(err));

// ============================================================================
// 공용 툴팁 — host 안의 selector 요소에 data-tip 텍스트를 띄움
//   마우스 hover, 키보드 포커스(tabindex 필요), 모바일 탭 모두 지원
// ============================================================================
function getTooltip() {
  let tt = document.getElementById("__htip");
  if (!tt) {
    tt = document.createElement("div");
    tt.id = "__htip";
    tt.className = "htooltip";
    tt.setAttribute("role", "tooltip");
    document.body.appendChild(tt);
    // 툴팁은 화면 좌표에 고정이라 스크롤하면 떠다님 → 스크롤(페이지·안쪽 모두)하면 숨김
    const hide = () => tt.classList.remove("show");
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    window.addEventListener("resize", hide, { passive: true });
  }
  return tt;
}
function showTipAt(el, tt) {
  tt.textContent = el.dataset.tip;
  tt.classList.add("show");
  const r = el.getBoundingClientRect();
  const tw = tt.offsetWidth, th = tt.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2;
  let y = r.top - th - 8;
  if (y < 8) y = r.bottom + 8;
  x = Math.max(8, Math.min(x, window.innerWidth - tw - 8));
  tt.style.left = x + "px";
  tt.style.top = y + "px";
}
export function attachTooltip(host, selector) {
  if (!host) return;
  const tt = getTooltip();
  const pick = e => { const el = e.target.closest(selector); return el && el.dataset.tip ? el : null; };
  host.addEventListener("mouseover", e => { const el = pick(e); if (el) showTipAt(el, tt); else tt.classList.remove("show"); });
  host.addEventListener("mouseleave", () => tt.classList.remove("show"));
  host.addEventListener("focusin", e => { const el = pick(e); if (el) showTipAt(el, tt); });
  host.addEventListener("focusout", () => tt.classList.remove("show"));
  host.addEventListener("touchstart", e => {
    const el = pick(e);
    if (!el) return;
    showTipAt(el, tt);
    clearTimeout(host.__tipHide);
    host.__tipHide = setTimeout(() => tt.classList.remove("show"), 2600);
  }, { passive: true });
}
