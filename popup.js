"use strict";

const STEP = TOTP_STEP; // shared.js

// ---- 画面の文言（日本語・英語） ----

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle);
for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = t(el.dataset.i18nPlaceholder);

function emptyState(lines, style) {
  const div = document.createElement("div");
  div.className = "empty-state";
  if (style) div.style.cssText = style;
  lines.forEach((line, i) => {
    if (i > 0) div.appendChild(document.createElement("br"));
    div.appendChild(document.createTextNode(line));
  });
  return div;
}

const QR_ICON_SVG = `<svg viewBox="0 0 448 512" width="18" height="18" fill="#1a2456"><path d="M0 224h192V32H0v192zM64 96h64v64H64V96zm192-64v192h192V32H256zm128 128h-64V96h64v64zM0 480h192V288H0v192zm64-128h64v64H64v-64zm352-64h32v128h-96v-32h-32v96h-64V288h96v32h64v-32zm0 160h32v32h-32v-32zm-64 0h32v32h-32v-32z"></path></svg>`;

// ---- Element references ----

// Code view
const codeView        = document.getElementById("codeView");
const accountListEl   = document.getElementById("accountList");
const codeErrorEl     = document.getElementById("codeError");
const remainingEl     = document.getElementById("remaining");
const toSettingsBtn   = document.getElementById("toSettingsBtn");

// Settings view
const settingsView          = document.getElementById("settingsView");
const settingsAccountListEl = document.getElementById("settingsAccountList");
const addAccountBtn         = document.getElementById("addAccountBtn");
const backFromSettingsBtn   = document.getElementById("backFromSettingsBtn");
const settingsStatusEl      = document.getElementById("settingsStatus");

// Account edit view
const accountEditView       = document.getElementById("accountEditView");
const editViewTitle         = document.getElementById("editViewTitle");
const editAccountIdIn       = document.getElementById("editAccountId");
const editNameIn            = document.getElementById("editName");
const editSecretIn          = document.getElementById("editSecret");
const editSecretHint        = document.getElementById("editSecretHint");
const editTargetUrlIn       = document.getElementById("editTargetUrl");
const editInputSelectorIn   = document.getElementById("editInputSelector");
const editAutofillCheck     = document.getElementById("editAutofillEnabled");
const editSaveBtn           = document.getElementById("editSaveBtn");
const editDeleteAccountBtn  = document.getElementById("editDeleteAccountBtn");
const editStatusEl          = document.getElementById("editStatus");
const backFromEditBtn       = document.getElementById("backFromEditBtn");

// QR modal overlay
const qrOverlay = document.getElementById("qrOverlay");
const qrCanvas  = document.getElementById("qrCanvas");
const qrErrorEl = document.getElementById("qrError");

// Per-card state preserved across refreshes (keyed by account id)
const cardState = {};  // id -> { codeEl, qrBtn, copiedLabelEl, bar, copiedTimer, isCopied, currentCode }

// ---- Views ----

function showCodeView() {
  codeView.hidden = false;
  settingsView.hidden = true;
  accountEditView.hidden = true;
  qrOverlay.hidden = true;
  refreshCodes();
}

function showSettingsView() {
  codeView.hidden = true;
  settingsView.hidden = false;
  accountEditView.hidden = true;
  qrOverlay.hidden = true;
  // Clear card state cache since DOM is reset when leaving code view
  for (const id of Object.keys(cardState)) delete cardState[id];
  accountListEl.innerHTML = "";
  renderSettingsAccountList();
  clearStatus(settingsStatusEl);
}

function showAccountEditView(account = null) {
  codeView.hidden = true;
  settingsView.hidden = true;
  accountEditView.hidden = false;
  qrOverlay.hidden = true;
  loadEditForm(account);
  clearStatus(editStatusEl);
}

// QR code is shown as a modal overlay on top of whichever view is active —
// it does not replace/hide the underlying view.
// シークレットキーは popup に置かず、QR コードの中身（otpauth://）だけを service worker から受け取る
async function showQrView(accountId) {
  let resp;
  try {
    resp = await chrome.runtime.sendMessage({ type: "GET_OTPAUTH_URI", id: accountId });
  } catch (_) {
    resp = null;
  }
  qrOverlay.hidden = false;
  qrErrorEl.hidden = true;
  const ok = resp && resp.ok && drawQRCode(qrCanvas, resp.uri, { scale: 5, margin: 2 });
  if (!ok) {
    qrErrorEl.textContent = resp && !resp.ok
      ? (resp.error || t("qrError"))
      : t("qrTooLong");
    qrErrorEl.hidden = false;
    qrCanvas.width = 0;
    qrCanvas.height = 0;
  }
}

function closeQrView() {
  qrOverlay.hidden = true;
}

// Clicking anywhere on the QR screen — including the QR code itself — closes it
qrOverlay.addEventListener("click", closeQrView);

// ---- Status helpers ----

function showStatus(el, msg, type) {
  el.textContent = msg;
  el.className = "status " + type;
}

function clearStatus(el) {
  el.textContent = "";
  el.className = "status";
}

// ---- Code view ----

function buildCard(acc, remaining) {
  const isWarning = remaining <= 5;

  const card = document.createElement("div");
  card.className = "account-card";
  card.dataset.id = acc.id;

  const nameEl = document.createElement("div");
  nameEl.className = "account-name";
  nameEl.textContent = acc.name || acc.id;

  const codeEl = document.createElement("div");

  const copiedLabelEl = document.createElement("div");
  copiedLabelEl.className = "copied-label";
  copiedLabelEl.hidden = true;

  const progressWrap = document.createElement("div");
  progressWrap.className = "progress-wrap";
  const bar = document.createElement("div");
  bar.className = "progress-bar" + (isWarning ? " warning" : "");
  bar.style.width = `${Math.round((remaining / STEP) * 100)}%`;
  progressWrap.appendChild(bar);

  card.appendChild(nameEl);
  card.appendChild(codeEl);

  if (acc.ok) {
    codeEl.className = "account-code";
    codeEl.textContent = acc.code.slice(0, 3) + " " + acc.code.slice(3);
    card.title = t("copyTitle");
    card.appendChild(progressWrap);

    // QR icon button: a real QR-code finder pattern (the nested squares found
    // in the corners of every QR code) drawn as crisp SVG, on a soft badge.
    const qrBtn = document.createElement("button");
    qrBtn.className = "card-qr-btn";
    qrBtn.title = t("qrTitle");
    qrBtn.innerHTML = QR_ICON_SVG;
    qrBtn.addEventListener("click", (e) => {
      e.stopPropagation(); // avoid triggering the card's copy handler
      showQrView(acc.id);
    });
    card.appendChild(qrBtn);
    card.appendChild(copiedLabelEl);

    const state = { card, codeEl, qrBtn, copiedLabelEl, bar, copiedTimer: null, isCopied: false, currentCode: acc.code };
    cardState[acc.id] = state;

    card.addEventListener("click", async () => {
      if (!state.currentCode) return;
      try {
        await navigator.clipboard.writeText(state.currentCode);
      } catch (_) {
        return;
      }
      // Show copied state — independent of the 1s refresh timer
      state.isCopied = true;
      card.classList.add("copied");
      state.qrBtn.hidden = true;
      state.copiedLabelEl.hidden = false;
      state.copiedLabelEl.textContent = t("copied");
      clearTimeout(state.copiedTimer);
      state.copiedTimer = setTimeout(() => {
        state.isCopied = false;
        card.classList.remove("copied");
        state.copiedLabelEl.hidden = true;
        state.qrBtn.hidden = false;
      }, 2000);
    });
  } else {
    codeEl.className = "account-code error-code";
    codeEl.textContent = acc.error || t("error");
  }

  return card;
}

function updateCard(state, acc, remaining) {
  // Update code text and progress bar without touching copied state
  if (acc.ok) {
    state.currentCode = acc.code;
    state.codeEl.textContent = acc.code.slice(0, 3) + " " + acc.code.slice(3);

    const isWarning = remaining <= 5;
    state.bar.style.width = `${Math.round((remaining / STEP) * 100)}%`;
    state.bar.className = "progress-bar" + (isWarning ? " warning" : "");
  }
}

function renderAccountCards(results, remaining) {
  if (!results || results.length === 0) {
    accountListEl.replaceChildren(emptyState([t("emptyAccounts1"), t("emptyAccounts2")]));
    for (const id of Object.keys(cardState)) delete cardState[id];
    remainingEl.textContent = "";
    return;
  }

  const isWarning = remaining <= 5;
  remainingEl.textContent = t("remaining", [String(remaining)]);
  remainingEl.className = isWarning ? "warning" : "";

  // Build the set of IDs in the current result
  const resultIds = results.map(a => a.id);

  // Remove cards for deleted accounts
  for (const id of Object.keys(cardState)) {
    if (!resultIds.includes(id)) {
      const el = accountListEl.querySelector(`[data-id="${id}"]`);
      if (el) el.remove();
      delete cardState[id];
    }
  }

  results.forEach((acc, i) => {
    if (cardState[acc.id]) {
      // Card already exists — update in place
      updateCard(cardState[acc.id], acc, remaining);
    } else {
      // New card — insert at correct position
      const card = buildCard(acc, remaining);
      const existingCards = accountListEl.querySelectorAll(".account-card");
      if (existingCards[i]) {
        accountListEl.insertBefore(card, existingCards[i]);
      } else {
        accountListEl.appendChild(card);
      }
    }
  });

  // Remove empty-state if it exists alongside real cards
  const emptyEl = accountListEl.querySelector(".empty-state");
  if (emptyEl) emptyEl.remove();
}

async function refreshCodes() {
  // コード表示画面が見えているときだけ取り直す
  if (codeView.hidden) return;
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "GET_ALL_TOTP_FOR_POPUP" });
  } catch (_) {
    codeErrorEl.textContent = t("commError");
    codeErrorEl.hidden = false;
    return;
  }

  codeErrorEl.hidden = true;

  if (!response || !response.ok) {
    codeErrorEl.textContent = response?.error || t("codeError");
    codeErrorEl.hidden = false;
    return;
  }

  renderAccountCards(response.results, response.remaining);
}

toSettingsBtn.addEventListener("click", () => {
  showSettingsView();
});

// ---- Settings account list ----

function renderSettingsAccountList() {
  settingsAccountListEl.innerHTML = "";

  chrome.runtime.sendMessage({ type: "GET_ACCOUNTS" }, (resp) => {
    const accounts = resp?.accounts || [];

    if (accounts.length === 0) {
      settingsAccountListEl.replaceChildren(emptyState([t("noAccounts")], "padding:12px 0 8px"));
      return;
    }

    accounts.forEach(acc => {
      const row = document.createElement("div");
      row.className = "settings-account-row";

      const nameEl = document.createElement("span");
      nameEl.className = "settings-account-name";
      nameEl.textContent = acc.name || acc.targetUrl || acc.id;

      const editBtn = document.createElement("button");
      editBtn.textContent = t("edit");
      editBtn.style.fontSize = "12px";
      editBtn.style.padding = "4px 10px";
      editBtn.addEventListener("click", () => showAccountEditView(acc));

      row.appendChild(nameEl);
      row.appendChild(editBtn);
      settingsAccountListEl.appendChild(row);
    });
  });
}

addAccountBtn.addEventListener("click", () => {
  showAccountEditView(null);
});

backFromSettingsBtn.addEventListener("click", () => {
  showCodeView();
});

// ---- Account edit form ----

const SECRET_PLACEHOLDER = t("secretPlaceholder");
const SECRET_HINT = t("secretHint");

/** アカウントを追加するとき、今開いているタブの https の URL を最初に入れる（activeTab） */
async function prefillUrlFromActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && tab.url.startsWith("https://") && editTargetUrlIn.value === "") {
      const url = new URL(tab.url);
      editTargetUrlIn.value = url.origin + url.pathname;
    }
  } catch (_) { /* 取れなければ空のまま */ }
}

// otpauth:// を貼り付けたら、アカウント名が空のときは URI の名前を入れる
editSecretIn.addEventListener("input", () => {
  if (editNameIn.value.trim() !== "") return;
  try {
    const parsed = parseSecretInput(editSecretIn.value);
    if (parsed && parsed.label) editNameIn.value = parsed.label;
  } catch (_) { /* 保存時にエラーを出す */ }
});

function loadEditForm(account) {
  if (account) {
    editViewTitle.textContent = t("editAccountTitle");
    editAccountIdIn.value = account.id;
    editNameIn.value = account.name || "";
    editTargetUrlIn.value = account.targetUrl || "";
    editInputSelectorIn.value = account.inputSelector || "";
    editAutofillCheck.checked = account.autofillEnabled !== false;
    editSecretIn.value = "";
    if (account.hasSecret) {
      editSecretIn.placeholder = t("secretSavedPlaceholder");
      editSecretHint.textContent = t("secretSavedHint");
    } else {
      editSecretIn.placeholder = SECRET_PLACEHOLDER;
      editSecretHint.textContent = SECRET_HINT;
    }
    editDeleteAccountBtn.hidden = false;
  } else {
    editViewTitle.textContent = t("addAccountTitle");
    editAccountIdIn.value = "";
    editNameIn.value = "";
    editSecretIn.value = "";
    editSecretIn.placeholder = SECRET_PLACEHOLDER;
    editSecretHint.textContent = SECRET_HINT;
    editTargetUrlIn.value = "";
    editInputSelectorIn.value = "";
    prefillUrlFromActiveTab();
    editAutofillCheck.checked = true;
    editDeleteAccountBtn.hidden = true;
  }
}

editSaveBtn.addEventListener("click", async () => {
  clearStatus(editStatusEl);
  editSaveBtn.disabled = true;

  try {
    const id            = editAccountIdIn.value || null;
    const name          = editNameIn.value.trim();
    const targetUrl     = editTargetUrlIn.value.trim();
    const inputSelector = editInputSelectorIn.value.trim();
    const autofillEnabled = editAutofillCheck.checked;
    const rawSecret     = editSecretIn.value;

    if (!targetUrl) {
      showStatus(editStatusEl, t("urlRequired"), "error");
      return;
    }

    let originPermission;
    try {
      originPermission = createOriginPermission(targetUrl);
      const parsed = parseSecretInput(rawSecret);
      if (!parsed && !id) throw new Error(t("secretRequired"));
    } catch (err) {
      showStatus(editStatusEl, err.message, "error");
      return;
    }

    const granted = await chrome.permissions.request({ origins: [originPermission] });
    if (!granted) {
      showStatus(editStatusEl, t("permissionDenied"), "error");
      return;
    }

    const response = await chrome.runtime.sendMessage({
      type: "SAVE_ACCOUNT",
      payload: { id, name, totpSecret: rawSecret, targetUrl, inputSelector, autofillEnabled }
    });

    if (response && response.ok) {
      showSettingsView();
      showStatus(settingsStatusEl, t("saved"), "success");
    } else {
      showStatus(editStatusEl, response?.error || t("saveError"), "error");
    }
  } catch (err) {
    showStatus(editStatusEl, t("errorPrefix", [err.message]), "error");
  } finally {
    editSaveBtn.disabled = false;
  }
});

editDeleteAccountBtn.addEventListener("click", async () => {
  clearStatus(editStatusEl);
  if (!confirm(t("deleteConfirm"))) return;

  editDeleteAccountBtn.disabled = true;
  try {
    const id = editAccountIdIn.value;
    const response = await chrome.runtime.sendMessage({ type: "DELETE_ACCOUNT", id });
    if (response && response.ok) {
      showSettingsView();
      showStatus(settingsStatusEl, t("deleted"), "success");
    } else {
      showStatus(editStatusEl, response?.error || t("deleteError"), "error");
    }
  } catch (err) {
    showStatus(editStatusEl, t("errorPrefix", [err.message]), "error");
  } finally {
    editDeleteAccountBtn.disabled = false;
  }
});

backFromEditBtn.addEventListener("click", () => {
  showSettingsView();
});

// ---- Init ----

setInterval(refreshCodes, 1000);
showCodeView();
