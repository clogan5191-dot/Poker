import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDeck, randomInt } from '../public/js/fair.js';
import * as g from '../src/game/engine.js';

const IDS = ['a', 'b', 'c'];
const all = new Set(IDS);
const table = (count) => {
  const s = g.createTable('TEST');
  IDS.slice(0, count).forEach((id, i) => g.sit(s, { id, username: id }, i, 0));
  g.startGame(s, 'a', 0);
  return s;
};
const total = (s) => s.seats.reduce((t, x) => t + (x?.stack ?? 0), 0) + Object.values(s.bank).reduce((a, b) => a + b, 0);
const next = (s) => { const now = s.deadline; g.tick(s, now); return now; };

// Everyone goes all-in until somebody is out of chips.
async function untilBust(s) {
  for (let i = 0; i < 500; i += 1) {
    const now = next(s);
    if (!g.shouldDeal(s, now)) return now;
    g.openHand(s, await prepareDeck(`${i}`), now);
    while (s.hand.phase !== 'done') {
      if (s.hand.phase !== 'betting') { next(s); continue; }
      const seat = s.hand.players[s.hand.toAct].seat;
      const legal = g.legalActions(s, seat);
      const move = legal.raise ? 'raise' : legal.canCheck ? 'check' : 'call';
      g.act(s, s.seats[seat].userId, { handId: s.hand.id, move, to: legal.raise?.max }, s.deadline - 1);
    }
    if (s.seats.some((x) => x && x.stack === 0 && !s.ledger[x.userId].out)) return next(s);
  }
  throw new Error('nobody went out');
}
const broke = (s) => s.seats.find((x) => x?.stack === 0 && !s.ledger[x.userId].out)?.userId;

test('turning down the rebuy ends the game, and a new one starts fresh', async () => {
  const s = table(2);
  const now = await untilBust(s);
  assert.equal(s.winner, null);
  assert.ok(s.decideBy);
  const loser = broke(s);
  assert.equal(g.viewFor(s, loser, all, now).canRebuy, true);
  g.declineRebuy(s, loser, now);
  assert.equal(s.winner.chips, 4000);
  assert.notEqual(s.winner.userId, loser);
  assert.throws(() => g.rebuy(s, loser, now), g.GameError);
  assert.throws(() => g.startGame(s, loser, now), g.GameError);
  g.newGame(s, loser, now);
  assert.deepEqual(s.seats.filter(Boolean).map((x) => x.stack), [2000, 2000]);
  assert.equal(s.ledger[loser].rebuys, 0);
  assert.ok(s.deadline);
});

test('one rebuy each: the second time out of chips is final', async () => {
  const s = table(2);
  let rebuys = 0;
  while (!s.winner) {
    const now = await untilBust(s);
    const loser = broke(s);
    if (!loser) continue;
    g.rebuy(s, loser, now);
    rebuys += 1;
    assert.equal(s.decideBy, null);
    assert.ok(rebuys <= 2);
  }
  assert.ok(rebuys >= 1);
  assert.equal(s.winner.chips, 4000 + rebuys * 2000);
});

test('no answer within a minute counts as turning it down', async () => {
  const s = table(2);
  await untilBust(s);
  g.tick(s, s.decideBy - 1);
  assert.equal(s.winner, null);
  g.tick(s, s.decideBy);
  assert.equal(s.winner.chips, 4000);
});

test('leaving with no chips gives up the rebuy; leaving with chips does not end the game', async () => {
  const s = table(2);
  const now = await untilBust(s);
  const loser = broke(s);
  g.stand(s, loser, now);
  assert.equal(s.winner.chips, 4000);

  const t = table(2);
  g.stand(t, 'b', 0);
  assert.equal(t.winner, null);
  g.sit(t, { id: 'b', username: 'b' }, 4, 0);
  assert.equal(t.seats[4].stack, 2000);
});

test('someone who is out cannot take a new seat until the next game', async () => {
  const s = table(3);
  const now = await untilBust(s);
  const loser = broke(s);
  g.stand(s, loser, now);
  if (!s.winner) assert.throws(() => g.sit(s, { id: loser, username: loser }, 7, now), g.GameError);
});

test('tables made before this change keep unlimited rebuys', async () => {
  const s = table(2);
  delete s.config.rebuys;
  for (const id of IDS.slice(0, 2)) s.ledger[id] = { username: id, bought: 2000 };
  for (let i = 0; i < 3; i += 1) { const now = await untilBust(s); g.rebuy(s, broke(s), now); }
  assert.ok(!s.winner);
});

test('300 whole games end with one winner holding every chip', async () => {
  for (let i = 0; i < 300; i += 1) {
    const s = table(3);
    while (!s.winner) {
      const now = await untilBust(s);
      for (let id = broke(s); id; id = broke(s)) (randomInt(2) ? g.rebuy : g.declineRebuy)(s, id, now);
    }
    const rebuys = Object.values(s.ledger).reduce((n, e) => n + e.rebuys, 0);
    assert.ok(Object.values(s.ledger).every((e) => e.rebuys <= 1));
    assert.equal(s.winner.chips, 6000 + rebuys * 2000);
    assert.equal(total(s), s.winner.chips);
  }
});
