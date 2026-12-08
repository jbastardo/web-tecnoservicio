import crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const SESSION_COOKIE = "onprotec_admin_session";
export const PENDING_2FA_COOKIE = "onprotec_admin_2fa_pending";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 días
const PENDING_2FA_TTL_SECONDS = 10 * 60; // 10 minutos

function getSigningSecret(): string {
  const secret = (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.PABILO_WEBHOOK_SECRET ||
    process.env.PABILO_API_KEY ||
    ""
  ).trim();
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("CRITICAL: ADMIN_SESSION_SECRET is required in production.");
    }
    return "dev-only-capacitaciones-ephemeral-secret";
  }
  return secret;
}

export function generateTotpSecret(numBytes = 20): string {
  const buf = crypto.randomBytes(numBytes);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateHotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, "0");
}

export function verifyTotpCode(secret: string, code: string, window = 1): boolean {
  const cleanCode = String(code || "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(cleanCode) || !secret) return false;
  const step = Math.floor(Date.now() / 1000 / 30);
  const actualBuf = Buffer.from(cleanCode, "utf8");
  for (let delta = -window; delta <= window; delta++) {
    const expected = generateHotp(secret, step + delta);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(issuer: string, accountEmail: string, secret: string): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export function hashAdminPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyAdminPassword(plain: string, stored: string): { valid: boolean; needsUpgrade: boolean } {
  if (!plain || !stored) return { valid: false, needsUpgrade: false };
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, hashHex] = parts;
    try {
      const expected = Buffer.from(hashHex, "hex");
      const actual = crypto.scryptSync(plain, salt, 64);
      if (expected.length !== actual.length) return { valid: false, needsUpgrade: false };
      return { valid: crypto.timingSafeEqual(expected, actual), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }
  const a = Buffer.from(plain, "utf8");
  const b = Buffer.from(stored, "utf8");
  if (a.length !== b.length) return { valid: false, needsUpgrade: false };
  return { valid: crypto.timingSafeEqual(a, b), needsUpgrade: true };
}

function signJwt(payloadObj: Record<string, any>, ttlSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ ...payloadObj, iat: now, exp: now + ttlSeconds })
  ).toString("base64url");
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

function verifyJwt<T>(token: string): T | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [h, p, s] = parts;
    const expected = crypto.createHmac("sha256", getSigningSecret()).update(`${h}.${p}`).digest();
    const actual = Buffer.from(s, "base64url");
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export interface SignedAdminSession {
  purpose: "admin_session";
  id: number;
  username: string;
  email: string;
  name: string;
  role: string;
  iat: number;
  exp: number;
}

export interface SignedPending2fa {
  purpose: "pending_2fa";
  id: number;
  email: string;
  iat: number;
  exp: number;
}

export function signAdminSessionToken(user: {
  id: number;
  username: string;
  email: string;
  name: string;
  role: string;
}): string {
  return signJwt(
    {
      purpose: "admin_session",
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    SESSION_TTL_SECONDS
  );
}

export function verifyAdminSessionToken(token: string): SignedAdminSession | null {
  const parsed = verifyJwt<SignedAdminSession>(token);
  if (!parsed || parsed.purpose !== "admin_session") return null;
  return parsed;
}

export function signPending2faToken(user: { id: number; email: string }): string {
  return signJwt(
    {
      purpose: "pending_2fa",
      id: user.id,
      email: user.email,
    },
    PENDING_2FA_TTL_SECONDS
  );
}

export function verifyPending2faToken(token: string): SignedPending2fa | null {
  const parsed = verifyJwt<SignedPending2fa>(token);
  if (!parsed || parsed.purpose !== "pending_2fa") return null;
  return parsed;
}
