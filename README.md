# TOTP Autofill

ワンタイムパスワード（TOTP）を表示し、指定したログインページの入力欄に自動で入力する Chrome 拡張機能です。キーはこの端末の中だけに保存し、外部には一切送りません。画面は日本語と英語に対応しています（Chrome の言語設定で切り替わります）。

A Chrome extension that shows your one-time passwords (TOTP) and fills them into the sign-in page you choose. Keys stay on your device and are never sent anywhere. Available in English and Japanese. [English summary below](#english).

- プライバシーポリシー / Privacy policy: https://itofuki.github.io/totp-autofill/privacy-policy.html
- 動作を試すテスト用ページ / Test page: https://itofuki.github.io/totp-autofill/demo.html （テスト用シークレットキー / test secret `JBSWY3DPEHPK3PXP`）
- ご質問・不具合の報告 / Questions and bug reports: [Issues](https://github.com/itofuki/totp-autofill/issues)

---

## ファイル構成

```
totp_autofill_extension/
├─ manifest.json      — 拡張機能の定義 (Manifest V3)
├─ _locales/          — 画面の文言（ja: 日本語, en: 英語）
├─ shared.js          — 共通処理（TOTP生成・シークレットキー/URLの読み取り・文言）。service worker と popup の両方で使う
├─ service_worker.js  — 設定の保存・content script の登録・コードの受け渡し
├─ content.js         — 対象ページへの自動入力処理（入力欄の自動検出を含む）
├─ popup.html         — popup画面HTML（コード表示＋設定画面）
├─ popup.js           — popup画面ロジック
├─ qrcode.js          — QRコードの描画（スマホの認証アプリへ移す用）
├─ backup.html / backup.js — バックアップと復元の画面（別のタブで開く）
├─ icons/             — 拡張機能のアイコン
├─ docs/              — プライバシーポリシーとテスト用ページ（GitHub Pages で公開。拡張機能のパッケージには入れない）
├─ test/              — テスト（`node --test test/*.test.js`。拡張機能のパッケージには入れない）
└─ README.md
```

---

## 開発中の読み込み方法

1. `chrome://extensions` を開く
2. 右上の「デベロッパーモード」をONにする
3. 「パッケージ化されていない拡張機能を読み込む」をクリックし、このフォルダを選ぶ

ファイルを更新したときは、`chrome://extensions` でこの拡張機能の再読み込みボタン（↻）を押してください。

---

## アカウントの追加方法

1. 確認コードを入力するページ（2段階認証のページ）を開いた状態で、拡張機能アイコンをクリックする
2. 右上の歯車（設定）を押し、「＋ アカウントを追加」を押す
3. **TOTPシークレットキー** を入力する。次のどちらでもよい
   - Base32形式のキー（例: `JBSW Y3DP EHPK 3PXP`。空白やハイフンは無視されます）
   - 2段階認証の設定で出るQRコードの中身（`otpauth://totp/...?secret=...`）。アカウント名が空なら、URIの名前が入ります
4. **自動入力するページのURL** を確かめる（今開いているページのURLが最初に入ります）
5. **入力欄セレクタ** はふつう空欄のままでよい（コードの入力欄を自動で探します）。うまく入らないときだけ CSS セレクタ（例: `#otp`）を入れる
6. 「保存」を押し、ブラウザの権限確認ダイアログで「許可」を選ぶ

対応しているのは 6桁・30秒・SHA1 のTOTPです（ほとんどのサービスがこの形式です）。

### 入力欄の自動検出

入力欄セレクタが空のときは、次の順で入力欄を探します。

1. `autocomplete="one-time-code"` の入力欄
2. id・name・placeholder などに `otp`・`2fa`・`mfa`・`verification`・`code`・`token`・「確認コード」などを含む入力欄（郵便番号・クーポンなどは除く）

見えていない・無効な入力欄には入れません。

---

## popup画面

### コード表示画面

- アカウントごとに1行で、サイトのアイコン（Chrome が覚えているファビコン。開いたことのないサイトは標準のアイコン）・アカウント名とサイト名・6桁コード・残り秒数のリング（残り5秒以下でオレンジ色）を表示。1件ずつ読みやすい大きさで、8件ほどまでスクロールなしで表示できる
- カードを押すとコードをコピー。キーボードでも、Tab でカードを選んで Enter（またはスペース）でコピーできる
- カードの右端のピンを押すとピン留め（いちばん上に表示）。留めていないときは薄い線のピン、留めているときは塗りつぶしたピンで、もう一度押すと解除

### 設定画面

- 登録したアカウントの一覧（押すと編集。自動入力をオフにしたアカウントには「自動入力オフ」と表示）と「＋ アカウントを追加」
- 編集画面: アカウント名（任意。空欄なら otpauth の名前かサイト名）・シークレットキー（目のボタンで表示・非表示。保存済みの場合は変更するときだけ入力）・自動入力するページのURL（照準のボタンで今開いているページのURLを入れる）・自動入力のスイッチ・詳細設定（入力欄セレクタ）・保存・削除。ポップアップの高さ（最大600px）に収まり、スクロールせずに使える
- 編集画面のシークレットキーの下の「QRコードを表示（スマホに移す）」: スマホの認証アプリ（Google Authenticator など）に移すためのQRコードを表示。外側か × で閉じる。保存したキーが正しくないときは出さない
- ほかのアカウントと同じページを自動入力するときは、URLの欄の下に「どちらのコードが入るか」を表示し、保存する前にも確認する
- 保存すると、いちばん上の画面（コードの一覧）に戻る
- 入力欄で Enter を押すと、その画面のボタンが押される（編集画面は「保存」、バックアップは「書き出す」「ファイルを開く」）。日本語入力の確定の Enter では押されない
- 削除するとき、変更を保存せずに戻るときは、画面の中で確認する
- 入力の途中でポップアップが閉じても（ほかのタブを押したときなど）、開き直すと続きから入力できる。入力中の内容は `chrome.storage.session`（メモリの中だけ。ディスクには書かない）に置き、保存・削除・戻る・10 分たったとき・ブラウザを閉じたときに消す
- 「バックアップと復元」: 別のタブで開く（下の「バックアップ」を参照）。拡張機能のオプションページでもあるので、ツールバーのアイコンを右クリック →「オプション」からも開ける

### バックアップ

- **書き出し**: 全アカウント（シークレットキーを含む）を、パスワード（8文字以上）で暗号化した1つのファイル（`totp-autofill-backup-日付.json`）に保存する。暗号化は PBKDF2（SHA-256・60万回）で作った鍵の AES-GCM
- **復元**: ファイルとパスワードを入れると、中のアカウント（名前とサイト）を一覧で見せる。「〇件を追加する」を押すと、必要なサイトの権限を求めてから追加する。登録済み（キーとページが同じ）のものは飛ばす
- パスワードを忘れると復元できない。ファイルはパスワードを知っている人なら開けるので、人に渡さない

---

## 自動入力の動き

- 対象URLのページで入力欄が見つかると、コードを入れます（**送信はしません**）
  - コードが入ると自動で次へ進むサイト（Moodle の多要素認証など）では、そのまま次へ進みます。サイトのしくみが読み込みの終わりごろに用意されても気づけるよう、読み込みが終わってから入力の知らせ（input イベント）をもう一度送ります。ページが次へ移り始めたら（送信・ページの移動）それ以降は送らないので、二重に送信されることはありません。拡張機能がボタンを押したりフォームを送信したりはしません
- 1つのページに当てはまるアカウントが複数あるときは、URLをいちばん細かく指定したもの（同じなら先に登録したもの）を使います
- 入力欄に値がすでにあるときは上書きしません
- 入力欄があとから表示されるページでも、15秒まで待って入れます
- 待たずにすぐ今のコードを入れます。入力欄の値が入れたときのままなら、コードが切り替わるたびに新しいコードへ入れ替えます（約10分まで）。自分で書き換えた値は変えません

---

## セキュリティ

- この拡張機能はTOTPシークレットキーをブラウザ内（`chrome.storage.local`）に保存します。そのため、**2段階認証の安全性を下げる可能性があります**。**共用PCでは使用しないでください。**
- **利用先サービスや所属先の規約に反しない範囲で使用してください。**
- 外部へのAPI通信は一切行いません。TOTPコードおよびシークレットキーはコンソールに出力されません。
- シークレットキーを扱うのは service worker だけです。
  - 保存領域は拡張機能自身の画面からしか読めないようにしています（ページ上で動く content script からは読めません）。
  - content script が受け取れるのは、そのページ用の今のコードと入力欄セレクタだけです。設定の変更・削除・一覧の取得はできません。
  - popup にもシークレットキーそのものは渡さず、QRコードを表示するときだけその中身を受け取ります。
  - バックアップの暗号化・復号も service worker で行い、バックアップの画面にはキーを渡しません。
- サイトの権限は、アカウントを保存するときにそのサイトの分だけ求めます。使わなくなったサイトの権限は自動で外します。
- 今開いているタブのURLは、アカウントを追加する画面の初期値にするためだけに読みます（`activeTab`）。
- サイトのアイコンは、Chrome が端末に覚えているファビコンを表示するだけです（`favicon`）。拡張機能がどこかから取ってくることはありません。

---

## 既知の制限

- 6桁・30秒・SHA1以外のTOTP（8桁、60秒、SHA256など）には対応していません
- QRコードの画像の読み取りには対応していません（QRコードの中身の `otpauth://` を貼り付けてください）
- 自動送信は意図的に実装していません
- httpsのURLのみ登録できます（http・file://・chrome:// 等は登録不可）

---

## English

**TOTP Autofill** shows your one-time passwords and fills them into the sign-in page you choose.

- **Add an account**: open the page where you enter the verification code, click the extension icon → gear → "+ Add account". Paste the Base32 secret key or the `otpauth://totp/...` URI from the setup QR code. The current tab's URL is filled in for you. Leave the input field selector blank to detect the code field automatically.
- **Autofill**: on the registered page, the current code is filled in right away and refreshed each time it changes, as long as you have not edited it. The form is never submitted for you.
- **Popup**: shows each account's code and the seconds left. Click a card (or Tab to it and press Enter) to copy the code. Click the pin at the right end of a card to keep it at the top. The QR button on the edit screen moves the key to an authenticator app on your phone. If two accounts fill the same page, the edit screen says which one is used.
- **Backup**: "Backup & restore" in the account list saves all accounts to one file encrypted with your password (PBKDF2-SHA-256 + AES-GCM), and restores them on another computer. Accounts you already have are skipped.
- **Privacy**: keys are stored only in `chrome.storage.local` on your device (while you are typing in the add/edit form, the unsaved input is kept in memory in `chrome.storage.session` for up to 10 minutes so it survives the popup closing). The extension makes no network requests. Only the service worker reads the keys; content scripts receive just the current code for their page.
- **Limits**: 6-digit, 30-second, SHA1 TOTP only; https pages only.
- **Caution**: storing keys in the browser can weaken two-step verification. Do not use it on shared computers.
