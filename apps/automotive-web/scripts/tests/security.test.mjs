import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import {
  createLoginChallenge,
  createSessionCsrfToken,
  hashSecret,
  isSameOriginRequest,
  sessionTokenHash,
  verifyLoginChallenge,
} from "../../src/lib/security.ts";
import {
  isValidAdminEmail,
  normalizeAdminEmail,
  validateAdminPassword,
} from "../../src/lib/admin-input.ts";
import { hashAdminPassword } from "../../src/lib/password-hash.ts";

test("login CSRF accepts a signed, recent challenge once fields match", () => {
  const secret = randomBytes(32);
  const now = Date.now();
  const challenge = createLoginChallenge(secret, now);

  assert.equal(verifyLoginChallenge(secret, challenge.signedCookie, challenge.token, now), true);
  assert.equal(verifyLoginChallenge(secret, challenge.signedCookie, `${challenge.token}x`, now), false);
  assert.equal(verifyLoginChallenge(randomBytes(32), challenge.signedCookie, challenge.token, now), false);
});

test("login CSRF expires and rejects future timestamps", () => {
  const secret = randomBytes(32);
  const now = Date.now();
  const challenge = createLoginChallenge(secret, now);

  assert.equal(verifyLoginChallenge(secret, challenge.signedCookie, challenge.token, now + 16 * 60_000), false);
  assert.equal(verifyLoginChallenge(secret, challenge.signedCookie, challenge.token, now - 60_000), false);
});

test("session and CSRF material is one-way and scoped to the session", () => {
  const secret = randomBytes(32);
  const token = randomBytes(32).toString("base64url");
  const sessionCsrf = createSessionCsrfToken(secret, "session-a", token);

  assert.notEqual(sessionTokenHash(token), token);
  assert.notEqual(hashSecret(sessionCsrf), sessionCsrf);
  assert.notEqual(sessionCsrf, createSessionCsrfToken(secret, "session-b", token));
});

test("mutating requests require the configured exact origin", () => {
  const origin = "https://admin.example.test";
  assert.equal(isSameOriginRequest(new Request(origin, { method: "POST", headers: { Origin: origin } }), origin), true);
  assert.equal(
    isSameOriginRequest(new Request(origin, { method: "POST", headers: { Origin: "https://attacker.example" } }), origin),
    false,
  );
  assert.equal(isSameOriginRequest(new Request(origin, { method: "POST" }), origin), false);
});

test("admin email normalization and input validation are strict", () => {
  assert.equal(normalizeAdminEmail("  ADMIN@Example.test  "), "admin@example.test");
  assert.equal(isValidAdminEmail("Admin@example.test"), true);
  assert.equal(isValidAdminEmail("admin@example.test@attacker.test"), false);
  assert.equal(isValidAdminEmail("admin@bad_domain.test"), false);
  assert.equal(validateAdminPassword("short"), "A senha deve ter pelo menos 14 bytes.");
  assert.equal(validateAdminPassword("Strong-test-password-42"), undefined);
});

test("password storage uses Argon2id and never the cleartext value", async () => {
  const password = "Strong-integration-test-password-72";
  const hash = await hashAdminPassword(password);

  assert.match(hash, /^\$argon2id\$/);
  assert.equal(hash.includes(password), false);
  assert.equal(await argon2.verify(hash, password), true);
  assert.equal(await argon2.verify(hash, "incorrect-password"), false);
});
