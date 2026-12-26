import { randomInt } from '../public/js/fair.js';
import { currentUser, HttpError, signIn, signOut, signUp } from './auth.js';
export { TableRoom } from './table-room.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes such as O and 0

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// Admins are listed in wrangler.jsonc. Usernames are unique whatever their capitals.
const isAdmin = (env, username) =>
  (env.ADMINS ?? '').toLowerCase().split(',').map((name) => name.trim()).includes(username.toLowerCase());

function checkOrigin(request, url) {
  if (request.headers.get('Origin') !== url.origin) throw new HttpError(403, 'This request came from another site.');
}

async function api(request, env, url) {
  const route = `${request.method} ${url.pathname.slice(4)}`;
  const upgrade = request.headers.get('Upgrade') === 'websocket';
  if (request.method !== 'GET' || upgrade) checkOrigin(request, url);
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) ?? {} : null;

  if (route === 'POST /sign-up') return json({ ok: true }, 200, { 'Set-Cookie': await signUp(request, env, body) });
  if (route === 'POST /sign-in') return json({ ok: true }, 200, { 'Set-Cookie': await signIn(request, env, body) });
  if (route === 'POST /sign-out') return json({ ok: true }, 200, { 'Set-Cookie': await signOut(request, env) });

  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'Sign in first.');

  if (route === 'GET /me') {
    const recent = await env.DB.prepare('SELECT code, last_at FROM visits WHERE user_id = ? ORDER BY last_at DESC LIMIT 6').bind(user.id).all();
    return json({ username: user.username, tables: recent.results });
  }

  if (route === 'POST /tables') {
    const code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    await env.DB.prepare('INSERT INTO tables (code, created_by, created_at) VALUES (?, ?, ?)').bind(code, user.id, Date.now()).run();
    return json({ code });
  }

  const match = url.pathname.match(/^\/api\/tables\/([A-Z0-9]{6})(\/ws)?$/);
  if (match && request.method === 'GET') {
    const [, code, socket] = match;
    const table = await env.DB.prepare('SELECT code FROM tables WHERE code = ?').bind(code).first();
    if (!table) throw new HttpError(404, 'There is no table with that code.');
    if (!socket) return json({ code });
    if (!upgrade) throw new HttpError(426, 'Expected a WebSocket.');
    await env.DB.prepare('INSERT INTO visits (user_id, code, last_at) VALUES (?1, ?2, ?3) ON CONFLICT DO UPDATE SET last_at = ?3')
      .bind(user.id, code, Date.now()).run();
    // Who the player is comes from their session here, never from the browser's messages.
    const headers = new Headers(request.headers);
    headers.set('X-Table', code);
    headers.set('X-User-Id', user.id);
    headers.set('X-Username', user.username);
    headers.set('X-Admin', isAdmin(env, user.username) ? 'yes' : 'no');
    return env.TABLES.get(env.TABLES.idFromName(code)).fetch(new Request(request, { headers }));
  }
  throw new HttpError(404, 'Not found.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: 'Something went wrong. Try again.' }, 500);
    }
  }
};
