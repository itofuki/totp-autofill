"use strict";

importScripts("shared.js");

// 保存しているシークレットキーを、ページ上で動く content script から読めないようにする
// （何も設定しないと chrome.storage.local は content script からも読める）
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});

// ---- Storage helpers ----

async function getAccounts() {
  const data = await chrome.storage.local.get(["accounts"]);
  return data.accounts || [];
}

async function saveAccounts(accounts) {
  await chrome.storage.local.set({ accounts });
}

/** ピン留めしたものを先に（それ以外は登録順のまま） */
function sortPinned(accounts) {
  return [...accounts.filter(a => a.pinned), ...accounts.filter(a => !a.pinned)];
}

/** popup に渡す形（シークレットキーそのものは渡さない） */
function publicAccount(acc) {
  const { secret, ...rest } = acc;
  return { ...rest, hasSecret: !!secret };
}

// ---- Content script registration ----
// 全アカウントの matchPattern を束ねて 1 つの content script として登録する

async function registerAutofillContentScript(accounts) {
  const patterns = accounts.filter(a => a.autofillEnabled && a.matchPattern).map(a => a.matchPattern);

  try {
    await chrome.scripting.unregisterContentScripts({ ids: ["totp-autofill-content"] });
  } catch (_) {
    // まだ登録されていない
  }

  if (patterns.length === 0) return;

  await chrome.scripting.registerContentScripts([{
    id: "totp-autofill-content",
    matches: patterns,
    js: ["content.js"],
    runAt: "document_idle",
    persistAcrossSessions: true
  }]);
}

/** どのアカウントでも使わなくなったサイトの権限を外す */
async function removeUnusedPermissions(accounts) {
  const used = new Set();
  for (const a of accounts) {
    try { used.add(createOriginPermission(a.targetUrl)); } catch (_) { /* 壊れた URL は無視 */ }
  }
  const { origins = [] } = await chrome.permissions.getAll();
  const unused = origins.filter(o => !used.has(o));
  if (unused.length > 0) await chrome.permissions.remove({ origins: unused });
}

async function restoreContentScript() {
  try {
    await registerAutofillContentScript(await getAccounts());
  } catch (err) {
    console.error("[TOTP Autofill] Failed to restore content script:", err.message);
  }
}

chrome.runtime.onInstalled.addListener(restoreContentScript);
chrome.runtime.onStartup.addListener(restoreContentScript);

// ---- Message handlers ----

// ページ上の content script から受け付けるのはコードの取得だけ
const CONTENT_SCRIPT_MESSAGES = new Set(["GET_TOTP_FOR_AUTOFILL"]);

const handlers = {
  // content: 送信元ページに一致するアカウントのコードと入力欄セレクタを返す
  async GET_TOTP_FOR_AUTOFILL(message, sender) {
    const accounts = await getAccounts();
    const matched = accounts.find(acc => urlMatchesAccount(sender.url, acc));
    if (!matched) return { ok: false, error: "No account matches this URL." };
    if (!matched.secret) return { ok: false, error: t("secretNotSet") };
    const { code, remaining } = await currentTotp(matched.secret);
    // inputSelector が空なら、content script が入力欄を自動で探す
    return { ok: true, code, remaining, inputSelector: matched.inputSelector || "" };
  },

  // popup: 全アカウントのコードを返す
  async GET_ALL_TOTP_FOR_POPUP() {
    const accounts = sortPinned(await getAccounts());
    const results = await Promise.all(accounts.map(async (acc) => {
      let host = "";
      try { host = new URL(acc.targetUrl).hostname; } catch (_) { /* 壊れた URL */ }
      const base = { id: acc.id, name: acc.name, host, targetUrl: acc.targetUrl, autofillEnabled: !!acc.autofillEnabled, pinned: !!acc.pinned };
      if (!acc.secret) return { ...base, ok: false, error: t("secretNotSet") };
      try {
        const { code, remaining } = await currentTotp(acc.secret);
        return { ...base, ok: true, code, remaining };
      } catch (_) {
        // Chrome の内部のエラー（英語）は見せず、直し方がわかる言葉にする
        return { ...base, ok: false, error: t("secretInvalid") };
      }
    }));
    return { ok: true, results, remaining: totpRemaining() };
  },

  // popup: アカウント一覧（シークレットキーなし）
  async GET_ACCOUNTS() {
    return { ok: true, accounts: sortPinned(await getAccounts()).map(publicAccount) };
  },

  // popup: スマホの認証アプリに移すための QR コードの中身
  async GET_OTPAUTH_URI(message) {
    const acc = (await getAccounts()).find(a => a.id === message.id);
    if (!acc || !acc.secret) return { ok: false, error: t("secretNotSet") };
    const issuer = "TOTP Autofill";
    const name = acc.name || acc.targetUrl || acc.id;
    const label = encodeURIComponent(`${issuer}:${name}`);
    const uri = `otpauth://totp/${label}?secret=${acc.secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    return { ok: true, uri };
  },

  // popup: アカウント保存（新規 or 更新）
  async SAVE_ACCOUNT(message) {
    const { id, name, totpSecret, targetUrl, inputSelector, autofillEnabled } = message.payload || {};

    const matchPattern = createMatchPattern(targetUrl);
    const accounts = await getAccounts();
    const existing = id ? accounts.find(a => a.id === id) : null;
    if (id && !existing) return { ok: false, error: t("accountGone") };

    const parsed = parseSecretInput(totpSecret);
    const secret = parsed ? parsed.secret : (existing ? existing.secret : null);
    if (!secret) return { ok: false, error: t("secretRequired") };

    const newId = existing ? existing.id : (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    const updatedAccount = {
      id: newId,
      name: name || (parsed && parsed.label) || new URL(targetUrl).hostname,
      secret,
      targetUrl,
      inputSelector,
      autofillEnabled: !!autofillEnabled,
      matchPattern,
      pinned: existing ? !!existing.pinned : false
    };

    const newAccounts = existing
      ? accounts.map(a => (a.id === id ? updatedAccount : a))
      : [...accounts, updatedAccount];

    await saveAccounts(newAccounts);
    await registerAutofillContentScript(newAccounts);
    await removeUnusedPermissions(newAccounts).catch(() => {});
    return { ok: true, id: newId };
  },

  // popup: ピン留めの切り替え
  async SET_PINNED(message) {
    const accounts = await getAccounts();
    if (!accounts.some(a => a.id === message.id)) return { ok: false, error: t("accountGone") };
    await saveAccounts(accounts.map(a => (a.id === message.id ? { ...a, pinned: !!message.pinned } : a)));
    return { ok: true };
  },

  // popup: アカウント削除
  async DELETE_ACCOUNT(message) {
    const newAccounts = (await getAccounts()).filter(a => a.id !== message.id);
    await saveAccounts(newAccounts);
    await registerAutofillContentScript(newAccounts);
    await removeUnusedPermissions(newAccounts).catch(() => {});
    return { ok: true };
  }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = message && Object.prototype.hasOwnProperty.call(handlers, message.type) ? handlers[message.type] : null;
  if (!handler) return false;

  // この拡張機能以外からのメッセージは受け付けない。
  // ページ上で動く content script（送り主が拡張機能自身の画面でない）からは、コードの取得だけ受け付ける
  const fromExtensionPage = typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL(""));
  if (sender.id !== chrome.runtime.id || (!fromExtensionPage && !CONTENT_SCRIPT_MESSAGES.has(message.type))) {
    sendResponse({ ok: false, error: "Not allowed." });
    return false;
  }

  handler(message, sender)
    .then(sendResponse)
    .catch(err => sendResponse({ ok: false, error: err.message }));
  return true;
});
