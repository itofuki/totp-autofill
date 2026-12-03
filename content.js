"use strict";

// 対象ページの入力欄にワンタイムパスワードを入れる。送信はしない。
//   - すぐに今のコードを入れる。ただし切り替わる直前（残り 1 秒以下）なら、次のコードを待って入れる
//   - 入力欄の値が入れたときのままなら、コードが切り替わるたびに新しいコードに入れ替える
//   - 入力欄が出てくるまでページの変化を見張るが、しばらく出てこなければやめる

(function () {
  if (window.__totpAutofillLoaded) return;
  window.__totpAutofillLoaded = true;

  const WATCH_TIMEOUT_MS = 15000; // 入力欄を待つ時間
  const SWITCH_WAIT = 1;          // 残りがこれ以下（秒）なら、次のコードを待って入れる
  const MAX_REFRESHES = 20;       // 入れ替える回数の上限（約 10 分）

  let observer = null;
  let watchTimer = null;
  let debounceTimer = null;
  let busy = false;
  let done = false;
  let filledInput = null;
  let filledCode = null;
  let refreshes = 0;

  async function getTotp() {
    try {
      const resp = await chrome.runtime.sendMessage({ type: "GET_TOTP_FOR_AUTOFILL" });
      return resp && resp.ok ? resp : null;
    } catch (_) {
      return null;
    }
  }

  function isUsable(el) {
    if (!(el instanceof HTMLInputElement) || el.disabled || el.readOnly) return false;
    if (!["text", "tel", "number", "password", ""].includes(el.type)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  }

  // コードの入力欄らしい名前（id・name・autocomplete・placeholder・aria-label に含まれる語）
  const CODE_HINT = /one-time-code|otp|totp|2fa|mfa|two.?factor|verif|auth.*code|security.?code|token|passcode|code|確認コード|認証コード|ワンタイム/i;
  const NOT_CODE = /postal|zip|coupon|promo|country|area|captcha|search/i;

  /** セレクタが空のとき、コードの入力欄を自動で探す */
  function autoDetectInput() {
    const otc = Array.from(document.querySelectorAll('input[autocomplete="one-time-code"]')).find(isUsable);
    if (otc) return otc;
    return Array.from(document.querySelectorAll("input")).find(el => {
      if (!isUsable(el)) return false;
      const text = [el.id, el.name, el.autocomplete, el.placeholder, el.getAttribute("aria-label")].filter(Boolean).join(" ");
      return CODE_HINT.test(text) && !NOT_CODE.test(text);
    }) || null;
  }

  function findInput(selector) {
    if (!selector) return autoDetectInput();
    try {
      return document.querySelector(selector);
    } catch (_) {
      return null; // セレクタが不正
    }
  }

  function setValue(input, value) {
    // フレームワークが値の変化に気づけるよう、本来の setter を使って入れる
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function stopWatching() {
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(watchTimer);
    clearTimeout(debounceTimer);
  }

  /** 入れたコードが期限切れになるころ、ユーザーが触っていなければ新しいコードに入れ替える */
  function scheduleRefresh(remaining) {
    if (refreshes >= MAX_REFRESHES) return;
    setTimeout(async () => {
      if (!filledInput || !filledInput.isConnected || filledInput.value !== filledCode) return;
      const totp = await getTotp();
      if (!totp || filledInput.value !== filledCode) return;
      refreshes++;
      filledCode = totp.code;
      setValue(filledInput, totp.code);
      scheduleRefresh(totp.remaining);
    }, remaining * 1000 + 300);
  }

  async function tryAutofill() {
    if (done || busy) return;
    busy = true;
    try {
      let totp = await getTotp();
      if (!totp) {
        // このページは対象外か、キーが未設定。見張る必要もない
        done = true;
        stopWatching();
        return;
      }

      const input = findInput(totp.inputSelector);
      if (!input) return; // まだ出ていない。ページの変化を待つ
      done = true;
      stopWatching();
      if (input.value !== "") return; // 入力済みなら上書きしない

      // 切り替わる直前なら、次のコードに変わるまで待つ（最大 1 秒ほど）
      if (totp.remaining <= SWITCH_WAIT) {
        await new Promise(r => setTimeout(r, totp.remaining * 1000 + 150));
        if (input.value !== "") return;
        totp = await getTotp();
        if (!totp) return;
      }

      input.focus();
      setValue(input, totp.code);
      filledInput = input;
      filledCode = totp.code;
      scheduleRefresh(totp.remaining);
    } finally {
      busy = false;
    }
  }

  tryAutofill().then(() => {
    if (done) return;
    observer = new MutationObserver(() => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(tryAutofill, 200);
    });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
    watchTimer = setTimeout(stopWatching, WATCH_TIMEOUT_MS);
  });
})();
