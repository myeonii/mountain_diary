// 🧾 산행 연말정산 영수증 — 개인 / 팀, 연도별. 캔버스로 그려서 미리보기 = 저장 이미지
import { climbedRow, state, userColor } from "../state.js";
import { flash } from "../ui.js";
import { escapeHtml, todayStr } from "../utils.js";

const W = 360;          // 영수증 폭 (논리 px)
const PAD = 22;         // 영수증 안쪽 여백
const MARGIN = 18;      // 영수증 바깥 배경 여백
const SCALE = 3;        // 저장 이미지 해상도 배율
const MAX_ITEMS = 40;   // 품목이 이보다 많으면 "외 N건"
const PAPER = "#fffdf6", INK = "#2b2b2b", FAINT = "#8a8a83", BG = "#dfe7e1";

let overlay = null;
let current = { who: "team", year: null };

// ---------- 데이터 ----------
function climbsIn(year, uid) {
  const out = [];
  state.checks.forEach(c => {
    if (!climbedRow(c) || !c.climbed_at) return;
    if (uid && c.user_id !== uid) return;
    const d = String(c.climbed_at).slice(0, 10);
    if (d.startsWith(year + "-")) out.push({ ...c, d });
  });
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

function yearsWithData() {
  const ys = new Set([todayStr().slice(0, 4)]);
  state.checks.forEach(c => { if (climbedRow(c) && c.climbed_at) ys.add(String(c.climbed_at).slice(0, 4)); });
  return [...ys].sort().reverse();
}

const num = n => Number(n || 0).toLocaleString();
const mdot = d => d.slice(5).replace("-", ".");

function hash(s) {
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// 영수증 내용 → 줄 목록
function buildLines(who, year) {
  const mById = new Map(state.mountains.map(m => [m.mountain_id, m]));
  const userById = new Map(state.users.map(u => [u.user_id, u]));
  const isTeam = who === "team";
  const user = isTeam ? null : state.users.find(u => String(u.user_id) === String(who));
  const uid = user ? user.user_id : null;
  const list = climbsIn(year, uid);
  const prevCount = climbsIn(String(+year - 1), uid).length;
  const h = c => Number((mById.get(c.mountain_id) || {}).height || 0);
  const name = c => (mById.get(c.mountain_id) || {}).mountain_name || "?";

  const L = [];
  const add = (type, a = {}) => L.push({ type, ...a });

  add("title", { text: "DINASOURS" });
  add("center", { text: "산행 연말정산 영수증", bold: true, size: 17 });
  add("center", { text: `${year}년 귀속`, size: 12, color: FAINT });
  add("rule", { dash: true });
  const no = String(hash(`${who}-${year}`) % 100000).padStart(5, "0");
  add("kv", { l: "영수증 번호", r: `No. ${year}-${no}` });
  add("kv", { l: "발행일", r: todayStr() });
  add("kv", { l: "고객명", r: isTeam ? `우리 팀 (${state.users.length}명)` : `${user ? user.user_name : "?"} 님` });
  add("kv", { l: "정산 기간", r: `${year}.01.01 ~ ${year}.12.31` });
  add("rule", { double: true });

  // 품목
  let items;
  if (isTeam) {
    // 같은 날 같은 산 = 한 줄, 누가 갔는지
    const g = new Map();
    list.forEach(c => {
      const k = c.d + "|" + c.mountain_id;
      if (!g.has(k)) g.set(k, { d: c.d, c, ids: [] });
      g.get(k).ids.push(c.user_id);
    });
    items = [...g.values()].map(x => {
      const names = x.ids.length === state.users.length && state.users.length > 1 ? "♥ 다같이"
        : x.ids.map(id => (userById.get(id) || {}).user_name || "?").join("·");
      return { d: x.d, name: name(x.c), sub: names, r: `${num(h(x.c))}m` };
    });
  } else {
    items = list.map(c => ({ d: c.d, name: name(c), r: `${num(h(c))}m` }));
  }
  add("head", { a: "일자", b: "품목", r: "고도" });
  add("rule", { dash: true });
  if (items.length === 0) add("center", { text: "올해는 아직 인증한 산이 없어요", size: 12, color: FAINT, pad: 6 });
  items.slice(0, MAX_ITEMS).forEach(it => add("item", it));
  if (items.length > MAX_ITEMS) add("center", { text: `… 외 ${items.length - MAX_ITEMS}건`, size: 12, color: FAINT });
  add("rule", { dash: true });

  // 소계
  const totalH = list.reduce((s, c) => s + h(c), 0);
  const top = list.reduce((best, c) => (h(c) > (best ? h(best) : -1) ? c : best), null);
  const byMonth = {};
  list.forEach(c => { const mo = +c.d.slice(5, 7); byMonth[mo] = (byMonth[mo] || 0) + 1; });
  const bestMonth = Object.entries(byMonth).sort((a, b) => b[1] - a[1])[0];
  const regions = new Set(list.map(c => ((mById.get(c.mountain_id) || {}).region || "").trim().split(/\s+/)[0]).filter(Boolean));

  if (isTeam) {
    add("kv", { l: "팀 산행", r: `${items.length}회` });
    add("kv", { l: "인증 합계 (연인원)", r: `${list.length}건` });
    add("kv", { l: "다 같이 간 산행", r: `${items.filter(x => x.sub === "♥ 다같이").length}회` });
  } else {
    let total = 0;
    state.checks.forEach(c => { if (c.user_id === uid && climbedRow(c)) total++; });
    add("kv", { l: "산행 횟수", r: `${list.length}회` });
    add("kv", { l: "100산 진행 (누적)", r: `${total}/${state.mountains.length}` });
  }
  add("kv", { l: "누적 고도", r: `${num(totalH)}m` });
  add("kv", { l: "에베레스트 환산", r: `× ${(totalH / 8848).toFixed(2)}` });
  if (top) add("kv", { l: "올해 최고봉", r: `${name(top)} ${num(h(top))}m` });
  if (bestMonth) add("kv", { l: "가장 바빴던 달", r: `${bestMonth[0]}월 (${bestMonth[1]}회)` });
  add("kv", { l: "다녀온 지역", r: `${regions.size}곳` });

  // 팀: 멤버별 내역 / 개인: 공제 내역
  add("rule", { dash: true });
  if (isTeam) {
    add("label", { text: "[ 팀원별 내역 ]" });
    const rows = state.users.map(u => {
      const mine = list.filter(c => c.user_id === u.user_id);
      return { u, n: mine.length, m: mine.reduce((s, c) => s + h(c), 0) };
    }).sort((a, b) => b.n - a.n || b.m - a.m);
    rows.forEach((x, i) => add("kv", {
      l: `${i === 0 && x.n > 0 ? "👑 " : ""}${x.u.user_name}`, r: `${x.n}회 · ${num(x.m)}m`,
    }));
    const diff = items.length - climbsTeamTrips(String(+year - 1));
    add("kv", { l: "작년 대비 팀 산행", r: diff > 0 ? `▲ ${diff}회` : diff < 0 ? `▼ ${-diff}회` : "± 0회" });
  } else {
    add("label", { text: "[ 공제 내역 ]" });
    const diff = list.length - prevCount;
    add("kv", { l: "작년 대비", r: diff > 0 ? `▲ ${diff}회` : diff < 0 ? `▼ ${-diff}회` : "± 0회" });
    add("kv", { l: "무릎 소모 공제", r: `-${num(list.length * 1200)}보` });
  }

  add("rule", { double: true });
  add("total", { l: "합계 (누적 고도)", r: `${num(totalH)} m` });
  add("rule", { double: true });
  add("kv", { l: "결제 수단", r: "두 다리 (일시불)", size: 12, color: FAINT });
  add("kv", { l: "승인 번호", r: String(hash(`${year}${who}ok`) % 100000000).padStart(8, "0"), size: 12, color: FAINT });
  add("space", { h: 8 });
  add("barcode", { seed: hash(`${who}|${year}|bar`) });
  add("center", { text: "올해도 무사 하산, 내년에도 함께해요 🙏", size: 13, pad: 4 });
  add("center", { text: "mountain-diary.vercel.app", size: 11, color: FAINT });
  return L;
}

// 작년 팀 산행 수 (같은 날 같은 산 = 1회)
function climbsTeamTrips(year) {
  return new Set(climbsIn(year, null).map(c => c.d + "|" + c.mountain_id)).size;
}

// ---------- 그리기 ----------
const lineH = l => ({
  title: 22, center: (l.size || 14) + 10 + (l.pad || 0) * 2, rule: 14, kv: (l.size || 13) + 11,
  head: 22, item: l.sub ? 36 : 22, label: 24, total: 34, space: l.h || 0, barcode: 58,
}[l.type] || 20);

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}

function draw(lines) {
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const font = (size, bold) => `${bold ? 700 : 400} ${size}px ${family}`;
  const bodyH = lines.reduce((s, l) => s + lineH(l), 0) + PAD * 2;
  const TW = W + MARGIN * 2, TH = bodyH + MARGIN * 2;
  const cv = document.createElement("canvas");
  cv.width = TW * SCALE; cv.height = TH * SCALE;
  const ctx = cv.getContext("2d");
  ctx.scale(SCALE, SCALE);

  // 배경 + 종이 (위아래 톱니)
  ctx.fillStyle = BG; ctx.fillRect(0, 0, TW, TH);
  const x0 = MARGIN, y0 = MARGIN, x1 = MARGIN + W, y1 = MARGIN + bodyH, T = 6;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.12)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + T);
  for (let x = x0; x < x1; x += T * 2) { ctx.lineTo(x + T, y0); ctx.lineTo(Math.min(x + T * 2, x1), y0 + T); }
  ctx.lineTo(x1, y1 - T);
  for (let x = x1; x > x0; x -= T * 2) { ctx.lineTo(x - T, y1); ctx.lineTo(Math.max(x - T * 2, x0), y1 - T); }
  ctx.closePath();
  ctx.fillStyle = PAPER; ctx.fill();
  ctx.restore();

  const L = x0 + PAD, R = x1 - PAD, CX = (x0 + x1) / 2;
  let y = y0 + PAD;
  ctx.textBaseline = "middle";

  for (const l of lines) {
    const hgt = lineH(l), mid = y + hgt / 2;
    ctx.fillStyle = l.color || INK;
    switch (l.type) {
      case "title":
        ctx.font = font(12, true); ctx.textAlign = "center";
        ctx.fillStyle = "#2f6a48";
        ctx.fillText("⛰  " + l.text.split("").join(" ") + "  ⛰", CX, mid);
        break;
      case "center":
        ctx.font = font(l.size || 14, l.bold); ctx.textAlign = "center";
        ctx.fillText(fit(ctx, l.text, R - L), CX, mid);
        break;
      case "label":
        ctx.font = font(12, true); ctx.textAlign = "left"; ctx.fillStyle = FAINT;
        ctx.fillText(l.text, L, mid + 2);
        break;
      case "rule":
        ctx.strokeStyle = "#b9b9b0"; ctx.lineWidth = 1;
        ctx.setLineDash(l.dash ? [3, 3] : []);
        ctx.beginPath(); ctx.moveTo(L, mid); ctx.lineTo(R, mid); ctx.stroke();
        if (l.double) { ctx.beginPath(); ctx.moveTo(L, mid + 3); ctx.lineTo(R, mid + 3); ctx.stroke(); }
        ctx.setLineDash([]);
        break;
      case "kv": {
        ctx.font = font(l.size || 13); ctx.textAlign = "right";
        const rw = Math.min(ctx.measureText(l.r).width, (R - L) * 0.62);
        ctx.fillText(fit(ctx, l.r, rw), R, mid);
        ctx.textAlign = "left";
        ctx.fillText(fit(ctx, l.l, R - L - rw - 10), L, mid);
        break;
      }
      case "head":
        ctx.font = font(11, true); ctx.fillStyle = FAINT;
        ctx.textAlign = "left"; ctx.fillText(l.a, L, mid); ctx.fillText(l.b, L + 48, mid);
        ctx.textAlign = "right"; ctx.fillText(l.r, R, mid);
        break;
      case "item": {
        const top = l.sub ? y + 11 : mid;
        ctx.font = font(12); ctx.fillStyle = FAINT; ctx.textAlign = "left";
        ctx.fillText(mdot(l.d), L, top);
        ctx.font = font(13); ctx.fillStyle = INK; ctx.textAlign = "right";
        ctx.fillText(l.r, R, top);
        const rw = ctx.measureText(l.r).width;
        ctx.textAlign = "left";
        ctx.fillText(fit(ctx, l.name, R - L - 48 - rw - 10), L + 48, top);
        if (l.sub) {
          ctx.font = font(11); ctx.fillStyle = l.sub.startsWith("♥") ? "#db2777" : FAINT;
          ctx.fillText(fit(ctx, l.sub, R - L - 48), L + 48, y + 27);
        }
        break;
      }
      case "total":
        ctx.font = font(15, true); ctx.textAlign = "left"; ctx.fillText(l.l, L, mid);
        ctx.font = font(20, true); ctx.textAlign = "right"; ctx.fillText(l.r, R, mid);
        break;
      case "barcode": {
        let s = l.seed || 1;
        const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
        ctx.fillStyle = INK;
        const bw = 220, bx = CX - bw / 2;
        for (let x = bx; x < bx + bw;) {
          const w = 1 + Math.floor(rnd() * 3);
          if (rnd() > 0.35) ctx.fillRect(x, y + 4, w, 40);
          x += w + 1;
        }
        ctx.font = font(10); ctx.fillStyle = FAINT; ctx.textAlign = "center";
        ctx.fillText(String(l.seed).padStart(10, "0").replace(/(\d{4})(?=\d)/g, "$1 "), CX, y + 52);
        break;
      }
    }
    y += hgt;
  }
  return cv;
}

// ---------- 팝업 ----------
function ensureOverlay() {
  if (overlay) return overlay;
  overlay = document.createElement("div");
  overlay.className = "rcpt-bg";
  overlay.innerHTML = `
    <div class="rcpt-box" role="dialog" aria-modal="true" aria-labelledby="rcpt-title">
      <div class="rcpt-top">
        <b id="rcpt-title">🧾 산행 연말정산</b>
        <button class="rcpt-x" aria-label="닫기">✕</button>
      </div>
      <div class="rcpt-ctl">
        <div class="rcpt-chips" id="rcpt-who" role="group" aria-label="대상"></div>
        <div class="rcpt-chips rcpt-years" id="rcpt-year" role="group" aria-label="연도"></div>
      </div>
      <div class="rcpt-view"><img id="rcpt-img" alt="산행 연말정산 영수증"></div>
      <div class="rcpt-actions">
        <button class="btn primary" id="rcpt-save">⬇ 이미지 저장</button>
        <button class="btn" id="rcpt-share" hidden>공유</button>
      </div>
      <div class="rcpt-hint">폰에서는 영수증 이미지를 길게 눌러도 저장돼요</div>
    </div>`;
  document.body.appendChild(overlay);
  // 닫기: 사라지는 애니메이션 끝나면 숨김 (모션 줄이기 설정이면 바로)
  const close = () => {
    document.removeEventListener("keydown", onKey);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { overlay.classList.remove("on"); return; }
    overlay.classList.add("closing");
    setTimeout(() => overlay.classList.remove("on", "closing"), 200);
  };
  const onKey = e => { if (e.key === "Escape") close(); };
  overlay._onKey = onKey;
  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  overlay.querySelector(".rcpt-x").onclick = close;
  // 대상 / 연도 칩: 누르면 그걸로 다시 출력
  overlay.querySelector("#rcpt-who").onclick = e => {
    const b = e.target.closest(".fchip");
    if (!b || b.dataset.k === current.who) return;
    current.who = b.dataset.k; renderCtl(); paint("reprint");
  };
  overlay.querySelector("#rcpt-year").onclick = e => {
    const b = e.target.closest(".fchip");
    if (!b || b.dataset.k === current.year) return;
    current.year = b.dataset.k; renderCtl(); paint("reprint");
  };
  overlay.querySelector("#rcpt-save").onclick = () => save(false);
  overlay.querySelector("#rcpt-share").onclick = () => save(true);
  return overlay;
}

let lastCanvas = null;
// anim: "printing" (처음 열 때, 천천히 출력) | "reprint" (대상·연도 바꿀 때, 빠르게)
function paint(anim) {
  lastCanvas = draw(buildLines(current.who, current.year));
  const img = overlay.querySelector("#rcpt-img");
  img.src = lastCanvas.toDataURL("image/png");
  img.style.width = (W + MARGIN * 2) + "px";
  if (anim) {
    img.classList.remove("printing", "reprint");
    void img.offsetWidth;            // 애니메이션 다시 시작
    img.classList.add(anim);
    overlay.querySelector(".rcpt-view").scrollTop = 0;
  }
}

function fileName() {
  const who = current.who === "team" ? "팀" : ((state.users.find(u => String(u.user_id) === current.who) || {}).user_name || "나");
  return `산행영수증_${current.year}_${who}.png`;
}

function save(share) {
  if (!lastCanvas) return;
  lastCanvas.toBlob(async blob => {
    if (!blob) { flash("이미지를 만들지 못했어요", "err"); return; }
    const file = new File([blob], fileName(), { type: "image/png" });
    if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "산행 연말정산 영수증" }); } catch { /* 취소 */ }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    flash("영수증 이미지를 저장했어요 🧾");
  }, "image/png");
}

// 대상(팀 / 멤버) · 연도 칩 다시 그리기
function renderCtl() {
  const chip = (k, label, on) =>
    `<button type="button" class="fchip${on ? " on" : ""}" data-k="${escapeHtml(k)}" aria-pressed="${on}">${label}</button>`;
  overlay.querySelector("#rcpt-who").innerHTML = chip("team", "👥 우리 팀", current.who === "team")
    + state.users.map((u, i) => chip(String(u.user_id),
      `<i class="fdot" style="background:${userColor(i)}"></i>${escapeHtml(u.user_name)}`, current.who === String(u.user_id))).join("");
  overlay.querySelector("#rcpt-year").innerHTML = yearsWithData()
    .map(y => chip(y, `${y}`, current.year === y)).join("");
}

// year: 처음 열 때 보여줄 연도 (1월 알림이면 지난해)
export function openReceipt(year) {
  ensureOverlay();
  const years = yearsWithData();
  if (typeof year === "string" && years.includes(year)) current.year = year;
  if (!current.year || !years.includes(current.year)) current.year = years[0];
  if (current.who !== "team" && !state.users.some(u => String(u.user_id) === current.who)) current.who = "team";
  renderCtl();
  const probe = new File([""], "x.png", { type: "image/png" });
  overlay.querySelector("#rcpt-share").hidden = !(navigator.canShare && navigator.canShare({ files: [probe] }));
  overlay.classList.remove("closing");
  overlay.classList.add("on");
  paint("printing");
  document.addEventListener("keydown", overlay._onKey);
  overlay.querySelector(".rcpt-x").focus();
}
