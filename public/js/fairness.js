import { $, h } from './ui.js';
import { newDeck, RANKS, shuffle, SUITS } from './fair.js';

const ROUNDS = 100_000;
const SYMBOLS = { c: '♣', d: '♦', h: '♥', s: '♠' };
const pct = (n) => `${((n / ROUNDS) * 100).toFixed(2)}%`;

$('run').onclick = async () => {
  $('run').disabled = true;
  const deck = newDeck();
  const top = Object.fromEntries(deck.map((c) => [c, 0]));
  const seen = { pair: 0, suited: 0, aces: 0, flopPair: 0 };
  for (let done = 0; done < ROUNDS;) {
    for (let i = 0; i < 2500; i += 1, done += 1) {
      const d = shuffle(deck);
      top[d[0]] += 1;
      if (d[0][0] === d[1][0]) seen.pair += 1;
      if (d[0][1] === d[1][1]) seen.suited += 1;
      if (d[0][0] === 'A' && d[1][0] === 'A') seen.aces += 1;
      if (new Set([d[2][0], d[3][0], d[4][0]]).size < 3) seen.flopPair += 1;
    }
    $('run').textContent = `Shuffling… ${Math.round((done / ROUNDS) * 100)}%`;
    await new Promise((r) => setTimeout(r));
  }
  $('run').textContent = 'Shuffle another 100,000 decks';
  $('run').disabled = false;

  const expected = ROUNDS / 52;
  const chi = Object.values(top).reduce((sum, n) => sum + (n - expected) ** 2 / expected, 0);
  const row = (label, n, odds) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, pct(n)), h('td', {}, odds));
  $('results').replaceChildren(
    h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, ...['Dealt', 'This test', 'True odds'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, row('A pocket pair', seen.pair, '5.88%'), row('Two suited cards', seen.suited, '23.53%'),
        row('Pocket aces', seen.aces, '0.45%'), row('A pair or better on the flop', seen.flopPair, '17.18%'))),
    h('p', {}, `How often each card came off the top. Perfectly even would be about ${Math.round(expected)} each, give or take roughly 90.`),
    h('div', { class: 'counts' }, [...SUITS].map((s) => h('div', {}, [...RANKS].map((r) =>
      h('span', { class: 'dh'.includes(s) ? 'red' : '' }, h('b', {}, `${r === 'T' ? '10' : r}${SYMBOLS[s]}\uFE0E`), String(top[r + s])))))),
    h('p', {}, chi < 77.4
      ? 'The spread is what you’d expect from a fair shuffle.'
      : 'This run was more uneven than usual. A fair shuffle does that about 1 time in 100, so run it again: it shouldn’t keep happening.'));
};
