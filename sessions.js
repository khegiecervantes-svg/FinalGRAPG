import crypto from 'node:crypto';

const TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

/** @type {Map<string, { email: string, expiresAt: number }>} */
const sessions = new Map();

export function createSession(email) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { email: email.toLowerCase(), expiresAt: Date.now() + TTL_MS });
  return token;
}

export function getSessionEmail(token) {
  if (!token) return null;
  const row = sessions.get(token);
  if (!row) return null;
  if (row.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return row.email;
}

export function revokeSession(token) {
  if (token) sessions.delete(token);
}
