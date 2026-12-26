import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDeck } from '../public/js/fair.js';
import * as g from '../src/game/engine.js';

const IDS = ['a', 'b', 'c', 'd', 'e'];
const all = new Set(IDS);
const without = (...gone) => new Set(IDS.filter((id) => !gone.includes(id)));
function table(count) {
  const s = g.createTable('TEST');
  IDS.slice(0, count).forEach((id, i) => g.sit(s, { id, username: id }, i, 0));
  g.startGame(s, 'a', 0);
  return s;
}
const total = (s) => s.seats.reduce((t, x) => t + (x?.stack ?? 0), 0) + Object.values(s.bank).reduce((a, b) => a + b, 0);
let n = 0;
async function deal(s) {
  const now = s.deadline;
  g.tick(s, now);
  assert.ok(g.shouldDeal(s, now), 'expected a deal');
  g.openHand(s, await prepareDeck(`x${n += 1}`), now);
  g.dealHand(s, now);
}
// Plays a hand with nobody raising, folding everyone but the last player.
async function quickHand(s) {
  await deal(s);
  while (s.hand.phase === 'betting') g.act(s, s.hand.players[s.hand.toAct].userId, { handId: s.hand.id, move: 'fold' }, s.deadline - 1);
}
const knockOut = (s, id) => { // moves someone's chips to player a, as if they had lost them
  const seat = s.seats[g.seatOf(s, id)];
  s.seats[0].stack += seat.stack;
  seat.stack = 0;
  s.ledger[id].out = true;
};

test('final three: someone already away is out and their chips go to the next pot', async () => {
  const s = table(5);
  g.setSittingOut(s, 'e', true, 0);
  await quickHand(s);
  const chips = s.seats[4].stack;
  assert.equal(s.ledger.e.out, false);
  knockOut(s, 'd');
  await deal(s);
  assert.deepEqual(s.hand.forfeits, [{ username: 'e', chips }]);
  assert.equal(s.ledger.e.out, true);
  assert.equal(g.viewFor(s, 'a', all, 0).hand.pot, chips + 30);
  while (s.hand.phase === 'betting') g.act(s, s.hand.players[s.hand.toAct].userId, { handId: s.hand.id, move: 'fold' }, 0);
  assert.equal(total(s), 10000);
});

test('stepping away with five players never costs chips by itself', async () => {
  const s = table(5);
  g.setSittingOut(s, 'd', true, 0);
  g.setSittingOut(s, 'e', true, 0);
  for (let i = 0; i < 6; i += 1) await quickHand(s);
  assert.equal(s.ledger.d.out || s.ledger.e.out, false);
});

test('three missed deals are allowed, the fourth is not, and coming back resets the count', async () => {
  const s = table(3);
  await quickHand(s);
  g.stand(s, 'c', s.deadline);
  for (let i = 0; i < 3; i += 1) await quickHand(s);
  assert.equal(s.ledger.c.out, false);
  assert.deepEqual(g.viewFor(s, 'a', all, 0).away, [{ username: 'c', dealsLeft: 0 }]);
  g.sit(s, { id: 'c', username: 'c' }, 2, s.deadline);
  await quickHand(s);
  assert.equal(s.ledger.c.missedDeals, 0);
  g.setPresence(s, without('c')); // now their phone drops off
  for (let i = 0; i < 3; i += 1) await quickHand(s);
  assert.equal(s.ledger.c.out, false);
  await quickHand(s);
  assert.equal(s.ledger.c.out, true);
  assert.equal(total(s), 6000);
  assert.throws(() => g.rebuy(s, 'c', 0), g.GameError);
});

test('one player left: the others get three minutes, then the game ends', async () => {
  const s = table(3);
  await quickHand(s);
  g.setPresence(s, new Set(['a']));
  g.refresh(s, s.deadline);
  const start = s.deadline;
  g.tick(s, start);
  assert.equal(s.aloneBy, start + 180_000);
  g.refresh(s, start + 179_999);
  g.tick(s, start + 179_999);
  assert.equal(s.winner, null);
  g.tick(s, start + 180_000);
  assert.equal(s.winner.userId, 'a');
  assert.equal(s.winner.chips, 6000);
});

test('coming back in time cancels the countdown', async () => {
  const s = table(2);
  g.setPresence(s, new Set(['a']));
  g.tick(s, s.deadline);
  assert.ok(s.aloneBy);
  g.setPresence(s, all);
  g.refresh(s, 100_000);
  assert.equal(s.aloneBy, null);
  await quickHand(s);
});

test('if everyone goes, nobody wins by default', () => {
  const s = table(2);
  g.setPresence(s, new Set(['a']));
  g.tick(s, s.deadline);
  g.setPresence(s, new Set());
  g.refresh(s, 50_000);
  assert.equal(s.deadline, null);
  assert.equal(s.winner, null);
});

test('pausing stops the turn clock and all moves, and resuming gives the same time back', async () => {
  const s = table(3);
  await deal(s);
  const left = s.deadline - 5000;
  g.setPaused(s, true, 5000);
  const who = s.hand.players[s.hand.toAct].userId;
  assert.throws(() => g.act(s, who, { handId: s.hand.id, move: 'fold' }, 6000), /paused/);
  g.tick(s, g.clock(s, 9e9));
  assert.equal(s.hand.players.some((p) => p.folded), false);
  assert.equal(g.viewFor(s, who, all, 9e9).legal, null);
  g.setPaused(s, false, 1_000_000);
  assert.equal(s.deadline - 1_000_000, left);
  g.act(s, who, { handId: s.hand.id, move: 'fold' }, 1_000_001);
});
