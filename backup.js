"use strict";

// バックアップと復元の画面（別のタブで開く）。
// 暗号化・復号は service worker で行い、この画面にはシークレットキーを渡さない

document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = `${t("backupOpen")} - ${t("brandName")}`;
for (const e of document.querySelectorAll("[data-i18n]")) e.textContent = t(e.dataset.i18n);

const exportPassword  = document.getElementById("exportPassword");
const exportPassword2 = document.getElementById("exportPassword2");
const exportBtn       = document.getElementById("exportBtn");
const exportMsg       = document.getElementById("exportMsg");

const importFile     = document.getElementById("importFile");
const importPassword = document.getElementById("importPassword");
const openBtn        = document.getElementById("openBtn");
const importMsg      = document.getElementById("importMsg");
const previewBox     = document.getElementById("preview");
const previewTitle   = document.getElementById("previewTitle");
const previewList    = document.getElementById("previewList");
const importBtn      = document.getElementById("importBtn");

function setMsg(box, kind, text) {
  box.className = "msg " + kind;
  box.textContent = text || "";
}

function markInvalid(input, invalid) {
  input.setAttribute("aria-invalid", invalid ? "true" : "false");
  if (invalid) input.focus();
}

async function send(message) {
  try {
    const resp = await chrome.runtime.sendMessage(message);
    return resp || { ok: false, error: t("commError") };
  } catch (_) {
    return { ok: false, error: t("commError") };
  }
}

// ---- バックアップを作る ----

// パスワードの欄で Enter を押したら、書き出す・ファイルを開く
submitOnEnter([exportPassword, exportPassword2], exportBtn);
submitOnEnter([importPassword], openBtn);

exportBtn.addEventListener("click", async () => {
  markInvalid(exportPassword, false);
  markInvalid(exportPassword2, false);
  const password = exportPassword.value;
  if (password.length < 8) {
    markInvalid(exportPassword, true);
    setMsg(exportMsg, "error", t("backupPasswordShort"));
    return;
  }
  if (password !== exportPassword2.value) {
    markInvalid(exportPassword2, true);
    setMsg(exportMsg, "error", t("backupPasswordMismatch"));
    return;
  }

  exportBtn.disabled = true;
  setMsg(exportMsg, "info", t("backupWorking"));
  const resp = await send({ type: "EXPORT_BACKUP", password });
  exportBtn.disabled = false;
  if (!resp.ok) {
    setMsg(exportMsg, "error", resp.error);
    return;
  }

  const date = new Date();
  const ymd = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  const url = URL.createObjectURL(new Blob([resp.text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `totp-autofill-backup-${ymd}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);

  exportPassword.value = "";
  exportPassword2.value = "";
  setMsg(exportMsg, "ok", t("backupExported", [String(resp.count)]));
});

// ---- 復元 ----
// 1. ファイルを開いて中身（名前とサイト）を見せる  2. 「追加する」でサイトの権限を求めてから登録する

let pending = null; // { text, password, origins }

function resetPreview() {
  pending = null;
  previewBox.hidden = true;
}
importFile.addEventListener("change", () => { resetPreview(); setMsg(importMsg, "", ""); });
importPassword.addEventListener("input", resetPreview);

openBtn.addEventListener("click", async () => {
  resetPreview();
  markInvalid(importPassword, false);
  const file = importFile.files && importFile.files[0];
  if (!file) {
    setMsg(importMsg, "error", t("backupFileRequired"));
    importFile.focus();
    return;
  }
  if (!importPassword.value) {
    markInvalid(importPassword, true);
    setMsg(importMsg, "error", t("backupPasswordRequired"));
    return;
  }
  // バックアップは小さいファイル。大きすぎるものは読まない
  if (file.size > 5 * 1024 * 1024) {
    setMsg(importMsg, "error", t("backupBadFile"));
    return;
  }

  openBtn.disabled = true;
  setMsg(importMsg, "info", t("backupWorking"));
  const text = await file.text();
  const password = importPassword.value;
  const resp = await send({ type: "PREVIEW_BACKUP", text, password });
  openBtn.disabled = false;
  if (!resp.ok) {
    if (resp.error === t("backupWrongPassword")) markInvalid(importPassword, true);
    setMsg(importMsg, "error", resp.error);
    return;
  }
  setMsg(importMsg, "", "");

  const newCount = resp.items.filter(i => !i.duplicate).length;
  previewTitle.textContent = t("backupPreview", [String(resp.items.length)]);
  previewList.replaceChildren(...resp.items.map(item => {
    const li = document.createElement("li");
    if (item.duplicate) li.className = "dup";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = item.name;
    const host = document.createElement("span");
    host.className = "host";
    host.textContent = item.host;
    li.append(name, host);
    if (item.duplicate) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = t("backupAlready");
      li.append(tag);
    }
    return li;
  }));
  previewBox.hidden = false;

  if (newCount === 0) {
    importBtn.hidden = true;
    setMsg(importMsg, "info", t("backupNothingNew"));
    return;
  }
  importBtn.hidden = false;
  importBtn.textContent = t("backupImportButton", [String(newCount)]);
  pending = { text, password, origins: resp.origins };
});

importBtn.addEventListener("click", async () => {
  if (!pending) return;
  const { text, password, origins } = pending;

  // サイトの権限は、ボタンを押した直後（ユーザーの操作の中）で求める
  let granted = false;
  try {
    granted = origins.length === 0 || await chrome.permissions.request({ origins });
  } catch (_) {
    granted = false;
  }
  if (!granted) {
    setMsg(importMsg, "error", t("backupPermissionDenied"));
    return;
  }

  importBtn.disabled = true;
  setMsg(importMsg, "info", t("backupWorking"));
  const resp = await send({ type: "IMPORT_BACKUP", text, password });
  importBtn.disabled = false;
  if (!resp.ok) {
    setMsg(importMsg, "error", resp.error);
    return;
  }
  resetPreview();
  importFile.value = "";
  importPassword.value = "";
  setMsg(importMsg, "ok", t("backupImported", [String(resp.added)]));
});
