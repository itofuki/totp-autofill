"use strict";

// 対象ページの入力欄にワンタイムパスワードを入れる。送信はしない。
//   - すぐに今のコードを入れる。入力欄の値が入れたときのままなら、
//     コードが切り替わるたびに新しいコードに入れ替える（残りが少なくても待たない）
//   - 入力欄が出てくるまでページの変化を見張るが、しばらく出てこなければやめる

(function () {
  if (window.__totpAutofillLoaded) return;
  window.__totpAutofillLoaded = true;

  const WATCH_TIMEOUT_MS = 15000; // 入力欄を待つ時間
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

  // サイトによっては、コードが入ると自動で次へ進む（Moodle の多要素認証は、6 桁になったときの input イベントで送信する）。
  // そのしくみはページの読み込みの終わりごろに用意されることがあり、それより先に入れると気づかれない。
  // 読み込みが終わってから、入れたコードのままなら input イベントだけをもう一度送る。
  // 拡張機能が送信ボタンを押したりフォームを送信したりすることはない（進むかどうかはサイトのしくみ次第）
  // ページが次へ移り始めたら（フォームの送信・ページの移動）、それ以降は送らない（遅い回線で二重に送信されないように）
  const NOTIFY_AGAIN_MS = [500, 2000];
  let leaving = false;
  const markLeaving = () => { leaving = true; };
  document.addEventListener("submit", markLeaving, true);
  window.addEventListener("pagehide", markLeaving);
  // フォームの submit() で送られたときは submit イベントが出ないので、ページの移動（Navigation API）でも見る
  if (window.navigation) window.navigation.addEventListener("navigate", markLeaving);

  function notifyAgainAfterLoad(input, code) {
    const again = () => {
      for (const ms of NOTIFY_AGAIN_MS) {
        setTimeout(() => {
          if (leaving) return;
          if (input.isConnected && input.value === code && !input.readOnly && !input.disabled) {
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
        }, ms);
      }
    };
    if (document.readyState === "complete") again();
    else window.addEventListener("load", again, { once: true });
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
      if (leaving || !filledInput || !filledInput.isConnected || filledInput.value !== filledCode) return;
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
      const totp = await getTotp();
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

      input.focus();
      setValue(input, totp.code);
      filledInput = input;
      filledCode = totp.code;
      notifyAgainAfterLoad(input, totp.code);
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
