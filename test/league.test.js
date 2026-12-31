import test from 'node:test';
import assert from 'node:assert/strict';
import { newDeck } from '../public/js/fair.js';
import { scoreGame, standings } from '../src/game/points.js';
import * as g from '../src/game/engine.js';

const all = new Set('abcdef');
function table(stacks) {
  const s = g.createTable('TEST', { id: 'l', name: 'League' });
  stacks.forEach((stack, i) => { g.sit(s, { id: 'abcdef'[i], username: 'abcdef'[i] }, i, 0); s.seats[i].stack = stack; });
  s.button = stacks.length - 2; // so seat 0 is dealt first
  g.startGame(s, 'a', 0);
  return s;
}
// Deals with chosen hole cards, given in seat order.
function deal(s, hole, board) {
  const n = hole.length;
  const top = [...hole.map((h) => h[0]), ...hole.map((h) => h[1])];
  const spare = newDeck().filter((c) => ![...top, ...board].includes(c));
  const cards = [...top, spare.pop(), ...board.slice(0, 3), spare.pop(), board[3], spare.pop(), board[4]];
  assert.equal(cards.length, n * 2 + 8);
  g.openHand(s, { handId: 'h', slots: [...cards, ...spare].map((card, slot) => ({ card, slot, salt: `${slot}` })), seals: [] }, s.deadline);
  g.dealHand(s, s.deadline);
}
const act = (s, move, to) => g.act(s, s.hand.players[s.hand.toAct].userId, { handId: 'h', move, to }, 0);
const shove = (s) => { while (s.hand.phase === 'betting') { const l = g.legalActions(s, s.hand.players[s.hand.toAct].seat); act(s, l.raise ? 'raise' : l.canCheck ? 'check' : 'call', l.raise?.max); } while (s.hand.phase !== 'done') g.tick(s, s.deadline); };
const order = (s) => g.placings(s).map((p) => `${p.place}${p.userId}`).join(' ');
const BOARD = ['2c', '7d', '9h', 'Js', '4c'];

test('two out in the same hand: more chips at the start of it places higher', () => {
  const s = table([2000, 500, 900, 300]);
  deal(s, [['As', 'Ah'], ['Ks', 'Kh'], ['Qs', 'Qh'], ['Ts', 'Th']], BOARD);
  shove(s);
  assert.equal(order(s), '1a 2c 3b 4d');
  assert.equal(s.ledger.a.handsWon, 1);
  for (const id of ['b', 'c', 'd']) g.declineRebuy(s, id, s.deadline);
  g.tick(s, s.deadline);
  assert.equal(s.winner.username, 'a');
  assert.deepEqual(scoreGame(s.unsaved[0].places).map((p) => p.points), [6, 3, 1, 0]);
});

test('dead level shares the place, and a rebuy puts you back in the running', () => {
  const s = table([2000, 500, 500, 300]);
  deal(s, [['As', 'Ah'], ['Ks', 'Kh'], ['Qs', 'Qh'], ['Ts', 'Th']], BOARD);
  shove(s);
  assert.equal(order(s), '1a 2b 2c 4d');
  g.rebuy(s, 'd', s.deadline);
  assert.equal(order(s), '1a 2d 3b 3c');
});

test('winning only a side pot is not a hand won; a split pot counts for everyone in it', () => {
  const s = table([300, 2000, 2000, 2000]);
  deal(s, [['As', 'Ah'], ['Ks', 'Kh'], ['Qs', 'Qh'], ['Ts', 'Th']], BOARD);
  shove(s);
  assert.deepEqual('abcd'.split('').map((id) => s.ledger[id].handsWon), [1, 0, 0, 0]); // b takes the side pot
  const t = table([2000, 2000]);
  deal(t, [['As', 'Kd'], ['Ah', 'Kc']], BOARD);
  shove(t);
  assert.deepEqual([t.ledger.a.handsWon, t.ledger.b.handsWon], [1, 1]);
});

test('ending early waits for the hand, shows the result, then places everyone by chips', () => {
  const s = table([2000, 2000, 2000, 2000]);
  assert.throws(() => g.endGame(s, 0), g.GameError); // nothing played yet
  deal(s, [['As', 'Ah'], ['Ks', 'Kh'], ['Qs', 'Qh'], ['Ts', 'Th']], BOARD);
  act(s, 'raise', 200);
  g.setPaused(s, true, 1);
  g.endGame(s, 1);
  assert.equal(s.pausedAt, null);
  assert.equal(s.winner, null);
  while (s.hand.phase === 'betting') act(s, 'fold');
  g.refresh(s, s.deadline - 1);
  assert.equal(s.winner, null); // still showing who won the hand
  g.refresh(s, s.deadline);
  assert.equal(s.winner.username, 'c');
  assert.equal(g.shouldDeal(s, 1e12), false);
  assert.equal(order(s), '1c 2d 3a 4b'); // d lost nothing, a the small blind, b the big one
  assert.equal(s.unsaved[0].early, true);
  g.newGame(s, 'a', 0);
  assert.equal(s.gameNumber, 2);
  assert.equal(s.result, null);
  assert.equal(s.ledger.c.handsWon, 0);
});

test('someone who sat down but was never dealt in is not placed', () => {
  const s = table([2000, 2000, 2000]);
  deal(s, [['As', 'Ah'], ['Ks', 'Kh'], ['Qs', 'Qh']], BOARD);
  g.sit(s, { id: 'f', username: 'f' }, 7, 0);
  assert.ok(!order(s).includes('f'));
});

test('the result is shown to the table without anyone’s account id', () => {
  const s = table([2000, 2000]);
  for (const id of ['a', 'b']) { s.ledger[`id-${id}`] = s.ledger[id]; delete s.ledger[id]; s.seats['ab'.indexOf(id)].userId = `id-${id}`; }
  deal(s, [['As', 'Ah'], ['Ks', 'Kh']], BOARD);
  act(s, 'fold');
  g.endGame(s, s.deadline);
  const text = JSON.stringify(g.viewFor(s, 'watcher', all, 0));
  assert.ok(s.result && !text.includes('id-'));
});

test('points: most hands won is shared on a tie and never given for none', () => {
  const score = (...hands) => scoreGame(hands.map((handsWon, i) => ({ place: i + 1, handsWon }))).map((p) => p.points);
  assert.deepEqual(score(9, 4, 4, 9), [6, 3, 1, 1]);
  assert.deepEqual(score(0, 0, 0, 0), [5, 3, 1, 0]);
});

test('standings add up, split ties by wins, and share a rank when still level', () => {
  const r = (username, place, points, mostHands = false) => ({ username, place, points, mostHands, handsWon: 2, rebuys: 1 });
  const table = standings(['cat', 'dan', 'eve'], [r('ann', 1, 5), r('bob', 2, 3), r('cat', 3, 1), r('bob', 3, 2, true)]);
  assert.deepEqual(table.map((x) => [x.rank, x.username, x.points, x.wins, x.topThree]),
    [[1, 'ann', 5, 1, 1], [2, 'bob', 5, 0, 2], [3, 'cat', 1, 0, 1], [4, 'dan', 0, 0, 0], [4, 'eve', 0, 0, 0]]);
  assert.equal(table[1].handsWon, 4);
});
