import { addPlayer, changePassword, checkReset, createReset, currentUser, finishReset, HttpError, isAdmin, setPassword, signIn, signOut, signUp } from './auth.js';
import { checkOpen, createLeague, leagueForTable, linkTable, listLeagues, prepareLeagues, setEnded, setMember, setVoided, showLeague } from './league.js';
export { TableRoom } from './table-room.js';

const DAY = 86_400_000;

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

function checkOrigin(request, url) {
  if (request.headers.get('Origin') !== url.origin) throw new HttpError(403, 'This request came from another site.');
}

// Tables are named by date and number: DEC-27-26-1, then DEC-27-26-2, and so on.
async function createTable(env, user, timeZone) {
  const options = { month: 'short', day: '2-digit', year: '2-digit' };
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', { ...options, timeZone: String(timeZone) }).formatToParts();
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'America/New_York' }).formatToParts();
  }
  const part = (type) => parts.find((p) => p.type === type).value;
  const day = `${part('month')}-${part('day')}-${part('year')}-`.toUpperCase();
  const used = await env.DB.prepare('SELECT code FROM tables WHERE code LIKE ?').bind(`${day}%`).all();
  let number = Math.max(0, ...used.results.map((t) => Number(t.code.slice(day.length)) || 0));
  for (let tries = 0; tries < 5; tries += 1) {
    number += 1;
    const added = await env.DB.prepare('INSERT INTO tables (code, created_by, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(`${day}${number}`, user.id, Date.now()).run();
    if (added.meta.changes) return `${day}${number}`;
  }
  throw new HttpError(409, 'Someone else is starting a table right now. Try again.');
}

async function api(request, env, url) {
  const route = `${request.method} ${url.pathname.slice(4)}`;
  const upgrade = request.headers.get('Upgrade') === 'websocket';
  if (request.method !== 'GET' || upgrade) checkOrigin(request, url);
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) ?? {} : null;

  if (route === 'POST /sign-up') return json({ ok: true }, 200, { 'Set-Cookie': await signUp(request, env, body) });
  if (route === 'POST /sign-in') return json({ ok: true }, 200, { 'Set-Cookie': await signIn(request, env, body) });
  if (route === 'POST /sign-out') return json({ ok: true }, 200, { 'Set-Cookie': await signOut(request, env) });

  if (route === 'POST /reset/check') return json(await checkReset(request, env, body));
  if (route === 'POST /reset') return json({ ok: true }, 200, { 'Set-Cookie': await finishReset(request, env, body) });

  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'Sign in first.');

  await prepareLeagues(env);
  const admin = isAdmin(env, user.username);
  const adminsOnly = () => { if (!admin) throw new HttpError(403, 'Only an admin can do that.'); };

  if (route === 'GET /me') {
    const recent = await env.DB.prepare('SELECT code, last_at FROM visits WHERE user_id = ? ORDER BY last_at DESC LIMIT 6').bind(user.id).all();
    return json({ username: user.username, admin, tables: recent.results });
  }

  if (route === 'GET /tables') {
    const open = await env.DB.prepare(`SELECT t.code, l.name AS league FROM tables t LEFT JOIN league_tables lt ON lt.code = t.code
      LEFT JOIN leagues l ON l.id = lt.league_id WHERE t.created_at > ? ORDER BY t.created_at DESC LIMIT 10`).bind(Date.now() - DAY).all();
    return json({ tables: open.results });
  }

  if (route === 'POST /tables') {
    adminsOnly();
    const league = body.league ? await checkOpen(env, body.league) : null;
    const code = await createTable(env, user, body.timeZone);
    if (league) await linkTable(env, code, league.id);
    return json({ code });
  }

  if (route === 'POST /password') {
    await changePassword(request, env, user, body);
    return json({ ok: true });
  }

  if (route === 'POST /players/add') {
    adminsOnly();
    return json(await addPlayer(env, body));
  }

  if (route === 'POST /players/password') {
    adminsOnly();
    return json(await setPassword(request, env, body));
  }

  if (route === 'GET /leagues') return json({ leagues: await listLeagues(env) });
  if (route === 'POST /leagues') {
    adminsOnly();
    return json(await createLeague(env, body.name));
  }
  const league = url.pathname.match(/^\/api\/leagues\/([a-z0-9-]{1,40})(?:\/(players|end|void))?$/);
  if (league && request.method === 'GET' && !league[2]) return json(await showLeague(env, league[1]));
  if (league?.[2] && request.method === 'POST') {
    adminsOnly();
    if (league[2] === 'players') await setMember(env, league[1], body.username, !!body.member);
    if (league[2] === 'end') await setEnded(env, league[1], !!body.ended);
    if (league[2] === 'void') await setVoided(env, league[1], body.game, !!body.voided);
    return json(await showLeague(env, league[1]));
  }

  if (route === 'GET /players') {
    adminsOnly();
    const players = await env.DB.prepare('SELECT username FROM users ORDER BY username_key').all();
    return json({ players: players.results.map((p) => p.username) });
  }

  if (route === 'POST /players/reset') {
    adminsOnly();
    return json(await createReset(env, body.username));
  }

  const match = url.pathname.match(/^\/api\/tables\/([A-Z0-9-]{6,16})(\/ws)?$/);
  if (match && request.method === 'GET') {
    const [, code, socket] = match;
    const table = await env.DB.prepare('SELECT code FROM tables WHERE code = ?').bind(code).first();
    if (!table) throw new HttpError(404, 'That table does not exist.');
    if (!socket) return json({ code });
    if (!upgrade) throw new HttpError(426, 'Expected a WebSocket.');
    await env.DB.prepare('INSERT INTO visits (user_id, code, last_at) VALUES (?1, ?2, ?3) ON CONFLICT DO UPDATE SET last_at = ?3')
      .bind(user.id, code, Date.now()).run();
    // Who the player is comes from their session here, never from the browser's messages.
    const headers = new Headers(request.headers);
    headers.set('X-Table', code);
    headers.set('X-User-Id', user.id);
    headers.set('X-Username', user.username);
    headers.set('X-Admin', admin ? 'yes' : 'no');
    const played = await leagueForTable(env, code, user.id);
    headers.set('X-League', played?.id ?? '');
    headers.set('X-League-Name', encodeURIComponent(played?.name ?? ''));
    headers.set('X-Can-Play', !played || played.member ? 'yes' : 'no');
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
