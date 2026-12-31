// Leagues: who is in them, which games counted, and the points.
import { HttpError } from './auth.js';
import { RULES, scoreGame, standings } from './game/points.js';

const FIRST = { id: 'thursday-night-poker', name: 'Thursday Night Poker - The Return of the Return' };

const TABLES = [
  'CREATE TABLE IF NOT EXISTS leagues (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, ended_at INTEGER)',
  `CREATE TABLE IF NOT EXISTS league_players (
     league_id TEXT NOT NULL REFERENCES leagues(id), user_id TEXT NOT NULL REFERENCES users(id), PRIMARY KEY (league_id, user_id))`,
  'CREATE TABLE IF NOT EXISTS league_tables (code TEXT PRIMARY KEY REFERENCES tables(code), league_id TEXT NOT NULL REFERENCES leagues(id))',
  `CREATE TABLE IF NOT EXISTS league_games (
     id TEXT PRIMARY KEY, league_id TEXT NOT NULL REFERENCES leagues(id), code TEXT NOT NULL, finished_at INTEGER NOT NULL,
     early INTEGER NOT NULL DEFAULT 0, voided_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS league_results (
     game_id TEXT NOT NULL REFERENCES league_games(id), user_id TEXT NOT NULL REFERENCES users(id), place INTEGER NOT NULL,
     points INTEGER NOT NULL, most_hands INTEGER NOT NULL, hands_won INTEGER NOT NULL, rebuys INTEGER NOT NULL, chips INTEGER NOT NULL,
     PRIMARY KEY (game_id, user_id))`
];

// Creates the tables the first time they are needed, so an update never needs a database step.
let prepared = null;
export function prepareLeagues(env) {
  prepared ??= env.DB.batch([
    ...TABLES.map((sql) => env.DB.prepare(sql)),
    env.DB.prepare('INSERT OR IGNORE INTO leagues (id, name, created_at) VALUES (?, ?, ?)').bind(FIRST.id, FIRST.name, Date.now())
  ]).catch((error) => { prepared = null; throw error; });
  return prepared;
}

async function findLeague(env, id) {
  const league = await env.DB.prepare('SELECT id, name, ended_at FROM leagues WHERE id = ?').bind(String(id ?? '')).first();
  if (!league) throw new HttpError(404, 'That league does not exist.');
  return league;
}

async function openLeague(env, id) {
  const league = await findLeague(env, id);
  if (league.ended_at) throw new HttpError(400, 'That league has ended.');
  return league;
}

export async function listLeagues(env) {
  const { results } = await env.DB.prepare('SELECT id, name, ended_at FROM leagues ORDER BY ended_at IS NOT NULL, created_at').all();
  return results.map((l) => ({ id: l.id, name: l.name, ended: !!l.ended_at }));
}

export async function createLeague(env, name) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (clean.length < 3 || clean.length > 60) throw new HttpError(400, 'League names are 3 to 60 characters.');
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO leagues (id, name, created_at) VALUES (?, ?, ?)').bind(id, clean, Date.now()).run();
  return { id };
}

export async function showLeague(env, id) {
  const league = await findLeague(env, id);
  const [players, games, results] = await env.DB.batch([
    env.DB.prepare('SELECT u.username FROM league_players p JOIN users u ON u.id = p.user_id WHERE p.league_id = ? ORDER BY u.username_key').bind(league.id),
    env.DB.prepare('SELECT id, code, finished_at, early, voided_at FROM league_games WHERE league_id = ? ORDER BY finished_at DESC').bind(league.id),
    env.DB.prepare(`SELECT r.game_id, u.username, r.place, r.points, r.most_hands, r.hands_won, r.rebuys, r.chips
      FROM league_results r JOIN league_games g ON g.id = r.game_id JOIN users u ON u.id = r.user_id
      WHERE g.league_id = ? ORDER BY r.place, u.username_key`).bind(league.id)
  ]);
  const members = players.results.map((p) => p.username);
  const rows = results.results.map((r) => ({
    game: r.game_id, username: r.username, place: r.place, points: r.points, mostHands: !!r.most_hands, handsWon: r.hands_won, rebuys: r.rebuys, chips: r.chips
  }));
  const voided = new Set(games.results.filter((g) => g.voided_at).map((g) => g.id));
  return {
    id: league.id, name: league.name, ended: !!league.ended_at, members, rules: RULES,
    standings: standings(members, rows.filter((r) => !voided.has(r.game))),
    games: games.results.map((g) => ({
      id: g.id, code: g.code, at: g.finished_at, early: !!g.early, voided: !!g.voided_at, results: rows.filter((r) => r.game === g.id)
    }))
  };
}

export async function setMember(env, id, username, member) {
  const league = await openLeague(env, id);
  const user = await env.DB.prepare('SELECT id FROM users WHERE username_key = ?').bind(String(username ?? '').toLowerCase()).first();
  if (!user) throw new HttpError(404, 'There is no player with that name.');
  await env.DB.prepare(member ? 'INSERT OR IGNORE INTO league_players (league_id, user_id) VALUES (?, ?)' : 'DELETE FROM league_players WHERE league_id = ? AND user_id = ?')
    .bind(league.id, user.id).run();
}

export async function setEnded(env, id, ended) {
  const league = await findLeague(env, id);
  await env.DB.prepare('UPDATE leagues SET ended_at = ? WHERE id = ?').bind(ended ? Date.now() : null, league.id).run();
}

export async function setVoided(env, id, game, voided) {
  const changed = await env.DB.prepare('UPDATE league_games SET voided_at = ? WHERE id = ? AND league_id = ?')
    .bind(voided ? Date.now() : null, String(game ?? ''), id).run();
  if (!changed.meta.changes) throw new HttpError(404, 'That game does not exist.');
}

/* ---------- Tables ---------- */

export const checkOpen = openLeague;
export const linkTable = (env, code, leagueId) =>
  env.DB.prepare('INSERT INTO league_tables (code, league_id) VALUES (?, ?)').bind(code, leagueId).run();

// The league a table belongs to, and whether this person is in it. Null for a friendly.
export async function leagueForTable(env, code, userId) {
  const row = await env.DB.prepare(`SELECT l.id, l.name, p.user_id AS member FROM league_tables t JOIN leagues l ON l.id = t.league_id
    LEFT JOIN league_players p ON p.league_id = l.id AND p.user_id = ? WHERE t.code = ?`).bind(userId, code).first();
  return row && { id: row.id, name: row.name, member: !!row.member };
}

// Saves a finished game. Safe to repeat: the same game is only ever stored once.
export async function saveGame(env, leagueId, code, result) {
  if (result.places.length < RULES.minPlayers) return 'small';
  await prepareLeagues(env);
  const league = await env.DB.prepare('SELECT ended_at FROM leagues WHERE id = ?').bind(leagueId).first();
  if (!league || league.ended_at) return 'ended';
  const id = `${code}:${result.number}`;
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO league_games (id, league_id, code, finished_at, early) VALUES (?, ?, ?, ?, ?)')
      .bind(id, leagueId, code, result.at, result.early ? 1 : 0),
    ...scoreGame(result.places).map((p) => env.DB.prepare(
      `INSERT OR IGNORE INTO league_results (game_id, user_id, place, points, most_hands, hands_won, rebuys, chips) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, p.userId, p.place, p.points, p.mostHands ? 1 : 0, p.handsWon, p.rebuys, p.chips))
  ]);
  return 'saved';
}
