import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Cloudflare's own module only exists on Cloudflare, so stand in for the one class we use.
registerHooks({ resolve: (name, context, next) => (name === 'cloudflare:workers'
  ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(name, context)) });
const { TableRoom } = await import('../src/table-room.js');

test('a league game is kept and tried again if the database is down', async (t) => {
  t.mock.method(console, 'error', () => {});
  let down = true;
  const stored = [];
  const statement = (sql) => ({ sql, bind: () => statement(sql), first: async () => ({ ended_at: null }) });
  const DB = { prepare: statement, batch: async (list) => { if (down) throw new Error('down'); stored.push(...list.map((s) => s.sql)); } };
  let alarm = null;
  const places = [1, 2, 3, 4].map((place) => ({ place, userId: `${place}`, username: `${place}`, handsWon: 1, rebuys: 0, chips: 0 }));
  const result = { number: 1, at: 0, early: false, places, status: null };
  const room = {
    env: { DB }, ctx: { storage: { put: async () => {}, setAlarm: async (at) => { alarm = at; } } },
    state: { code: 'T', league: { id: 'l' }, deadline: null, result, unsaved: [structuredClone(result)] }
  };
  await TableRoom.prototype.record.call(room);
  assert.equal(room.state.unsaved.length, 1);
  assert.ok(alarm > Date.now());
  down = false;
  await TableRoom.prototype.record.call(room);
  assert.equal(room.state.unsaved.length, 0);
  assert.equal(room.state.result.status, 'saved');
  assert.equal(stored.filter((sql) => sql.includes('INTO league_results')).length, 4);
});
