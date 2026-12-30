"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { generateTotp, parseSecretInput, createMatchPattern, urlMatchesAccount } = require("../shared.js");

// RFC 6238 付録 B の SHA-1 の例（キーは "12345678901234567890"、8 桁）
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test("RFC 6238 の例と同じコードになる", async () => {
  for (const [seconds, want] of [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ]) {
    assert.equal(await generateTotp(RFC_SECRET, seconds * 1000, 30, 8), want);
    assert.equal(await generateTotp(RFC_SECRET, seconds * 1000), want.slice(2));
  }
});

test("シークレットキーと otpauth の URL を読む", () => {
  assert.equal(parseSecretInput(" "), null);
  assert.equal(parseSecretInput("jbsw y3dp-ehpk 3pxp").secret, "JBSWY3DPEHPK3PXP");
  assert.deepEqual(parseSecretInput("otpauth://totp/me?secret=JBSWY3DPEHPK3PXP&issuer=Example"), {
    secret: "JBSWY3DPEHPK3PXP",
    label: "Example: me",
  });
});

test("使えないキーを断る", () => {
  assert.throws(() => parseSecretInput("JBSWY3DP"), /errSecretShort/);
  assert.throws(() => parseSecretInput("JBSWY3DPEHPK3PX1"), /errBase32/);
  assert.throws(() => parseSecretInput("otpauth://hotp/me?secret=JBSWY3DPEHPK3PXP"), /errOtpauthTotpOnly/);
  assert.throws(() => parseSecretInput("otpauth://totp/me?secret=JBSWY3DPEHPK3PXP&digits=8"), /errUnsupportedParams/);
});

test("対象のページにだけ入力する", () => {
  const account = { autofillEnabled: true, matchPattern: createMatchPattern("https://example.com/mfa?x=1") };
  assert.equal(urlMatchesAccount("https://example.com/mfa/auth", account), true);
  assert.equal(urlMatchesAccount("https://example.com/other", account), false);
  assert.equal(urlMatchesAccount("https://example.com.evil.test/mfa", account), false);
  assert.equal(urlMatchesAccount("https://example.com/mfa", { ...account, autofillEnabled: false }), false);
});
