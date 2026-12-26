import test from 'node:test';
import assert from 'node:assert/strict';
import { newDeck, shuffle } from '../public/js/fair.js';
import * as g from '../src/game/engine.js';

const NAMES = 'abcdefghi'.split('');

// A table with the given stacks, dealt from a chosen (or random) deck order.
function deal(stacks, cards, button = stacks.length - 1) {
  const s = g.createTable('TEST');
  stacks.forEach((stack, i) => { g.sit(s, { id: NAMES[i], username: NAMES[i].toUpperCase() }, i, 0); s.seats[i].stack = stack; });
  s.button = (button + stacks.length - 1) % stacks.length;
  s.running = true;
  const top = cards ?? [];
  const rest = shuffle(newDeck().filter((c) => !top.includes(c)));
  g.openHand(s, { handId: 'h', slots: [...top, ...rest].map((card, slot) => ({ card, slot, salt: `salt${slot}` })), seals: Array(52).fill('') }, 0);
  g.dealHand(s, 0);
  return s;
}
const turn = (s) => s.hand.players[s.hand.toAct].userId;
const act = (s, who, move, to) => { assert.equal(turn(s), who); g.act(s, who, { handId: s.hand.id, move, to }, 0); };
const chips = (s) => s.seats.reduce((t, x) => t + (x?.stack ?? 0), 0) + Object.values(s.bank).reduce((a, b) => a + b, 0)
  + (s.hand && s.hand.phase !== 'done' ? s.hand.players.reduce((t, p) => t + p.contributed, 0) : 0);
const stacks = (s) => s.seats.filter(Boolean).map((x) => x.stack);
const runOut = (s) => { let i = 0; while (s.hand.phase !== 'done') { g.tick(s, 1e9 * (i += 1)); assert.ok(i < 20); } };

test('three players: blinds left of the button, button acts first', () => {
  const s = deal([2000, 2000, 2000]);
  assert.deepEqual(stacks(s), [1990, 1980, 2000]);
  assert.equal(turn(s), 'c');
});

test('heads-up: the button posts the small blind and acts first, then last after the flop', () => {
  const s = deal([2000, 2000], null, 0);
  assert.deepEqual(stacks(s), [1990, 1980]);
  act(s, 'a', 'call');
  act(s, 'b', 'check'); // the big blind still gets an option
  assert.equal(s.hand.boardCount, 3);
  assert.equal(turn(s), 'b');
});

test('you cannot check when you owe a bet, act out of turn, or raise too little', () => {
  const s = deal([2000, 2000, 2000]);
  const refuse = (who, a) => assert.throws(() => g.act(s, who, { handId: 'h', ...a }, 0), g.GameError);
  refuse('c', { move: 'check' });
  refuse('a', { move: 'fold' });
  refuse('c', { move: 'raise', to: 39 });
  refuse('c', { move: 'raise', to: 2001 });
  refuse('c', { move: 'raise', to: 50.5 });
  act(s, 'c', 'raise', 100);
  refuse('a', { move: 'raise', to: 179 });
  act(s, 'a', 'raise', 180);
});

test('a short all-in does not let earlier players raise again', () => {
  const s = deal([2000, 150, 2000]);
  act(s, 'c', 'raise', 100);
  act(s, 'a', 'call');
  act(s, 'b', 'raise', 150);
  assert.equal(g.legalActions(s, 2).raise, null);
  act(s, 'c', 'call');
  act(s, 'a', 'call');
  assert.equal(s.hand.boardCount, 3);
});

test('side pots: the short stack wins only what it could match', () => {
  // a: aces (100 chips), b: kings (500), c: queens (1000)
  const s = deal([100, 500, 1000], ['As', 'Ks', 'Qs', 'Ad', 'Kd', 'Qd', '9h', '2c', '3d', '7h', '8h', '9c', '5h', 'Jc']);
  act(s, 'c', 'raise', 1000);
  act(s, 'a', 'call');
  act(s, 'b', 'call');
  assert.equal(s.hand.phase, 'runout');
  runOut(s);
  assert.deepEqual(stacks(s), [300, 800, 500]);
});

test('a tie splits the pot, odd chip left of the button', () => {
  const s = deal([2000, 2000, 2000], ['As', 'Ah', '2c', 'Kd', 'Kc', '3d', '4h', 'Qs', 'Jd', 'Tc', '5h', '7h', '6s', '8d']);
  act(s, 'c', 'raise', 41);
  act(s, 'a', 'call');
  act(s, 'b', 'call');
  for (const who of ['a', 'b']) act(s, who, 'check');
  act(s, 'c', 'fold');
  for (let i = 0; i < 2; i += 1) for (const who of ['a', 'b']) act(s, who, 'check');
  assert.deepEqual(stacks(s), [2021, 2020, 1959]);
});

test('big blind all-in for less than the blind: the small blind owes nothing more', () => {
  const s = deal([2000, 5], null, 0);
  assert.equal(s.hand.phase, 'runout');
  runOut(s);
  assert.equal(chips(s), 2005);
});

test('timing out checks or folds, and two misses sit you out', () => {
  const s = deal([2000, 2000, 2000]);
  g.tick(s, 30_000);
  assert.equal(s.hand.players[2].folded, true);
  s.seats[0].missed = 1;
  g.tick(s, 60_000);
  assert.equal(s.seats[0].sittingOut, true);
  assert.equal(s.hand.phase, 'done');
});

test('leaving and coming back never refills your chips', () => {
  const s = deal([2000, 2000, 2000]);
  act(s, 'c', 'raise', 1500);
  g.stand(s, 'c', 0);
  act(s, 'a', 'fold');
  g.tick(s, 1e6);
  assert.equal(s.seats[2], null);
  g.sit(s, { id: 'c', username: 'C' }, 5, 1e6);
  assert.equal(s.seats[5].stack, 500);
  assert.equal(chips(s), 6000);
});
