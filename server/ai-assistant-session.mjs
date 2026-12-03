import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AI_SESSION_SECONDS } from '../shared/ai-session.mjs';
import { header } from './routing-http.mjs';

const HINT = 'roamlet-ai-remembered';

export function aiSessionScope(req) {
  const origin = new URL(header(req, 'origin'));
  const secure = origin.protocol === 'https:';
  if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) return null;
  return { origin: origin.origin, secure, name: `${secure ? '__Host-' : ''}roamlet-ai-session` };
}

export function aiSessionKey(secret = '') {
  const key = Buffer.from(secret, 'base64');
  return key.length === 32 && key.toString('base64') === secret ? key : null;
}

function aad(scope) {
  return Buffer.from(`${scope.origin}:roamlet-ai-session:1`);
}

export function aiSessionCookies(scope, value = '', maxAge = 0) {
  const attrs = `Path=/; Max-Age=${maxAge}; SameSite=Strict${scope.secure ? '; Secure' : ''}`;
  return [`${scope.name}=${value}; ${attrs}; HttpOnly`, `${HINT}=${value ? '1' : ''}; ${attrs}`];
}

export function sealAiSession(scope, key, payload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(scope));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function readAiSession(req, scope, key, now) {
  if (!scope || !key) return null;
  const raw = header(req, 'cookie');
  if (raw.length > 16_384) return null;
  const prefix = `${scope.name}=`;
  const matches = raw
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(prefix.length);
  if (!/^[A-Za-z0-9_-]{40,2000}$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAAD(aad(scope));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const payload = JSON.parse(
      Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
    );
    if (
      !Number.isSafeInteger(payload.issuedAt) ||
      !Number.isSafeInteger(payload.expiresAt) ||
      payload.issuedAt > now ||
      payload.expiresAt <= now ||
      payload.expiresAt <= payload.issuedAt ||
      payload.expiresAt - payload.issuedAt > AI_SESSION_SECONDS * 1000
    )
      return null;
    return payload;
  } catch {
    return null;
  }
}
