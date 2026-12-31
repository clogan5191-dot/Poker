// Accounts and sessions. The browser stretches the password (see public/js/account.js), so
// the password itself never reaches the server. A second salted hash is what gets stored.
import { randomHex, sha256 } from '../public/js/fair.js';

const DAY = 86_400_000;
const SESSION_DAYS = 30;
const COOKIE = 'poker_session';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

// Allows `max` tries per key in ten minutes.
async function limit(env, key, max) {
  const now = Date.now();
  const row = await env.DB.prepare(
    `INSERT INTO attempts (key, count, resets_at) VALUES (?1, 1, ?2)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN resets_at < ?3 THEN 1 ELSE count + 1 END,
       resets_at = CASE WHEN resets_at < ?3 THEN ?2 ELSE resets_at END
     RETURNING count`
  ).bind(key, now + 600_000, now).first();
  if (row.count > max) throw new HttpError(429, 'Too many tries. Wait ten minutes and try again.');
}

function readCredentials(body) {
  const username = String(body.username ?? '').trim();
  const key = String(body.key ?? '');
  if (!/^[A-Za-z0-9_-]{3,16}$/.test(username)) throw new HttpError(400, 'Usernames are 3 to 16 letters, numbers, - or _.');
  if (!/^[0-9a-f]{64}$/.test(key)) throw new HttpError(400, 'Something went wrong with that password. Try again.');
  return { username, usernameKey: username.toLowerCase(), key };
}

// Admins are listed in wrangler.jsonc. Usernames are unique whatever their capitals.
export const isAdmin = (env, username) =>
  (env.ADMINS ?? '').toLowerCase().split(',').map((name) => name.trim()).includes(username.toLowerCase());

async function openSession(env, userId, request) {
  const token = randomHex(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM attempts WHERE resets_at < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), userId, now + SESSION_DAYS * DAY)
  ]);
  return cookie(request, token, SESSION_DAYS * 86_400);
}

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

const readToken = (request) => request.headers.get('Cookie')?.match(/(?:^|; )poker_session=([0-9a-f]{64})/)?.[1] ?? null;
const address = (request) => request.headers.get('CF-Connecting-IP') ?? 'local';

async function addUser(env, { username, usernameKey, key }) {
  const id = crypto.randomUUID();
  const salt = randomHex(16);
  const added = await env.DB.prepare(
    `INSERT INTO users (id, username, username_key, password_salt, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (username_key) DO NOTHING`
  ).bind(id, username, usernameKey, salt, await sha256(`${salt}|${key}`), Date.now()).run();
  if (!added.meta.changes) throw new HttpError(409, 'That username is taken.');
  return id;
}

// Admins create everyone else's account. This is only how an admin makes their own first one.
export async function signUp(request, env, body) {
  await limit(env, `signup:${address(request)}`, 30);
  if (!env.INVITE_CODE) throw new HttpError(403, 'Sign-ups are closed: no invite code has been set.');
  if (!sameText(await sha256(String(body.invite ?? '').trim()), await sha256(env.INVITE_CODE))) {
    throw new HttpError(403, 'That invite code is not right.');
  }
  const credentials = readCredentials(body);
  if (!isAdmin(env, credentials.username)) throw new HttpError(403, 'Ask an admin to create your account.');
  return openSession(env, await addUser(env, credentials), request);
}

export async function addPlayer(env, body) {
  const credentials = readCredentials(body);
  await addUser(env, credentials);
  return { username: credentials.username };
}

// Saves the new password and signs that person out everywhere except the browser asking.
async function savePassword(request, env, user, key) {
  const salt = randomHex(16);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?').bind(salt, await sha256(`${salt}|${key}`), user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, await sha256(readToken(request) ?? '')),
    env.DB.prepare('DELETE FROM attempts WHERE key LIKE ?').bind(`signin:%:${user.username_key}`)
  ]);
}

// For admins: no need to know the old password.
export async function setPassword(request, env, body) {
  const { usernameKey, key } = readCredentials(body);
  const user = await env.DB.prepare('SELECT id, username, username_key FROM users WHERE username_key = ?').bind(usernameKey).first();
  if (!user) throw new HttpError(404, 'There is no player with that name.');
  await savePassword(request, env, user, key);
  return { username: user.username };
}

export async function changePassword(request, env, me, body) {
  await limit(env, `change:${me.id}`, 10);
  const { key } = readCredentials({ username: me.username, key: body.key });
  const user = await env.DB.prepare('SELECT id, username_key, password_salt, password_hash FROM users WHERE id = ?').bind(me.id).first();
  if (!sameText(await sha256(`${user.password_salt}|${String(body.current ?? '')}`), user.password_hash)) throw new HttpError(403, 'Your current password is not right.');
  await savePassword(request, env, user, key);
}

export async function signIn(request, env, body) {
  const { usernameKey, key } = readCredentials(body);
  await limit(env, `signin:${address(request)}`, 30);
  await limit(env, `signin:${address(request)}:${usernameKey}`, 10);
  const user = await env.DB.prepare('SELECT id, password_salt, password_hash FROM users WHERE username_key = ?').bind(usernameKey).first();
  const hash = await sha256(`${user?.password_salt ?? 'none'}|${key}`);
  if (!user || !sameText(hash, user.password_hash)) throw new HttpError(401, 'Wrong username or password.');
  return openSession(env, user.id, request);
}

export async function signOut(request, env) {
  const token = readToken(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return cookie(request, '', 0);
}

/* ---------- Password reset links ---------- */

// A link is signed with the player's current password hash, so it stops working as soon
// as the password changes. That makes it single-use without storing anything.
const LINK_HOURS = 24;

async function signReset(env, user, expires) {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(`${user.password_hash}|${env.INVITE_CODE ?? ''}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, text.encode(`reset|${user.id}|${expires}`));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createReset(env, username) {
  const user = await env.DB.prepare('SELECT id, username, password_hash FROM users WHERE username_key = ?').bind(String(username ?? '').toLowerCase()).first();
  if (!user) throw new HttpError(404, 'There is no player with that name.');
  const expires = Date.now() + LINK_HOURS * 3_600_000;
  return { username: user.username, token: `${user.id}.${expires}.${await signReset(env, user, expires)}` };
}

async function readReset(env, token) {
  const [id = '', expires = '', signature = ''] = String(token ?? '').split('.');
  const user = await env.DB.prepare('SELECT id, username, username_key, password_hash FROM users WHERE id = ?').bind(id).first();
  if (!user || !(Number(expires) > Date.now()) || !sameText(signature, await signReset(env, user, expires))) {
    throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.');
  }
  return user;
}

export async function checkReset(request, env, body) {
  await limit(env, `reset:${address(request)}`, 30);
  return { username: (await readReset(env, body.token)).username };
}

export async function finishReset(request, env, body) {
  await limit(env, `reset:${address(request)}`, 30);
  const user = await readReset(env, body.token);
  const { key } = readCredentials({ username: user.username, key: body.key });
  const salt = randomHex(16);
  // Checking the old hash again means two people can't use the same link at once.
  const changed = await env.DB.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ? AND password_hash = ?')
    .bind(salt, await sha256(`${salt}|${key}`), user.id, user.password_hash).run();
  if (!changed.meta.changes) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM attempts WHERE key LIKE ?').bind(`signin:%:${user.username_key}`)
  ]);
  return openSession(env, user.id, request);
}

export async function currentUser(request, env) {
  const token = readToken(request);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires_at > ?`
  ).bind(await sha256(token), Date.now()).first();
}
