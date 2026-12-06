"use strict";

// service_worker.js（importScripts）と popup.html（<script>）の両方から読み込む共通処理。

const TOTP_STEP = 30;

/** 画面の文言（_locales の messages.json）。Chrome の言語設定で日本語・英語が切り替わる */
function t(key, subs) {
  const msg = typeof chrome !== "undefined" && chrome.i18n ? chrome.i18n.getMessage(key, subs) : "";
  return msg || key;
}
const TOTP_DIGITS = 6;

// ---- URL ----

/**
 * 入力欄で Enter を押したら、そのボタンを押す（保存・書き出し・ファイルを開くなど）。
 * 日本語入力で変換を確定する Enter（isComposing / keyCode 229）では押さない
 */
function submitOnEnter(inputs, button) {
  for (const input of inputs) {
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      if (!button.disabled && !button.hidden) button.click();
    });
  }
}

function validateHttpsUrl(inputUrl) {
  let url;
  try { url = new URL(inputUrl); } catch (_) {
    throw new Error(t("errInvalidUrl"));
  }
  if (url.protocol !== "https:") throw new Error(t("errHttpsOnly"));
  return url;
}

/** chrome.permissions に渡すサイトの権限（例: https://example.com/*） */
function createOriginPermission(inputUrl) {
  return `${validateHttpsUrl(inputUrl).origin}/*`;
}

/** content script を動かすページのパターン（例: https://example.com/mfa/auth.php*） */
function createMatchPattern(inputUrl) {
  const url = validateHttpsUrl(inputUrl);
  return `${url.origin}${url.pathname || "/"}*`;
}

/** ページの URL がアカウントの対象か */
function urlMatchesAccount(pageUrl, account) {
  if (!account.autofillEnabled || !account.matchPattern || !pageUrl) return false;
  return pageUrl.startsWith(account.matchPattern.replace(/\*$/, ""));
}

// ---- シークレットキーの入力 ----

/**
 * 入力されたシークレットキーを読む。Base32 の文字列か、
 * 2段階認証の設定で出る QR コードの中身（otpauth://totp/...?secret=...）のどちらでもよい。
 * 返り値: { secret, label }（label は otpauth の名前。なければ ""）
 */
function parseSecretInput(raw) {
  const input = (raw || "").trim();
  if (input === "") return null;

  let secret = input;
  let label = "";
  if (/^otpauth:/i.test(input)) {
    let url;
    try { url = new URL(input); } catch (_) {
      throw new Error(t("errOtpauthParse"));
    }
    if (url.host.toLowerCase() !== "totp") {
      throw new Error(t("errOtpauthTotpOnly"));
    }
    const p = url.searchParams;
    const algorithm = (p.get("algorithm") || "SHA1").toUpperCase();
    const digits = Number(p.get("digits") || TOTP_DIGITS);
    const period = Number(p.get("period") || TOTP_STEP);
    if (algorithm !== "SHA1" || digits !== TOTP_DIGITS || period !== TOTP_STEP) {
      throw new Error(t("errUnsupportedParams"));
    }
    secret = p.get("secret") || "";
    if (!secret) throw new Error(t("errUriNoSecret"));
    const path = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    const issuer = p.get("issuer") || "";
    label = path || issuer;
    if (issuer && path && !path.startsWith(issuer)) label = `${issuer}: ${path}`;
  }

  const normalized = secret.replace(/[\s-]+/g, "").replace(/=+$/g, "").toUpperCase();
  if (!/^[A-Z2-7]+$/.test(normalized)) {
    throw new Error(t("errBase32"));
  }
  // TOTP のキーは 80 ビット（Base32 で 16 文字）以上。短いものは写し間違いのことが多い
  if (normalized.length < 16) throw new Error(t("errSecretShort"));
  return { secret: normalized, label };
}

// ---- TOTP ----

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32ToBytes(base32) {
  const upper = base32.toUpperCase().replace(/=+$/, "");
  let bits = 0;
  let bitCount = 0;
  const output = [];
  for (const char of upper) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) throw new Error(t("secretInvalid"));
    bits = ((bits << 5) | idx) & 0xffff;
    bitCount += 5;
    if (bitCount >= 8) {
      bitCount -= 8;
      output.push((bits >>> bitCount) & 0xff);
    }
  }
  return new Uint8Array(output);
}

async function generateTotp(secretBase32, timeMs = Date.now(), step = TOTP_STEP, digits = TOTP_DIGITS) {
  const keyBytes = base32ToBytes(secretBase32);
  if (keyBytes.length === 0) throw new Error(t("secretInvalid"));
  const counter = Math.floor(timeMs / 1000 / step);

  const counterBuffer = new ArrayBuffer(8);
  const counterView = new DataView(counterBuffer);
  counterView.setUint32(0, Math.floor(counter / 0x100000000), false);
  counterView.setUint32(4, counter >>> 0, false);

  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, counterBuffer));

  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % Math.pow(10, digits)).padStart(digits, "0");
}

/** 今のコードと、その残り秒数（同じ時刻から計算する） */
async function currentTotp(secretBase32) {
  const now = Date.now();
  const code = await generateTotp(secretBase32, now);
  const remaining = TOTP_STEP - (Math.floor(now / 1000) % TOTP_STEP);
  return { code, remaining };
}

/** 残り秒数だけ（コードは計算しない） */
function totpRemaining() {
  return TOTP_STEP - (Math.floor(Date.now() / 1000) % TOTP_STEP);
}

// Node でのテスト用
if (typeof module !== "undefined") {
  module.exports = { t, validateHttpsUrl, createOriginPermission, createMatchPattern, urlMatchesAccount, parseSecretInput, base32ToBytes, generateTotp, currentTotp };
}
