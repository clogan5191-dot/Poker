import test from 'node:test';
import assert from 'node:assert/strict';
import { newDeck } from '../public/js/fair.js';
import { chipSamples, chipsWentIn } from '../public/js/sound.js';
import * as g from '../src/game/engine.js';

function table(stacks, button) {
  const s = g.createTable('TEST');
  stacks.forEach((stack, i) => { g.sit(s, { id: 'abc'[i], username: 'abc'[i] }, i, 0); s.seats[i].stack = stack; });
  s.button = button;
  s.running = true;
  const top = ['As', '2c', 'Ah', '7d']; // whoever is dealt first holds aces
  const cards = [...top, ...newDeck().filter((c) => !top.includes(c))];
  g.openHand(s, { handId: 'h', slots: cards.map((card, slot) => ({ card, slot, salt: `${slot}` })), seals: [] }, 0);
  return s;
}
const view = (s) => structuredClone(g.viewFor(s, 'a', new Set(), 0));
// Does this change make the chip sound?
const heard = (s, change) => { const before = view(s); change(); return chipsWentIn(before, view(s)); };
const act = (s, who, move, to) => heard(s, () => g.act(s, who, { handId: 'h', move, to }, 0));

test('chips sound for bets, calls and raises, but not blinds, checks or folds', () => {
  const s = table([2000, 2000, 2000], 1);
  assert.equal(chipsWentIn(null, view(s)), false);
  assert.equal(heard(s, () => g.dealHand(s, 0)), false);
  assert.equal(act(s, 'c', 'raise', 60), true);
  assert.equal(act(s, 'a', 'fold'), false);
  assert.equal(act(s, 'b', 'call'), true); // this also deals the flop
  assert.equal(s.hand.boardCount, 3);
  assert.equal(act(s, 'b', 'check'), false);
  assert.equal(act(s, 'c', 'raise', 100), true);
  assert.equal(act(s, 'b', 'fold'), false); // the unmatched bet goes back
});

test('chips sound when a short all-in call ends the hand, whoever wins', () => {
  for (const short of ['a', 'b']) {
    const s = table(short === 'a' ? [100, 2000] : [2000, 100], short === 'a' ? 0 : 1);
    g.dealHand(s, 0);
    const move = (who, what, to) => act(s, who, what, to);
    while (s.hand.boardCount < 5) { const { userId } = s.hand.players[s.hand.toAct]; move(userId, g.legalActions(s, g.seatOf(s, userId)).canCheck ? 'check' : 'call'); }
    const big = short === 'a' ? 'b' : 'a';
    if (s.hand.players[s.hand.toAct].userId === short) move(short, 'check');
    assert.equal(move(big, 'raise', 1500), true);
    assert.equal(move(short, 'call'), true);
    assert.equal(s.hand.phase, 'done');
  }
});

test('the chip sound is audible and never clips', () => {
  const samples = chipSamples(48_000);
  const peak = Math.max(...samples.map(Math.abs));
  assert.ok(samples.every(Number.isFinite) && peak > 0.49 && peak < 0.51);
});
