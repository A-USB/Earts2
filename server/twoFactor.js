const crypto = require('crypto');

// Two-step verification with authenticator apps (TOTP, RFC 6238) using only Node's crypto.
// Secrets are encrypted at rest; backup codes are stored as keyed hashes and work once.

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 secret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

const generateSecret = () => base32Encode(crypto.randomBytes(20)); // 160-bit, as recommended

function hotp(secretBuffer, counter, digits = 6) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuffer).update(message).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

const timeStep = (now = Date.now(), period = 30) => Math.floor(now / 1000 / period);

/**
 * Checks a 6-digit code against the secret, allowing one 30-second step either side for clock drift.
 * Returns the matched time step, or null. A step at or before lastUsedStep is rejected so a code works only once.
 */
function verifyTotp(secretBase32, code, { now = Date.now(), window = 1, lastUsedStep = null } = {}) {
  const given = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(given)) return null;
  const secret = base32Decode(secretBase32);
  const current = timeStep(now);
  let matched = null;
  for (let step = current - window; step <= current + window; step += 1) {
    const expected = Buffer.from(hotp(secret, step));
    const candidate = Buffer.from(given);
    if (expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate)) matched = step;
  }
  if (matched === null) return null;
  if (lastUsedStep !== null && lastUsedStep !== undefined && matched <= lastUsedStep) return null;
  return matched;
}

const otpauthUrl = ({ secret, account, issuer = 'Earts' }) =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// ---- encryption of the secret at rest (AES-256-GCM, key derived from the server secret) ----
const deriveKey = (serverSecret) => crypto.scryptSync(String(serverSecret), 'earts-2fa-secret-v1', 32);

function encryptSecret(plain, serverSecret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(serverSecret), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

function decryptSecret(payload, serverSecret) {
  const [version, iv, tag, data] = String(payload || '').split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unreadable secret');
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(serverSecret), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

// ---- backup codes ----
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike characters (i, l, o, 0, 1)

function generateBackupCodes(count = 8) {
  const codes = [];
  while (codes.length < count) {
    const bytes = crypto.randomBytes(10);
    const raw = Array.from(bytes, byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}

const normalizeBackupCode = (code) => String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const looksLikeBackupCode = (code) => normalizeBackupCode(code).length === 10;

const hashBackupCode = (code, serverSecret) =>
  crypto.createHmac('sha256', String(serverSecret)).update(`2fa-backup:${normalizeBackupCode(code)}`).digest('hex');

/** Index of the stored hash matching this code, or -1. */
function findBackupCode(code, hashes, serverSecret) {
  if (!looksLikeBackupCode(code)) return -1;
  const given = Buffer.from(hashBackupCode(code, serverSecret));
  let found = -1;
  (hashes || []).forEach((hash, index) => {
    const stored = Buffer.from(String(hash));
    if (stored.length === given.length && crypto.timingSafeEqual(stored, given)) found = index;
  });
  return found;
}

module.exports = {
  base32Encode, base32Decode, generateSecret, hotp, timeStep, verifyTotp, otpauthUrl,
  encryptSecret, decryptSecret, generateBackupCodes, hashBackupCode, findBackupCode, looksLikeBackupCode, normalizeBackupCode
};
