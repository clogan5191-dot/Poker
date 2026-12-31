import test from 'node:test';
import assert from 'node:assert/strict';
import { newDeck } from '../public/js/fair.js';
import { handName } from '../src/game/hands.js';
import * as g from '../src/game/engine.js';

test('names the best hand before and after the flop', () => {
  assert.equal(handName(['7h', 'Ah']), 'High card, Ace'); // suited is not a flush yet
  assert.equal(handName(['6h', '6d']), 'Pair of Sixes');
  assert.equal(handName(['Kh', 'Kd', 'Kc', '2s', '7h']), 'Three Kings');
  assert.equal(handName(['Ah', '9d', '4c', '2s', '7h']), 'High card, Ace');
});

test('each player is told only their own best hand, on every street, until they fold', () => {
  const s = g.createTable('TEST');
  ['a', 'b', 'c'].forEach((id, i) => g.sit(s, { id, username: id }, i, 0));
  s.button = 1;
  s.running = true;
  // a: K K, b: A 7, c: 3 2. Board: K 9 4, then 7, then 7.
  const top = ['Kh', 'As', '3c', 'Kd', '7s', '2d', '5h', 'Kc', '9d', '4s', '5c', '7h', '5d', '7d'];
  const cards = [...top, ...newDeck().filter((c) => !top.includes(c))];
  const hands = () => ['a', 'b', 'c', 'stranger'].map((id) => g.viewFor(s, id, new Set(), 0).yourHand);
  const act = (who, move) => g.act(s, who, { handId: 'h', move }, 0);

  g.openHand(s, { handId: 'h', slots: cards.map((card, slot) => ({ card, slot, salt: `${slot}` })), seals: [] }, 0);
  assert.deepEqual(hands(), [null, null, null, null]); // nothing before the deal
  g.dealHand(s, 0);
  assert.deepEqual(hands(), ['Pair of Kings', 'High card, Ace', 'High card, Three', null]);
  act('c', 'fold'); act('a', 'call'); act('b', 'check');
  assert.deepEqual(hands(), ['Three Kings', 'High card, Ace', null, null]);
  act('a', 'check'); act('b', 'check');
  assert.deepEqual(hands(), ['Three Kings', 'Pair of Sevens', null, null]);
  act('a', 'check'); act('b', 'check');
  assert.deepEqual(hands(), ['Full house, Kings over Sevens', 'Three Sevens', null, null]);
});
