// Hand ranking: finds the best five cards out of up to seven.
import { RANKS } from '../../public/js/fair.js';

const NAMES = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const WORDS = { 14: 'Ace', 13: 'King', 12: 'Queen', 11: 'Jack', 10: 'Ten', 9: 'Nine', 8: 'Eight', 7: 'Seven', 6: 'Six', 5: 'Five', 4: 'Four', 3: 'Three', 2: 'Two' };
const plural = (v) => (v === 6 ? 'Sixes' : `${WORDS[v]}s`);

// Returns [category, ...tiebreakers], best compared from left to right.
export function scoreFive(cards) {
  const values = cards.map((c) => RANKS.indexOf(c[0]) + 2).sort((a, b) => b - a);
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const order = groups.map((g) => g[0]);
  const flush = cards.every((c) => c[1] === cards[0][1]);

  let straight = 0;
  if (groups.length === 5) {
    if (values[0] - values[4] === 4) straight = values[0];
    else if (values[0] === 14 && values[1] === 5) straight = 5; // A-2-3-4-5
  }

  if (straight && flush) return [8, straight];
  if (groups[0][1] === 4) return [7, ...order];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, ...order];
  if (flush) return [5, ...order];
  if (straight) return [4, straight];
  if (groups[0][1] === 3) return [3, ...order];
  if (groups[0][1] === 2 && groups[1][1] === 2) return [2, ...order];
  if (groups[0][1] === 2) return [1, ...order];
  return [0, ...order];
}

export function compareScores(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

export function evaluate(cards) {
  let best = null;
  const pick = (start, chosen) => {
    if (chosen.length === 5) {
      const score = scoreFive(chosen);
      if (!best || compareScores(score, best.score) > 0) best = { score, cards: chosen };
      return;
    }
    for (let i = start; i <= cards.length - (5 - chosen.length); i += 1) pick(i + 1, [...chosen, cards[i]]);
  };
  pick(0, []);
  return { ...best, name: describe(best.score) };
}

// The name of the best hand so far. Before the flop that is just a pair or a high card.
export function handName(cards) {
  if (cards.length >= 5) return evaluate(cards).name;
  const [a, b] = cards.map((c) => RANKS.indexOf(c[0]) + 2).sort((x, y) => y - x);
  return describe(a === b ? [1, a] : [0, a, b]);
}

export function describe([category, a, b]) {
  switch (category) {
    case 8: return a === 14 ? 'Royal flush' : `Straight flush, ${WORDS[a]} high`;
    case 7: return `Four ${plural(a)}`;
    case 6: return `Full house, ${plural(a)} over ${plural(b)}`;
    case 5: return `Flush, ${WORDS[a]} high`;
    case 4: return `Straight, ${WORDS[a]} high`;
    case 3: return `Three ${plural(a)}`;
    case 2: return `Two pair, ${plural(a)} and ${plural(b)}`;
    case 1: return `Pair of ${plural(a)}`;
    default: return `${NAMES[category]}, ${WORDS[a]}`;
  }
}
