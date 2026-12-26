import test from 'node:test';
import assert from 'node:assert/strict';
import { newDeck, prepareDeck, randomInt, shuffle, totalCut, verifyHand } from '../public/js/fair.js';
import { evaluate, scoreFive } from '../src/game/hands.js';

// How far counts are from perfectly even, in standard deviations. A fair shuffle
// stays under 6 except about once in a billion runs.
function unevenness(counts, expected) {
  const df = counts.length - 1;
  const chi = counts.reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0);
  return (chi - df) / Math.sqrt(2 * df);
}

test('a deck has 52 different cards, before and after shuffling', () => {
  assert.equal(new Set(newDeck()).size, 52);
  assert.deepEqual(shuffle(newDeck()).sort(), newDeck().sort());
});

test('random numbers are even', () => {
  const counts = Array(52).fill(0);
  for (let i = 0; i < 1_040_000; i += 1) counts[randomInt(52)] += 1;
  assert.ok(Math.abs(unevenness(counts, 20_000)) < 6);
});

test('every card is equally likely in every place in the deck', () => {
  const deck = newDeck();
  const at = new Map(deck.map((c, i) => [c, i]));
  const counts = Array.from({ length: 52 }, () => Array(52).fill(0));
  const rounds = 200_000;
  for (let r = 0; r < rounds; r += 1) shuffle(deck).forEach((c, place) => { counts[place][at.get(c)] += 1; });
  const flat = counts.flat();
  const expected = rounds / 52;
  const chi = flat.reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
  const df = 51 * 51;
  assert.ok(Math.abs(chi - df) / Math.sqrt(2 * df) < 6);
});

test('one card does not hint at the next', () => {
  const at = new Map(newDeck().map((c, i) => [c, i]));
  const counts = Array(52 * 52).fill(0);
  const rounds = 60_000;
  for (let r = 0; r < rounds; r += 1) {
    const d = shuffle(newDeck());
    for (let i = 0; i < 51; i += 2) counts[at.get(d[i]) * 52 + at.get(d[i + 1])] += 1;
  }
  const pairs = counts.filter((_, i) => i % 53 !== 0);
  assert.ok(Math.abs(unevenness(pairs, (rounds * 26) / (52 * 51))) < 6);
});

test('all 2,598,960 five-card hands are ranked in the known proportions', () => {
  const d = newDeck();
  const counts = Array(9).fill(0);
  for (let a = 0; a < 48; a += 1) for (let b = a + 1; b < 49; b += 1) for (let c = b + 1; c < 50; c += 1)
    for (let e = c + 1; e < 51; e += 1) for (let f = e + 1; f < 52; f += 1) counts[scoreFive([d[a], d[b], d[c], d[e], d[f]])[0]] += 1;
  assert.deepEqual(counts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
});

test('best hand is found from seven cards', () => {
  assert.equal(evaluate(['Ah', '2d', '3c', '4s', '5h', 'Kd', 'Kc']).name, 'Straight, Five high');
  assert.equal(evaluate(['Ah', 'Kh', 'Qh', 'Jh', 'Th', '9h', '2c']).name, 'Royal flush');
  assert.equal(evaluate(['7h', '7d', '7c', '4s', '4h', '4d', 'Ac']).name, 'Full house, Sevens over Fours');
  assert.equal(evaluate(['Ah', 'Ad', 'Kc', 'Ks', 'Qh', 'Qd', 'Jc']).name, 'Two pair, Aces and Kings');
});

test('changing a card, a cut or its place in the deck is detected', async () => {
  const deck = await prepareDeck('hand-1');
  const cuts = [{ seat: 0, value: 40 }, { seat: 1, value: 30 }];
  const cut = totalCut(cuts);
  const at = (p) => ({ ...deck.slots[(p + cut) % 52] });
  const make = () => ({
    hand: { id: 'hand-1', seals: [...deck.seals], cuts: structuredClone(cuts), cut, order: [0, 1], board: [5, 6, 7].map(at) },
    seats: [{ cards: [at(0), at(2)] }, { cards: [null, null] }]
  });
  const seen = { seals: [...deck.seals], cut: 40, seat: 0 };
  const passes = async (h) => (await verifyHand(seen, h.hand, h.seats)).every((c) => c.ok);

  assert.equal(await passes(make()), true);
  const swapped = make(); swapped.hand.board[0].card = swapped.hand.board[0].card === 'As' ? 'Ks' : 'As';
  assert.equal(await passes(swapped), false);
  const moved = make(); moved.hand.board[0] = at(20);
  assert.equal(await passes(moved), false);
  const ignored = make(); ignored.hand.cuts[0].value = 41;
  assert.equal(await passes(ignored), false);
  const resealed = make(); resealed.hand.seals[9] = 'x';
  assert.equal(await passes(resealed), false);
});
