// The shuffle and the fairness checks. The game server and the players' browsers both
// run this exact file, so what you can test on the Fairness page is what deals the cards.

export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';

export function newDeck() {
  return [...SUITS].flatMap((suit) => [...RANKS].map((rank) => rank + suit));
}

// Random numbers come from the system's cryptographic generator, never Math.random().
const pool = new Uint32Array(1024);
let used = pool.length;
function random32() {
  if (used === pool.length) {
    crypto.getRandomValues(pool);
    used = 0;
  }
  const value = pool[used];
  pool[used] = 0;
  used += 1;
  return value;
}

// A whole number from 0 to max - 1, every one exactly equally likely. Values that would
// favour the low numbers are thrown away and drawn again.
export function randomInt(max) {
  const limit = Math.floor(2 ** 32 / max) * max;
  let value = random32();
  while (value >= limit) value = random32();
  return value % max;
}

// Fisher-Yates: every one of the 52! orders is equally likely.
export function shuffle(cards) {
  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function randomHex(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The seal for one card. The salt stops anyone working the card out from its seal.
export function sealCard(handId, slot, card, salt) {
  return sha256(`${handId}|${slot}|${card}|${salt}`);
}

// A freshly shuffled deck plus a seal for each of its 52 slots.
export async function prepareDeck(handId) {
  const slots = shuffle(newDeck()).map((card, slot) => ({ card, slot, salt: randomHex(16) }));
  const seals = await Promise.all(slots.map((s) => sealCard(handId, s.slot, s.card, s.salt)));
  return { handId, slots, seals };
}

// Which cards from the top of the cut deck go where, with a burn before each street.
export function dealPositions(playerCount) {
  const n = playerCount;
  return {
    hole: Array.from({ length: n }, (_, i) => [i, i + n]),
    board: [2 * n + 1, 2 * n + 2, 2 * n + 3, 2 * n + 5, 2 * n + 7]
  };
}

export function totalCut(cuts) {
  return cuts.reduce((sum, c) => sum + c.value, 0) % 52;
}

// Checks a hand from one player's side. `seen` is what this browser recorded before the
// deal: the seals it was shown and the cut it sent. `hand` and `seats` are what the
// server says happened. Returns a list of checks, each passed or failed.
export async function verifyHand(seen, hand, seats) {
  const checks = [];
  const add = (label, ok) => checks.push({ label, ok });

  add('The sealed deck is the one shown before the deal',
    hand.seals.length === 52 && seen.seals.length === 52 && hand.seals.every((s, i) => s === seen.seals[i]));

  if (seen.cut !== null) {
    const mine = hand.cuts.find((c) => c.seat === seen.seat);
    add('Your cut of the deck was used', !!mine && mine.value === seen.cut);
  }
  add('Everyone’s cuts add up to the final cut', totalCut(hand.cuts) === hand.cut);

  const positions = dealPositions(hand.order.length);
  const shown = hand.board.map((c, i) => ({ ...c, position: positions.board[i] }));
  hand.order.forEach((seat, i) => {
    (seats[seat]?.cards ?? []).forEach((c, k) => {
      if (c) shown.push({ ...c, position: positions.hole[i][k] });
    });
  });

  const seals = await Promise.all(shown.map((c) => sealCard(hand.id, c.slot, c.card, c.salt)));
  add(`All ${shown.length} cards you saw match their seals`, seals.every((s, i) => s === seen.seals[shown[i].slot]));
  add('Every card came from its proper place in the deck', shown.every((c) => c.slot === (c.position + hand.cut) % 52));
  add('No card appeared twice', new Set(shown.map((c) => c.card)).size === shown.length);
  return checks;
}
