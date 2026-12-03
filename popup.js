"use strict";

const STEP = TOTP_STEP; // shared.js
const WARN_SECONDS = 5;  // 残りがこれ以下で色を変える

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
  crosshair: '<circle cx="12" cy="12" r="10"/><path d="M22 12h-4"/><path d="M6 12H2"/><path d="M12 6V2"/><path d="M12 22v-4"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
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

// ---- アカウントの見た目（サイトのアイコンとサイト名） ----

/** 自動入力するサイトのアイコン（Chrome が覚えているファビコン。知らないサイトは Chrome の標準のアイコン） */
function siteIcon(url) {
  const box = el("div", "site-icon");
  const img = document.createElement("img");
  img.alt = "";
  img.src = chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url || "")}&size=32`);
  box.append(img);
  return box;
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
const editQrBtn            = document.getElementById("editQrBtn");
const editUrlHint          = document.getElementById("editUrlHint");
const editSelectorHint     = document.getElementById("editSelectorHint");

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
  accountListEl.dataset.order = "";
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
  if (!state.currentCode) return;
  try {
    await navigator.clipboard.writeText(state.currentCode);
  } catch (_) {
    return;
  }
  state.card.classList.add("copied");
  toast(t("copied"));
  clearTimeout(state.copiedTimer);
  state.copiedTimer = setTimeout(() => state.card.classList.remove("copied"), 1800);
}

/** ピン留めのボタン（カードの右端。留めていないときは薄い線、留めているときは塗りつぶし） */
function pinButton(acc) {
  const btn = el("button", "card-pin" + (acc.pinned ? " on" : ""));
  const label = t(acc.pinned ? "unpin" : "pin");
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.setAttribute("aria-pressed", String(!!acc.pinned));
  btn.append(icon("pin"));
  btn.addEventListener("click", async (e) => {
    e.stopPropagation(); // カードのコピーにしない
    await chrome.runtime.sendMessage({ type: "SET_PINNED", id: acc.id, pinned: !acc.pinned });
    refreshCodes();
  });
  return btn;
}

/** アカウントの編集画面を id で開く */
async function openEditById(id) {
  const response = await chrome.runtime.sendMessage({ type: "GET_ACCOUNTS" });
  const account = response?.accounts?.find(a => a.id === id);
  if (account) showAccountEditView(account);
}

/** 1 行のカード: サイトのアイコン・名前とサイト名・コード・残り時間 */
function buildCard(acc, remaining) {
  const card = el("div", "card");
  card.dataset.id = acc.id;

  const title = el("div", "card-title");
  const name = el("div", "card-name");
  name.append(el("span", "", acc.name || acc.id));
  title.append(name);
  if (acc.host) title.append(el("div", "card-host", acc.host));
  card.append(siteIcon(acc.targetUrl), title);

  if (!acc.ok) {
    const err = el("div", "error-code");
    const msg = acc.error || t("error");
    err.append(icon("alert"), el("span", "", msg));
    err.title = msg;
    card.append(err);
    // 押すと編集画面へ（キーを入れ直せる）
    card.title = t("fixInEdit");
    card.addEventListener("click", openEditById.bind(null, acc.id));
    card.append(pinButton(acc));
    return card;
  }

  const codeEl = el("div", "code");
  setCode(codeEl, acc.code);
  const ring = buildRing();
  card.append(codeEl, ring, pinButton(acc));
  card.title = t("copyTitle");

  const state = { card, codeEl, ring, copiedTimer: null, currentCode: acc.code, pinned: !!acc.pinned };
  cardState[acc.id] = state;
  setRing(state, remaining);
  card.addEventListener("click", () => copyCode(state));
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
    accountListEl.dataset.order = "";
    return;
  }

  // 並び順やピン留めが変わっていたら作り直す
  const order = results.map(a => a.id + (a.pinned ? "*" : "")).join(",");
  if (accountListEl.dataset.order !== order) {
    for (const id of Object.keys(cardState)) delete cardState[id];
    accountListEl.replaceChildren();
    accountListEl.dataset.order = order;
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
    const name = el("div", "row-name", acc.name || acc.targetUrl || acc.id);
    if (!acc.autofillEnabled) name.append(el("span", "off-tag", t("autofillOff")));
    text.replaceChildren(name, el("div", "row-sub", hostOf(acc.targetUrl) || acc.targetUrl || ""));
    const chev = icon("chevronRight");
    chev.classList.add("chev");
    row.append(siteIcon(acc.targetUrl), text, chev);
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
  if (url) {
    editTargetUrlIn.value = url;
    runCheck(fieldChecks[1], false);
  } else showError(t("noCurrentTab"));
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

// ---- 入力のチェック（欄ごとに、説明文の位置へエラーを出す） ----

/** 各欄の中身を確かめて、エラーの文言を返す（問題なければ ""）。onSave のときは空欄も確かめる */
const fieldChecks = [
  {
    input: editSecretIn,
    hint: editSecretHint,
    check(onSave) {
      if (editSecretIn.value.trim() === "") {
        return onSave && !editAccountIdIn.value ? t("secretRequired") : "";
      }
      try { parseSecretInput(editSecretIn.value); return ""; } catch (err) { return err.message; }
    }
  },
  {
    input: editTargetUrlIn,
    hint: editUrlHint,
    check(onSave) {
      const v = editTargetUrlIn.value.trim();
      if (v === "") return onSave ? t("urlRequired") : "";
      try { validateHttpsUrl(v); return ""; } catch (err) { return err.message; }
    }
  },
  {
    input: editInputSelectorIn,
    hint: editSelectorHint,
    check() {
      const v = editInputSelectorIn.value.trim();
      if (v === "") return "";
      try { document.createDocumentFragment().querySelector(v); return ""; } catch (_) { return t("errSelector"); }
    }
  }
];

function setFieldError(field, message) {
  field.input.setAttribute("aria-invalid", message ? "true" : "false");
  field.hint.classList.toggle("error", !!message);
  if (message) field.hint.replaceChildren(icon("alert"), el("span", "", message));
  else field.hint.textContent = field.hint.dataset.base || "";
}

function runCheck(field, onSave) {
  const message = field.check(onSave);
  setFieldError(field, message);
  return message;
}

for (const field of fieldChecks) {
  // 入力を終えて欄を離れたときに確かめる
  field.input.addEventListener("change", () => runCheck(field, false));
  // エラーが出ている欄は、直したらすぐ消す
  field.input.addEventListener("input", () => {
    if (field.input.getAttribute("aria-invalid") === "true") runCheck(field, false);
  });
}

/** 保存の前に全部の欄を確かめる。問題があれば最初の欄に移って false */
function checkAllFields() {
  let first = null;
  for (const field of fieldChecks) {
    if (runCheck(field, true) && !first) first = field;
  }
  // 詳細設定の中のエラーは、閉じたままだと見えないので開く
  if (editInputSelectorIn.getAttribute("aria-invalid") === "true") advancedBox.open = true;
  if (!first) return true;
  first.input.focus();
  return false;
}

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
    // 保存済みのときは、入力欄の「保存済み」の表示だけで足りるので説明は出さない
    editSecretHint.dataset.base = account.hasSecret ? "" : t("secretHint");
    editDeleteAccountBtn.hidden = false;
    editQrBtn.hidden = !account.hasSecret;
  } else {
    editViewTitle.textContent = t("addAccountTitle");
    editAccountIdIn.value = "";
    editNameIn.value = "";
    editTargetUrlIn.value = "";
    editInputSelectorIn.value = "";
    editAutofillCheck.checked = true;
    editSecretIn.placeholder = t("secretPlaceholder");
    editSecretHint.dataset.base = t("secretHint");
    editDeleteAccountBtn.hidden = true;
    editQrBtn.hidden = true;
    currentTabUrl().then(url => {
      if (url && editTargetUrlIn.value === "") {
        editTargetUrlIn.value = url;
        runCheck(fieldChecks[1], false); // https 以外のページなら、ここで知らせる
      }
    });
  }
  editUrlHint.dataset.base = t("urlHint");
  editSelectorHint.dataset.base = t("selectorHint");
  for (const field of fieldChecks) setFieldError(field, "");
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

    if (!checkAllFields()) return;
    const originPermission = createOriginPermission(targetUrl);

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
editQrBtn.addEventListener("click", () => showQrView(editAccountIdIn.value, editNameIn.value));

// ---- Init ----

setInterval(refreshCodes, 1000);
showCodeView();
