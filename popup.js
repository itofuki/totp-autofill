"use strict";

const STEP = TOTP_STEP; // shared.js
const WARN_SECONDS = 5;  // 残りがこれ以下で色を変える
const SWITCH_WAIT = 1;   // 残りがこれ以下（秒）でコピーしたときは、次のコードを待ってコピーする

// ---- アイコン（線で描く SVG。24×24） ----

const ICON_PATHS = {
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  qr: '<rect x="3" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  crosshair: '<circle cx="12" cy="12" r="10"/><path d="M22 12h-4"/><path d="M6 12H2"/><path d="M12 6V2"/><path d="M12 22v-4"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  zapOff: '<path d="M12.41 6.75 13 2l-2.43 2.92"/><path d="M18.57 12.91 21 10h-5.34"/><path d="M8 8 3 14h9l-1 8 5-6"/><path d="m2 2 20 20"/>',
  sliders: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  smartphone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};

function icon(name, size) {
  const span = document.createElement("span");
  // ICON_PATHS は上の固定の文字列だけ（外から来た文字列は入れない）
  span.innerHTML = `<svg class="icon${size ? " icon-" + size : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
  return span.firstElementChild;
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ---- 画面の文言（日本語・英語）とアイコンを入れる ----

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const e of document.querySelectorAll("[data-i18n]")) e.textContent = t(e.dataset.i18n);
for (const e of document.querySelectorAll("[data-i18n-title]")) {
  e.title = t(e.dataset.i18nTitle);
  e.setAttribute("aria-label", e.title);
}
for (const e of document.querySelectorAll("[data-i18n-placeholder]")) e.placeholder = t(e.dataset.i18nPlaceholder);
for (const e of document.querySelectorAll("[data-icon]")) {
  const svg = icon(e.dataset.icon, e.dataset.size);
  if (e.classList.contains("chev")) svg.classList.add("chev");
  e.replaceWith(svg);
}

// ---- アカウントの見た目（頭文字とサイト名） ----

const AVATAR_COLORS = ["#4361ee", "#7048e8", "#0c8599", "#2b8a3e", "#e8590c", "#c2255c", "#1971c2", "#5f3dc4"];

function avatar(name) {
  const label = (name || "?").trim();
  const a = el("div", "avatar", Array.from(label)[0]?.toUpperCase() || "?");
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  a.style.background = AVATAR_COLORS[h % AVATAR_COLORS.length];
  return a;
}

function hostOf(url) {
  try { return new URL(url).hostname; } catch (_) { return ""; }
}

// ---- Element references ----

const codeView      = document.getElementById("codeView");
const accountListEl = document.getElementById("accountList");
const codeErrorEl   = document.getElementById("codeError");
const emptyStateEl  = document.getElementById("emptyState");

const settingsView          = document.getElementById("settingsView");
const settingsAccountListEl = document.getElementById("settingsAccountList");

const accountEditView      = document.getElementById("accountEditView");
const editViewTitle        = document.getElementById("editViewTitle");
const editAccountIdIn      = document.getElementById("editAccountId");
const editNameIn           = document.getElementById("editName");
const editSecretIn         = document.getElementById("editSecret");
const editSecretHint       = document.getElementById("editSecretHint");
const toggleSecretBtn      = document.getElementById("toggleSecretBtn");
const editTargetUrlIn      = document.getElementById("editTargetUrl");
const useCurrentTabBtn     = document.getElementById("useCurrentTabBtn");
const editInputSelectorIn  = document.getElementById("editInputSelector");
const advancedBox          = document.getElementById("advancedBox");
const editAutofillCheck    = document.getElementById("editAutofillEnabled");
const editSaveBtn          = document.getElementById("editSaveBtn");
const editDeleteAccountBtn = document.getElementById("editDeleteAccountBtn");
const editStatusEl         = document.getElementById("editStatus");

const qrOverlay  = document.getElementById("qrOverlay");
const qrCanvas   = document.getElementById("qrCanvas");
const qrErrorEl  = document.getElementById("qrError");
const qrAccount  = document.getElementById("qrAccount");
const toastEl    = document.getElementById("toast");

// カードごとの状態（1 秒ごとの更新でも作り直さない）
const cardState = {};

// ---- Views ----

function showView(view) {
  for (const v of [codeView, settingsView, accountEditView]) v.hidden = v !== view;
  qrOverlay.hidden = true;
  window.scrollTo(0, 0);
}

function showCodeView() {
  showView(codeView);
  refreshCodes();
}

function showSettingsView() {
  showView(settingsView);
  // コード一覧の DOM は作り直す
  for (const id of Object.keys(cardState)) delete cardState[id];
  accountListEl.replaceChildren();
  renderSettingsAccountList();
}

function showAccountEditView(account = null) {
  showView(accountEditView);
  loadEditForm(account);
  clearStatus();
}

// ---- Messages ----

let toastTimer = null;
function toast(message) {
  toastEl.replaceChildren(icon("checkCircle"), el("span", "", message));
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

function showError(message) {
  editStatusEl.replaceChildren(icon("alert"), el("span", "", message));
}

function clearStatus() {
  editStatusEl.replaceChildren();
}

// ---- QR code ----
// シークレットキーは popup に置かず、QR コードの中身（otpauth://）だけを service worker から受け取る

async function showQrView(accountId, name) {
  let resp;
  try {
    resp = await chrome.runtime.sendMessage({ type: "GET_OTPAUTH_URI", id: accountId });
  } catch (_) {
    resp = null;
  }
  qrAccount.textContent = name || "";
  qrOverlay.hidden = false;
  qrErrorEl.hidden = true;
  qrCanvas.hidden = false;
  const ok = resp && resp.ok && drawQRCode(qrCanvas, resp.uri, { scale: 4, margin: 2 });
  if (!ok) {
    qrErrorEl.textContent = resp && !resp.ok ? (resp.error || t("qrError")) : t("qrTooLong");
    qrErrorEl.hidden = false;
    qrCanvas.hidden = true;
  }
}

function closeQrView() { qrOverlay.hidden = true; }

// 外側か × で閉じる（QR コードを押しても閉じない）
qrOverlay.addEventListener("click", (e) => { if (e.target === qrOverlay) closeQrView(); });
document.getElementById("qrCloseBtn").addEventListener("click", closeQrView);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !qrOverlay.hidden) closeQrView(); });

// ---- Code view ----

const RING_C = 2 * Math.PI * 14; // リングの円周（r = 14）

function buildRing() {
  const wrap = el("div", "ring");
  wrap.innerHTML = `<svg viewBox="0 0 34 34" aria-hidden="true"><circle class="track" cx="17" cy="17" r="14"/><circle class="progress" cx="17" cy="17" r="14" stroke-dasharray="${RING_C.toFixed(2)}"/></svg><span></span>`;
  return wrap;
}

function setRing(state, remaining) {
  const progress = state.ring.querySelector(".progress");
  // 30 秒の区切りでリングが一周戻るときはアニメーションしない
  const wrapped = state.lastRemaining !== undefined && remaining > state.lastRemaining;
  progress.classList.toggle("no-anim", wrapped || state.lastRemaining === undefined);
  progress.style.strokeDashoffset = String(RING_C * (1 - remaining / STEP));
  if (wrapped || state.lastRemaining === undefined) progress.getBoundingClientRect(); // 反映させてから
  state.ring.querySelector("span").textContent = String(remaining);
  state.card.classList.toggle("warning", remaining <= WARN_SECONDS);
  state.lastRemaining = remaining;
}

function setCode(codeEl, code) {
  codeEl.replaceChildren(document.createTextNode(code.slice(0, 3)), el("span", "gap"), document.createTextNode(code.slice(3)));
}

async function copyCode(state) {
  // 切り替わる直前（残り 1 秒以下）は、次のコードに変わるのを待ってからコピーする
  const remaining = totpRemaining();
  if (remaining <= SWITCH_WAIT) {
    await new Promise(r => setTimeout(r, remaining * 1000 + 150));
    await refreshCodes();
  }
  if (!state.currentCode) return;
  try {
    await navigator.clipboard.writeText(state.currentCode);
  } catch (_) {
    return;
  }
  state.card.classList.add("copied");
  state.copyBtn.replaceChildren(icon("check"));
  toast(t("copied"));
  clearTimeout(state.copiedTimer);
  state.copiedTimer = setTimeout(() => {
    state.card.classList.remove("copied");
    state.copyBtn.replaceChildren(icon("copy"));
  }, 1800);
}

function buildCard(acc, remaining) {
  const card = el("div", "card");
  card.dataset.id = acc.id;

  const head = el("div", "card-head");
  const title = el("div", "card-title");
  title.append(el("div", "card-name", acc.name || acc.id));
  if (acc.host) {
    const host = el("div", "card-host");
    host.append(icon(acc.autofillEnabled ? "zap" : "globe"), el("span", "", acc.host));
    title.append(host);
  }
  head.append(avatar(acc.name), title);

  const body = el("div", "card-body");
  const codeEl = el("div", "code");
  body.append(codeEl);
  card.append(head, body);

  if (!acc.ok) {
    codeEl.className = "code error-code";
    codeEl.append(icon("alert"), el("span", "", acc.error || t("error")));
    return card;
  }

  setCode(codeEl, acc.code);
  card.title = t("copyTitle");

  const ring = buildRing();
  head.append(ring);

  const actions = el("div", "card-actions");
  const copyBtn = el("button", "icon-btn copy-btn");
  copyBtn.title = t("copy");
  copyBtn.setAttribute("aria-label", t("copy"));
  copyBtn.append(icon("copy"));
  const qrBtn = el("button", "icon-btn");
  qrBtn.title = t("qrTitle");
  qrBtn.setAttribute("aria-label", t("qrTitle"));
  qrBtn.append(icon("qr"));
  actions.append(copyBtn, qrBtn);
  body.append(actions);

  const state = { card, codeEl, ring, copyBtn, copiedTimer: null, currentCode: acc.code };
  cardState[acc.id] = state;
  setRing(state, remaining);

  card.addEventListener("click", () => copyCode(state));
  qrBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    showQrView(acc.id, acc.name);
  });
  return card;
}

function updateCard(state, acc, remaining) {
  if (!acc.ok) return;
  if (state.currentCode !== acc.code) {
    state.currentCode = acc.code;
    setCode(state.codeEl, acc.code);
  }
  setRing(state, remaining);
}

function renderAccountCards(results, remaining) {
  const empty = !results || results.length === 0;
  emptyStateEl.hidden = !empty;
  if (empty) {
    for (const id of Object.keys(cardState)) delete cardState[id];
    accountListEl.replaceChildren();
    return;
  }

  const ids = new Set(results.map(a => a.id));
  for (const card of accountListEl.querySelectorAll(".card")) {
    if (!ids.has(card.dataset.id)) {
      card.remove();
      delete cardState[card.dataset.id];
    }
  }

  results.forEach((acc, i) => {
    if (cardState[acc.id]) {
      updateCard(cardState[acc.id], acc, remaining);
    } else if (!accountListEl.querySelector(`[data-id="${CSS.escape(acc.id)}"]`)) {
      const card = buildCard(acc, remaining);
      const cards = accountListEl.querySelectorAll(".card");
      if (cards[i]) accountListEl.insertBefore(card, cards[i]);
      else accountListEl.appendChild(card);
    }
  });
}

async function refreshCodes() {
  // コード一覧が見えているときだけ取り直す
  if (codeView.hidden) return;
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "GET_ALL_TOTP_FOR_POPUP" });
  } catch (_) {
    response = { ok: false, error: t("commError") };
  }
  if (!response || !response.ok) {
    codeErrorEl.replaceChildren(icon("alert"), el("span", "", response?.error || t("codeError")));
    codeErrorEl.hidden = false;
    return;
  }
  codeErrorEl.hidden = true;
  renderAccountCards(response.results, response.remaining);
}

document.getElementById("toSettingsBtn").addEventListener("click", showSettingsView);
document.getElementById("emptyAddBtn").addEventListener("click", () => showAccountEditView(null));

// ---- Settings (account list) ----

async function renderSettingsAccountList() {
  let resp;
  try {
    resp = await chrome.runtime.sendMessage({ type: "GET_ACCOUNTS" });
  } catch (_) {
    resp = null;
  }
  const accounts = resp?.accounts || [];
  if (accounts.length === 0) {
    settingsAccountListEl.replaceChildren(el("div", "muted-note", t("noAccounts")));
    return;
  }
  settingsAccountListEl.replaceChildren(...accounts.map(acc => {
    const row = el("button", "row");
    row.title = t("edit");
    const text = el("div", "row-text");
    text.append(el("div", "row-name", acc.name || acc.targetUrl || acc.id));
    const sub = el("div", "row-sub" + (acc.autofillEnabled ? "" : " off"));
    sub.append(icon(acc.autofillEnabled ? "zap" : "zapOff"), el("span", "", hostOf(acc.targetUrl) || acc.targetUrl || ""));
    text.append(sub);
    const chev = icon("chevronRight");
    chev.classList.add("chev");
    row.append(avatar(acc.name), text, chev);
    row.addEventListener("click", () => showAccountEditView(acc));
    return row;
  }));
}

document.getElementById("addAccountBtn").addEventListener("click", () => showAccountEditView(null));
document.getElementById("backFromSettingsBtn").addEventListener("click", showCodeView);

// ---- Account edit form ----

/** 今開いているタブの https の URL（activeTab）。取れなければ "" */
async function currentTabUrl() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && tab.url.startsWith("https://")) {
      const url = new URL(tab.url);
      return url.origin + url.pathname;
    }
  } catch (_) { /* 取れない */ }
  return "";
}

useCurrentTabBtn.addEventListener("click", async () => {
  const url = await currentTabUrl();
  if (url) editTargetUrlIn.value = url;
  else showError(t("noCurrentTab"));
});

// キーの表示・非表示
function setSecretVisible(visible) {
  editSecretIn.type = visible ? "text" : "password";
  const label = t(visible ? "hideSecret" : "showSecret");
  toggleSecretBtn.title = label;
  toggleSecretBtn.setAttribute("aria-label", label);
  toggleSecretBtn.replaceChildren(icon(visible ? "eyeOff" : "eye"));
}
toggleSecretBtn.addEventListener("click", () => setSecretVisible(editSecretIn.type === "password"));

// otpauth:// を貼り付けたら、アカウント名が空のときは URI の名前を入れる
editSecretIn.addEventListener("input", () => {
  if (editNameIn.value.trim() !== "") return;
  try {
    const parsed = parseSecretInput(editSecretIn.value);
    if (parsed && parsed.label) editNameIn.value = parsed.label;
  } catch (_) { /* 保存時にエラーを出す */ }
});

function loadEditForm(account) {
  setSecretVisible(false);
  editSecretIn.value = "";
  if (account) {
    editViewTitle.textContent = t("editAccountTitle");
    editAccountIdIn.value = account.id;
    editNameIn.value = account.name || "";
    editTargetUrlIn.value = account.targetUrl || "";
    editInputSelectorIn.value = account.inputSelector || "";
    editAutofillCheck.checked = account.autofillEnabled !== false;
    editSecretIn.placeholder = t(account.hasSecret ? "secretSavedPlaceholder" : "secretPlaceholder");
    editSecretHint.textContent = t(account.hasSecret ? "secretSavedHint" : "secretHint");
    editDeleteAccountBtn.hidden = false;
  } else {
    editViewTitle.textContent = t("addAccountTitle");
    editAccountIdIn.value = "";
    editNameIn.value = "";
    editTargetUrlIn.value = "";
    editInputSelectorIn.value = "";
    editAutofillCheck.checked = true;
    editSecretIn.placeholder = t("secretPlaceholder");
    editSecretHint.textContent = t("secretHint");
    editDeleteAccountBtn.hidden = true;
    currentTabUrl().then(url => { if (url && editTargetUrlIn.value === "") editTargetUrlIn.value = url; });
  }
  // セレクタを指定しているときだけ詳細設定を開いておく
  advancedBox.open = editInputSelectorIn.value !== "";
}

editSaveBtn.addEventListener("click", async () => {
  clearStatus();
  editSaveBtn.disabled = true;

  try {
    const id              = editAccountIdIn.value || null;
    const name            = editNameIn.value.trim();
    const targetUrl       = editTargetUrlIn.value.trim();
    const inputSelector   = editInputSelectorIn.value.trim();
    const autofillEnabled = editAutofillCheck.checked;
    const rawSecret       = editSecretIn.value;

    if (!targetUrl) {
      showError(t("urlRequired"));
      return;
    }

    let originPermission;
    try {
      originPermission = createOriginPermission(targetUrl);
      const parsed = parseSecretInput(rawSecret);
      if (!parsed && !id) throw new Error(t("secretRequired"));
    } catch (err) {
      showError(err.message);
      return;
    }

    // サイトの権限は、ボタンを押した直後（ユーザーの操作の中）で求める
    const granted = await chrome.permissions.request({ origins: [originPermission] });
    if (!granted) {
      showError(t("permissionDenied"));
      return;
    }

    const response = await chrome.runtime.sendMessage({
      type: "SAVE_ACCOUNT",
      payload: { id, name, totpSecret: rawSecret, targetUrl, inputSelector, autofillEnabled }
    });

    if (response && response.ok) {
      showSettingsView();
      toast(t("saved"));
    } else {
      showError(response?.error || t("saveError"));
    }
  } catch (err) {
    showError(t("errorPrefix", [err.message]));
  } finally {
    editSaveBtn.disabled = false;
  }
});

editDeleteAccountBtn.addEventListener("click", async () => {
  clearStatus();
  if (!confirm(t("deleteConfirm"))) return;

  editDeleteAccountBtn.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: "DELETE_ACCOUNT", id: editAccountIdIn.value });
    if (response && response.ok) {
      showSettingsView();
      toast(t("deleted"));
    } else {
      showError(response?.error || t("deleteError"));
    }
  } catch (err) {
    showError(t("errorPrefix", [err.message]));
  } finally {
    editDeleteAccountBtn.disabled = false;
  }
});

document.getElementById("backFromEditBtn").addEventListener("click", showSettingsView);

// ---- Init ----

setInterval(refreshCodes, 1000);
showCodeView();
