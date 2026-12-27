import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDeck } from '../public/js/fair.js';
import * as g from '../src/game/engine.js';

const all = new Set(['a', 'b', 'c']);
const MIN = 60_000;
let n = 0;
function table() {
  const s = g.createTable('TEST');
  [...all].forEach((id, i) => g.sit(s, { id, username: id }, i, 0));
  g.startGame(s, 'a', 0);
  return s;
}
async function hand(s, now) {
  g.tick(s, now);
  g.openHand(s, await prepareDeck(`b${n += 1}`), now);
  g.dealHand(s, now);
  const posted = s.hand.players.map((p) => p.bet).filter(Boolean).sort((a, b) => a - b);
  while (s.hand.phase === 'betting') g.act(s, s.hand.players[s.hand.toAct].userId, { handId: s.hand.id, move: 'fold' }, now);
  return posted;
}

test('blinds go up every 15 minutes, only between hands, one step at a time', async () => {
  const s = table();
  assert.deepEqual(await hand(s, 2000), [10, 20]);
  assert.deepEqual(await hand(s, 14 * MIN), [10, 20]);
  assert.deepEqual(await hand(s, 15 * MIN + 2000), [15, 30]);
  assert.deepEqual(await hand(s, 300 * MIN), [25, 50]); // a long break is still one step
  assert.deepEqual(await hand(s, 314 * MIN), [25, 50]);
});

test('time spent paused does not count', async () => {
  const s = table();
  await hand(s, 2000);
  g.setPaused(s, true, 10 * MIN);
  g.setPaused(s, false, 40 * MIN);
  assert.deepEqual(await hand(s, 44 * MIN), [10, 20]);
  assert.deepEqual(await hand(s, 45 * MIN + 2000), [15, 30]);
});

test('blinds stop at the top and a new game starts from the bottom', async () => {
  const s = table();
  let now = 2000;
  for (let i = 0; i < 20; i += 1) { s.seats.forEach((x) => { if (x) x.stack = 50_000; }); await hand(s, now); now += 16 * MIN; }
  assert.equal(s.config.bigBlind, g.BLINDS.at(-1)[1]);
  assert.equal(g.viewFor(s, 'a', all, now).blindsUpAt, null);
  s.winner = { userId: 'a', username: 'a', chips: 1 };
  g.newGame(s, 'a', now);
  assert.deepEqual([s.config.smallBlind, s.config.bigBlind], [10, 20]);
});

test('tables made before this change keep 10/20', async () => {
  const s = table();
  delete s.config.blindMs;
  for (const t of [1, 20, 60]) assert.deepEqual(await hand(s, t * MIN), [10, 20]);
});
