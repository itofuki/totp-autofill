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

/** キーからコードを作れるか（Base32 で、中身が空でない） */
function isUsableSecret(secret) {
  try { return !!secret && base32ToBytes(secret).length > 0; } catch (_) { return false; }
}

/** popup に渡す形（シークレットキーそのものは渡さない） */
function publicAccount(acc) {
  const { secret, ...rest } = acc;
  return { ...rest, hasSecret: !!secret, secretUsable: isUsableSecret(secret) };
}

/**
 * 同じページに当たるアカウントのうち、自動入力に使うもの。
 * いちばん細かく指定したもの（パターンが長いもの）、同じなら先に登録したもの
 */
function accountForPage(accounts, pageUrl) {
  let best = null;
  for (const acc of accounts) {
    if (!urlMatchesAccount(pageUrl, acc)) continue;
    if (!best || acc.matchPattern.length > best.matchPattern.length) best = acc;
  }
  return best;
}

// ---- バックアップ（パスワードで暗号化したファイル） ----
// 鍵はパスワードから PBKDF2（SHA-256）で作り、AES-GCM で暗号化する。
// キーを読むのも暗号化するのもここ（service worker）だけで、画面にはキーを渡さない

const BACKUP_FORMAT = "totp-autofill-backup";
const BACKUP_ITERATIONS = 600000;
const BACKUP_MIN_PASSWORD = 8;

function bytesToBase64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function base64ToBytes(b64) {
  const s = atob(b64);
  return Uint8Array.from(s, c => c.charCodeAt(0));
}

async function backupKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptBackup(accounts, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(password, salt, BACKUP_ITERATIONS);
  const plain = new TextEncoder().encode(JSON.stringify({ accounts }));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: BACKUP_ITERATIONS, salt: bytesToBase64(salt) },
    cipher: { name: "AES-GCM", iv: bytesToBase64(iv) },
    data: bytesToBase64(data)
  }, null, 2);
}

/** バックアップを開いて、登録できる形のアカウントにする（壊れたものは飛ばす） */
async function decryptBackup(text, password) {
  let file;
  try { file = JSON.parse(text); } catch (_) { throw new Error(t("backupBadFile")); }
  const iterations = file?.kdf?.iterations;
  if (file?.format !== BACKUP_FORMAT || file.version !== 1 || file.kdf?.name !== "PBKDF2" || file.kdf?.hash !== "SHA-256" ||
      file.cipher?.name !== "AES-GCM" || !Number.isInteger(iterations) || iterations < 100000 || iterations > 10000000) {
    throw new Error(t("backupBadFile"));
  }
  let salt, iv, data;
  try {
    salt = base64ToBytes(file.kdf.salt);
    iv = base64ToBytes(file.cipher.iv);
    data = base64ToBytes(file.data);
  } catch (_) {
    throw new Error(t("backupBadFile"));
  }
  let plain;
  try {
    const key = await backupKey(password || "", salt, iterations);
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  } catch (_) {
    throw new Error(t("backupWrongPassword"));
  }
  let list;
  try { list = JSON.parse(new TextDecoder().decode(plain)).accounts; } catch (_) { list = null; }
  if (!Array.isArray(list)) throw new Error(t("backupBadFile"));

  const accounts = [];
  for (const a of list) {
    try {
      const parsed = parseSecretInput(String(a.secret || ""));
      const targetUrl = String(a.targetUrl || "");
      const matchPattern = createMatchPattern(targetUrl);
      if (!parsed || !isUsableSecret(parsed.secret)) continue;
      accounts.push({
        id: typeof a.id === "string" ? a.id : "",
        name: String(a.name || "") || new URL(targetUrl).hostname,
        secret: parsed.secret,
        targetUrl,
        inputSelector: typeof a.inputSelector === "string" ? a.inputSelector : "",
        autofillEnabled: a.autofillEnabled !== false,
        matchPattern,
        pinned: !!a.pinned
      });
    } catch (_) { /* 読めないアカウントは飛ばす */ }
  }
  return accounts;
}

/** もう登録してあるもの（キーとページが同じ） */
function isDuplicate(existing, acc) {
  return existing.some(e => e.secret === acc.secret && e.matchPattern === acc.matchPattern);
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
    const matched = accountForPage(accounts, sender.url);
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
    if (!isUsableSecret(acc.secret)) return { ok: false, error: t("secretInvalid") };
    const issuer = "TOTP Autofill";
    const name = acc.name || acc.targetUrl || acc.id;
    const label = encodeURIComponent(`${issuer}:${name}`);
    const uri = `otpauth://totp/${label}?secret=${acc.secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    return { ok: true, uri };
  },

  // popup: 同じページを自動入力するほかのアカウント（保存の前に知らせる）
  async CHECK_URL_CONFLICT(message) {
    let pattern;
    try { pattern = createMatchPattern(message.targetUrl); } catch (_) { return { ok: true, others: [] }; }
    const accounts = await getAccounts();
    const others = accounts.filter(a => a.id !== message.id && a.autofillEnabled && a.matchPattern === pattern);
    if (others.length === 0) return { ok: true, others: [] };
    // 同じパターンなら先に登録したものが使われる。新しく追加するものは後ろに付く
    const selfIndex = message.id ? accounts.findIndex(a => a.id === message.id) : accounts.length;
    const winner = [...others, { id: message.id || "", index: selfIndex }]
      .map(a => ({ id: a.id, index: a.index ?? accounts.indexOf(a) }))
      .sort((x, y) => x.index - y.index)[0];
    const winnerAcc = accounts.find(a => a.id === winner.id);
    return {
      ok: true,
      others: others.map(a => a.name || a.targetUrl),
      usedName: winner.id === (message.id || "") ? null : (winnerAcc.name || winnerAcc.targetUrl)
    };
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

  // バックアップの画面: 全アカウントをパスワードで暗号化した中身
  async EXPORT_BACKUP(message) {
    const password = String(message.password || "");
    if (password.length < BACKUP_MIN_PASSWORD) return { ok: false, error: t("backupPasswordShort") };
    const accounts = (await getAccounts()).map(a => ({
      id: a.id, name: a.name, secret: a.secret, targetUrl: a.targetUrl,
      inputSelector: a.inputSelector || "", autofillEnabled: !!a.autofillEnabled, pinned: !!a.pinned
    }));
    if (accounts.length === 0) return { ok: false, error: t("backupNothing") };
    return { ok: true, text: await encryptBackup(accounts, password), count: accounts.length };
  },

  // バックアップの画面: 復元する前の確認（名前とサイトだけ返す）
  async PREVIEW_BACKUP(message) {
    const accounts = await decryptBackup(message.text, message.password);
    // 登録済みのものと、ファイルの中で前に出てきたものと同じものは「登録済み」にする（復元のときと同じ数え方）
    const seen = await getAccounts();
    const items = [];
    const origins = new Set();
    for (const a of accounts) {
      const duplicate = isDuplicate(seen, a);
      if (!duplicate) {
        seen.push(a);
        origins.add(createOriginPermission(a.targetUrl));
      }
      items.push({ name: a.name, host: new URL(a.targetUrl).hostname, duplicate });
    }
    return { ok: true, items, origins: [...origins] };
  },

  // バックアップの画面: 復元（登録済みのものは飛ばして、後ろに足す）
  async IMPORT_BACKUP(message) {
    const accounts = await decryptBackup(message.text, message.password);
    const existing = await getAccounts();
    const ids = new Set(existing.map(a => a.id));
    const added = [];
    for (const a of accounts) {
      if (isDuplicate([...existing, ...added], a)) continue;
      const id = a.id && !ids.has(a.id) ? a.id : crypto.randomUUID();
      ids.add(id);
      added.push({ ...a, id });
    }
    const newAccounts = [...existing, ...added];
    await saveAccounts(newAccounts);
    await registerAutofillContentScript(newAccounts);
    return { ok: true, added: added.length, skipped: accounts.length - added.length };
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
