// The rules of one table: seats, blinds, betting, pots and what each player may see.
// Nothing here talks to the network or the clock; the table room passes both in.
import { dealPositions, randomInt, totalCut } from '../../public/js/fair.js';
import { compareScores, evaluate, handName } from './hands.js';
import { RULES, scoreGame } from './points.js';

export const CONFIG = { seats: 9, startingChips: 2000, smallBlind: 10, bigBlind: 20, turnMs: 30_000, rebuys: 1, finalPlayers: 3, missableDeals: 3, blindMs: 15 * 60_000 };
// Each step lasts blindMs. The last one stays until the game ends.
export const BLINDS = [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [400, 800], [600, 1200], [1000, 2000]];
const WAIT = { cutting: 2500, runout: 1700, showdown: 5000, uncontested: 4000, firstHand: 1200, rebuyChoice: 60_000, alone: 180_000 };
const STAGES = ['preflop', 'flop', 'turn', 'river'];

export class GameError extends Error {}
const refuse = (message) => { throw new GameError(message); };

export function createTable(code, league = null) {
  return {
    code,
    league,        // { id, name } when results count towards a league
    gameNumber: 1, // goes up with each new game at this table
    result: null,  // the finishing order of the last game
    unsaved: [],   // league results not yet in the database
    ending: false, // an admin has asked to stop after this hand
    config: { ...CONFIG },
    seats: Array(CONFIG.seats).fill(null),
    bank: {},      // chips of players who stood up, so leaving never refills a stack
    ledger: {},    // total chips each player has bought
    button: null,
    handNumber: 0,
    running: false,
    winner: null,  // set once one person has all the chips
    decideBy: null, // when the game is only waiting on rebuy choices
    aloneBy: null,  // when one player is waiting for missing people to come back
    final: false,   // the final three has started
    outsSeen: 0,
    blindLevel: 0,
    blindsUpAt: null,
    pausedAt: null,
    hand: null,
    deadline: null // when the table acts by itself: turn timer, next card, next hand
  };
}

/* ---------- Seats ---------- */

export const seatOf = (state, userId) => state.seats.findIndex((s) => s?.userId === userId);
const mySeat = (state, userId) => {
  const seat = seatOf(state, userId);
  return seat < 0 ? refuse('You are not sitting at this table.') : seat;
};
// Near the end of a game, someone who has lost their connection counts as away.
export const isReady = (state, s) => !!s && s.stack > 0 && !s.sittingOut && !s.leaving && (s.online !== false || !inFinal(state));
export const readyCount = (state) => state.seats.filter((s) => isReady(state, s)).length;
const handActive = (state) => !!state.hand && state.hand.phase !== 'done';

export function sit(state, user, seat, now) {
  const existing = seatOf(state, user.id);
  if (existing >= 0) {
    if (!state.seats[existing].leaving) refuse('You already have a seat.');
    refuse('Wait for this hand to finish.');
  }
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.seats.length) refuse('That seat does not exist.');
  if (state.seats[seat]) refuse('That seat is taken.');
  let stack = state.bank[user.id];
  if (state.winner) {
    stack ??= 0; // waiting for the next game
  } else if (state.ledger[user.id]?.out) {
    refuse('You are out of this game. You can join the next one.');
  } else if (stack === undefined) {
    stack = state.config.startingChips;
    state.ledger[user.id] = newEntry(user.username, stack);
  }
  delete state.bank[user.id];
  state.seats[seat] = { userId: user.id, username: user.username, stack, sittingOut: false, leaving: false, missed: 0, online: true };
  wake(state, now);
}

// `bust` is when someone last ran out of chips: [hand number, chips they had going in].
const newEntry = (username, bought) => ({ username, bought, rebuys: 0, out: false, played: 0, handsWon: 0, bust: null });

export function stand(state, userId, now) {
  const seat = mySeat(state, userId);
  const player = handActive(state) ? state.hand.players.find((p) => p.seat === seat) : null;
  if (!player) {
    vacate(state, seat);
    checkGame(state, now);
    return;
  }
  state.seats[seat].leaving = true;
  if (player.folded || player.allIn || state.hand.phase === 'runout') return;
  if (state.hand.phase === 'cutting') return; // folded as soon as the cards are out
  foldPlayer(state, player, now);
}

function vacate(state, seat) {
  const s = state.seats[seat];
  state.bank[s.userId] = s.stack;
  if (s.stack === 0 && limited(state) && state.ledger[s.userId]) state.ledger[s.userId].out = true;
  state.seats[seat] = null;
}

export function setSittingOut(state, userId, out, now) {
  const s = state.seats[mySeat(state, userId)];
  s.sittingOut = !!out;
  s.missed = 0;
  wake(state, now);
}

export function rebuy(state, userId, now) {
  const seat = mySeat(state, userId);
  if (state.seats[seat].stack > 0 || (handActive(state) && state.hand.players.some((p) => p.seat === seat))) {
    refuse('You can rebuy once you are out of chips.');
  }
  if (state.winner) refuse('This game is over.');
  const entry = state.ledger[userId];
  if (entry.out || rebuysLeft(state, userId) < 1) refuse('You have no rebuys left.');
  entry.rebuys = (entry.rebuys ?? 0) + 1;
  entry.bust = null;
  state.seats[seat].stack = state.config.startingChips;
  state.seats[seat].sittingOut = false;
  entry.bought += state.config.startingChips;
  wake(state, now);
}

/* ---------- Rebuys and winning ---------- */

// Tables made before rebuys were limited keep their old rules: unlimited, no winner.
const awayRules = (state) => state.config.finalPlayers !== undefined;
const limited = (state) => state.config.rebuys !== undefined;
const rebuysLeft = (state, userId) => (limited(state) ? state.config.rebuys - (state.ledger[userId]?.rebuys ?? 0) : Infinity);

const chipsOf = (state, id) => state.seats[seatOf(state, id)]?.stack ?? state.bank[id] ?? 0;
const isLive = (state, id) => isReady(state, state.seats[seatOf(state, id)]) && state.seats[seatOf(state, id)].online !== false;
const stillIn = (state) => Object.keys(state.ledger).filter((id) => !state.ledger[id].out);
const inFinal = (state) => awayRules(state) && !state.winner && (state.final || stillIn(state).length <= state.config.finalPlayers);
const awayHolders = (state) => stillIn(state).filter((id) => chipsOf(state, id) > 0 && !isLive(state, id));

function forfeit(state, id) {
  const chips = chipsOf(state, id);
  const seat = seatOf(state, id);
  if (seat >= 0) state.seats[seat].stack = 0;
  else state.bank[id] = 0;
  state.ledger[id].out = true;
  state.ledger[id].bust = [state.handNumber + 0.5, chips]; // after the last hand, before the next
  return { username: state.ledger[id].username, chips };
}

// Runs just before each deal. Returns what away players lose to this hand's pot.
function collectForfeits(state) {
  if (!awayRules(state)) return [];
  const ids = stillIn(state);
  const lost = [];
  const outs = Object.keys(state.ledger).length - ids.length;
  const choosing = ids.some((id) => chipsOf(state, id) === 0);
  // The final three starts when a knockout, not a break, leaves three or fewer playing.
  if (!state.final && !choosing && outs > state.outsSeen) {
    state.outsSeen = outs;
    if (ids.filter((id) => isLive(state, id)).length <= state.config.finalPlayers) {
      state.final = true;
      // Whoever was in the last hand has only just gone, so they get the three deals below.
      const recent = new Set(state.hand?.players.map((p) => p.userId));
      for (const id of awayHolders(state)) if (!recent.has(id)) lost.push(forfeit(state, id));
    }
  }
  const counting = inFinal(state);
  const away = new Set(awayHolders(state));
  for (const id of stillIn(state)) {
    const entry = state.ledger[id];
    if (!counting || !away.has(id)) entry.missedDeals = 0;
    else if ((entry.missedDeals ?? 0) >= state.config.missableDeals) lost.push(forfeit(state, id));
    else entry.missedDeals = (entry.missedDeals ?? 0) + 1;
  }
  return lost;
}

export function setPresence(state, connectedIds) {
  for (const s of state.seats) if (s) s.online = connectedIds.has(s.userId);
}

// Called after anything changes, so the table reacts to people coming and going.
export function refresh(state, now) {
  wake(state, now);
  checkGame(state, now);
}

/* ---------- Pausing ---------- */

// While paused the table's clock stands still, so no timer moves.
export const clock = (state, realNow) => state.pausedAt ?? realNow;

export function setPaused(state, paused, realNow) {
  if (paused) {
    if (!state.running) refuse('There is no game to pause.');
    state.pausedAt ??= realNow;
  } else if (state.pausedAt) {
    const gap = realNow - state.pausedAt;
    for (const key of ['deadline', 'decideBy', 'aloneBy', 'blindsUpAt']) if (state[key]) state[key] += gap;
    state.pausedAt = null;
  }
}

export function declineRebuy(state, userId, now) {
  const s = state.seats[mySeat(state, userId)];
  if (!limited(state) || state.winner) refuse('There is no rebuy to turn down.');
  if (s.stack > 0 || (handActive(state) && state.hand.players.some((p) => p.userId === userId))) refuse('You still have chips to play.');
  state.ledger[userId].out = true;
  checkGame(state, now);
}

// Between hands: ends the game when one person has every chip and nobody can still rebuy,
// or starts a countdown when it is only waiting on rebuys or on missing players.
function checkGame(state, now) {
  if (state.ending && state.running && !handActive(state) && (state.deadline === null || now >= state.deadline || state.decideBy || state.aloneBy)) {
    conclude(state, now, true);
    return;
  }
  if (!limited(state) || !state.running || state.winner || handActive(state)) return;
  if (state.deadline !== null && state.decideBy === null && !state.aloneBy) return; // still showing the last hand
  const ids = Object.keys(state.ledger);
  const holders = ids.filter((id) => chipsOf(state, id) > 0);
  const waiting = holders.length > 1;
  if (ids.length < 2 || holders.length === 0 || (waiting && (!awayRules(state) || readyCount(state) > 1))) return;
  if (ids.some((id) => chipsOf(state, id) === 0 && !state.ledger[id].out)) {
    state.decideBy ??= now + WAIT.rebuyChoice;
    state.deadline = state.decideBy;
    state.aloneBy = null;
    return;
  }
  state.decideBy = null;
  if (waiting) {
    // One player left at the table: the others get three minutes to come back.
    state.aloneBy = holders.some((id) => isLive(state, id)) ? state.aloneBy || now + WAIT.alone : null;
    state.deadline = state.aloneBy;
    return;
  }
  conclude(state, now, false);
}

// Finishing order: most chips first, then whoever lasted longest. Two people knocked out in the
// same hand are split by the chips they started it with. Only people who were dealt in count.
export function placings(state) {
  const players = Object.entries(state.ledger).filter(([, e]) => e.played > 0).map(([userId, e]) => ({
    userId, username: e.username, chips: chipsOf(state, userId), handsWon: e.handsWon ?? 0, rebuys: e.rebuys ?? 0, bust: e.bust ?? [0, 0]
  }));
  const compare = (a, b) => b.chips - a.chips || (a.chips > 0 ? 0 : b.bust[0] - a.bust[0] || b.bust[1] - a.bust[1]);
  players.sort(compare);
  let place = 0;
  return players.map((p, i) => {
    if (i === 0 || compare(players[i - 1], p) !== 0) place = i + 1; // dead level shares the place
    const { bust, ...rest } = p;
    return { ...rest, place };
  });
}

function conclude(state, now, early) {
  const places = placings(state);
  const holders = Object.keys(state.ledger).filter((id) => chipsOf(state, id) > 0);
  const first = early ? places.filter((p) => p.place === 1) : holders.map((id) => ({ userId: id, username: state.ledger[id].username, chips: chipsOf(state, id) }));
  state.winner = { userId: first[0].userId, username: first.map((p) => p.username).join(' and '), chips: first[0].chips };
  state.result = { number: state.gameNumber ?? 1, at: now, early, places, status: null };
  if (state.league) state.unsaved.push(structuredClone(state.result));
  state.running = false;
  state.ending = false;
  state.decideBy = null;
  state.aloneBy = null;
  state.deadline = null;
}

// Stops the game once the current hand is finished. Places then go by chips.
export function endGame(state, now) {
  if (!state.running || state.winner) refuse('There is no game to end.');
  if (placings(state).length < 2) refuse('Nobody has played a hand yet.');
  setPaused(state, false, now);
  state.ending = true;
  checkGame(state, now);
}

export function newGame(state, userId, now) {
  const seat = mySeat(state, userId);
  if (!state.winner) refuse('This game is not over yet.');
  if (state.seats.filter(Boolean).length < 2) refuse('You need at least two players.');
  state.seats[seat].sittingOut = false;
  state.bank = {};
  state.ledger = {};
  state.gameNumber = (state.gameNumber ?? 1) + 1;
  state.result = null;
  for (const s of state.seats.filter(Boolean)) {
    s.stack = state.config.startingChips;
    s.missed = 0;
    state.ledger[s.userId] = newEntry(s.username, s.stack);
  }
  state.winner = null;
  state.final = false;
  state.outsSeen = 0;
  setBlinds(state, 0, null);
  state.hand = null;
  state.running = true;
  wake(state, now);
}

export function startGame(state, userId, now) {
  mySeat(state, userId);
  if (state.winner) refuse('This game is over. Start a new one.');
  if (readyCount(state) < 2) refuse('You need at least two players.');
  state.running = true;
  wake(state, now);
}

function wake(state, now) {
  if ((state.decideBy || state.aloneBy) && readyCount(state) >= 2) {
    state.decideBy = null;
    state.aloneBy = null;
    state.deadline = null;
  }
  if (state.running && !handActive(state) && !state.deadline && readyCount(state) >= 2) state.deadline = now + WAIT.firstHand;
}

/* ---------- Dealing ---------- */

export const shouldDeal = (state, now) =>
  state.running && !handActive(state) && state.deadline !== null && now >= state.deadline && readyCount(state) >= 2;

function setBlinds(state, level, upAt) {
  if (!state.config.blindMs) return; // tables made before blinds went up
  state.blindLevel = level;
  state.blindsUpAt = upAt;
  [state.config.smallBlind, state.config.bigBlind] = BLINDS[level];
}

// Blinds only change between hands, one step at a time, so a long break never skips ahead.
function raiseBlinds(state, now) {
  const next = now + state.config.blindMs;
  if (!state.blindsUpAt) setBlinds(state, state.blindLevel, next);
  else if (now >= state.blindsUpAt) setBlinds(state, Math.min(state.blindLevel + 1, BLINDS.length - 1), next);
}

// Step one: the deck is already shuffled and sealed. Show the seals and ask for cuts.
export function openHand(state, deck, now) {
  if (handActive(state)) refuse('A hand is already being played.');
  if (state.config.blindMs) raiseBlinds(state, now);
  const forfeits = collectForfeits(state);
  const count = state.seats.length;
  const ready = state.seats.map((s, i) => (isReady(state, s) ? i : -1)).filter((i) => i >= 0);
  if (ready.length < 2) refuse('You need at least two players.');

  if (state.button === null) {
    state.button = ready[randomInt(ready.length)];
  } else {
    let next = state.button;
    do next = (next + 1) % count; while (!ready.includes(next));
    state.button = next;
  }
  // Seats in dealing order: left of the button first, the button last.
  const order = Array.from({ length: count }, (_, i) => (state.button + 1 + i) % count).filter((i) => ready.includes(i));

  state.handNumber += 1;
  state.hand = {
    id: deck.handId, number: state.handNumber, phase: 'cutting', stage: 'preflop', button: state.button, order,
    slots: deck.slots, seals: deck.seals, cuts: [], cut: null,
    players: order.map((seat) => ({
      seat, userId: state.seats[seat].userId, folded: false, allIn: false, bet: 0, contributed: 0, facedBet: null, lastAction: null
    })),
    forfeits, boardCount: 0, currentBet: 0, minRaise: state.config.bigBlind, toAct: null, revealed: false, results: null
  };
  for (const p of state.hand.players) state.ledger[p.userId].played = (state.ledger[p.userId].played ?? 0) + 1;
  state.deadline = now + WAIT.cutting;
}

export function addCut(state, userId, handId, value) {
  const hand = state.hand;
  if (!hand || hand.phase !== 'cutting' || hand.id !== handId) return;
  const player = hand.players.find((p) => p.userId === userId);
  if (!player || hand.cuts.some((c) => c.seat === player.seat)) return;
  if (!Number.isInteger(value) || value < 0 || value > 51) refuse('That is not a valid cut.');
  hand.cuts.push({ seat: player.seat, value });
}

export const cutsComplete = (state, connectedIds) =>
  state.hand?.phase === 'cutting' &&
  state.hand.players.every((p) => !connectedIds.has(p.userId) || state.hand.cuts.some((c) => c.seat === p.seat));

// Step two: cut the sealed deck, deal, and post the blinds.
export function dealHand(state, now) {
  const hand = state.hand;
  hand.cut = totalCut(hand.cuts);
  hand.phase = 'betting';
  const headsUp = hand.players.length === 2;
  const small = headsUp ? 1 : 0; // heads-up, the button posts the small blind and acts first
  const big = headsUp ? 0 : 1;
  putIn(state, hand.players[small], state.config.smallBlind);
  putIn(state, hand.players[big], state.config.bigBlind);
  hand.currentBet = state.config.bigBlind;
  moveOn(state, big, now);
  for (const p of hand.players) {
    if (hand.phase === 'betting' && state.seats[p.seat].leaving && !p.folded && !p.allIn) foldPlayer(state, p, now);
  }
}

const cardAt = (hand, position) => hand.slots[(position + hand.cut) % 52];
export const holeCards = (hand, index) => dealPositions(hand.players.length).hole[index].map((p) => cardAt(hand, p));
export const boardCards = (hand) => dealPositions(hand.players.length).board.slice(0, hand.boardCount).map((p) => cardAt(hand, p));

/* ---------- Betting ---------- */

function putIn(state, player, amount) {
  const seat = state.seats[player.seat];
  const paid = Math.min(seat.stack, amount);
  seat.stack -= paid;
  player.bet += paid;
  player.contributed += paid;
  if (seat.stack === 0) player.allIn = true;
}

const live = (hand) => hand.players.filter((p) => !p.folded);
const othersWhoCanAct = (hand, player) => live(hand).some((p) => p !== player && !p.allIn);

function amountToCall(hand, player) {
  // When everyone else is all-in, only their actual bets need matching.
  const target = othersWhoCanAct(hand, player)
    ? hand.currentBet
    : Math.max(0, ...live(hand).filter((p) => p !== player).map((p) => p.bet));
  return Math.max(0, target - player.bet);
}

const mustAct = (hand, p) =>
  !p.folded && !p.allIn && (amountToCall(hand, p) > 0 || (p.facedBet === null && othersWhoCanAct(hand, p)));

export function legalActions(state, seat) {
  const hand = state.hand;
  if (hand?.phase !== 'betting' || hand.toAct === null || hand.players[hand.toAct].seat !== seat) return null;
  const player = hand.players[hand.toAct];
  const stack = state.seats[seat].stack;
  const toCall = Math.min(stack, amountToCall(hand, player));
  const maxTo = player.bet + stack;
  // A short all-in does not let players who already acted raise again.
  const reopened = player.facedBet === null || hand.currentBet - player.facedBet >= hand.minRaise;
  const canRaise = reopened && othersWhoCanAct(hand, player) && maxTo > hand.currentBet;
  return {
    toCall,
    canCheck: toCall === 0,
    raise: canRaise ? { min: Math.min(maxTo, hand.currentBet + hand.minRaise), max: maxTo } : null
  };
}

export function act(state, userId, action, now) {
  const seat = mySeat(state, userId);
  if (state.pausedAt) refuse('The game is paused.');
  const legal = legalActions(state, seat) ?? refuse('It is not your turn.');
  const hand = state.hand;
  if (action.handId !== hand.id) refuse('That hand is over.');
  const player = hand.players[hand.toAct];

  if (action.move === 'fold') {
    player.folded = true;
    player.lastAction = 'Fold';
  } else if (action.move === 'check') {
    if (!legal.canCheck) refuse(`You need to call ${legal.toCall}, raise or fold.`);
    player.lastAction = 'Check';
  } else if (action.move === 'call') {
    if (legal.canCheck) refuse('There is nothing to call.');
    putIn(state, player, legal.toCall);
    player.lastAction = player.allIn ? 'All-in' : 'Call';
  } else if (action.move === 'raise') {
    if (!legal.raise) refuse('You cannot raise here.');
    const to = action.to;
    if (!Number.isInteger(to) || to < legal.raise.min || to > legal.raise.max) {
      refuse(`Raise to between ${legal.raise.min} and ${legal.raise.max}.`);
    }
    const opening = hand.currentBet === 0;
    const size = to - hand.currentBet;
    putIn(state, player, to - player.bet);
    if (size >= hand.minRaise) hand.minRaise = size;
    hand.currentBet = to;
    player.lastAction = player.allIn ? 'All-in' : opening ? 'Bet' : 'Raise';
  } else {
    refuse('Unknown move.');
  }
  player.facedBet = hand.currentBet;
  state.seats[seat].missed = 0;
  moveOn(state, hand.toAct, now);
}

function foldPlayer(state, player, now) {
  const hand = state.hand;
  player.folded = true;
  player.lastAction = 'Fold';
  const index = hand.players.indexOf(player);
  if (index === hand.toAct || live(hand).length === 1 || !mustAct(hand, hand.players[hand.toAct])) moveOn(state, hand.toAct, now);
}

function moveOn(state, from, now) {
  const hand = state.hand;
  if (live(hand).length === 1) return finish(state, now);
  const n = hand.players.length;
  for (let step = 1; step <= n; step += 1) {
    const index = (from + step) % n;
    if (mustAct(hand, hand.players[index])) {
      hand.toAct = index;
      state.deadline = now + state.config.turnMs;
      return undefined;
    }
  }
  return endStreet(state, now);
}

function endStreet(state, now) {
  const hand = state.hand;
  hand.toAct = null;
  if (hand.boardCount === 5) return finish(state, now);
  if (live(hand).filter((p) => !p.allIn).length <= 1) {
    // No more betting is possible: turn the hands over and run out the board.
    hand.phase = 'runout';
    hand.revealed = true;
    state.deadline = now + WAIT.runout;
    return undefined;
  }
  nextStreet(state);
  return moveOn(state, hand.players.length - 1, now); // first live player left of the button
}

function nextStreet(state) {
  const hand = state.hand;
  hand.boardCount = hand.boardCount === 0 ? 3 : hand.boardCount + 1;
  hand.stage = STAGES[hand.boardCount - 2];
  hand.currentBet = 0;
  hand.minRaise = state.config.bigBlind;
  for (const p of hand.players) {
    p.bet = 0;
    p.facedBet = null;
    if (!p.folded && !p.allIn) p.lastAction = null;
  }
}

/* ---------- Paying out ---------- */

// Splits the chips into a main pot and side pots. Folded players' chips stay in.
export function buildPots(players) {
  const alive = players.filter((p) => !p.folded);
  const levels = [...new Set(alive.map((p) => p.contributed))].sort((a, b) => a - b);
  const pots = [];
  let previous = 0;
  levels.forEach((level, i) => {
    const top = i === levels.length - 1 ? Infinity : level;
    const amount = players.reduce((sum, p) => sum + Math.max(0, Math.min(p.contributed, top) - previous), 0);
    if (amount > 0) pots.push({ amount, eligible: alive.filter((p) => p.contributed >= level) });
    previous = level;
  });
  return pots;
}

const forfeited = (hand) => (hand.forfeits ?? []).reduce((sum, f) => sum + f.chips, 0);

function finish(state, now) {
  const hand = state.hand;
  const contenders = live(hand);

  // Chips nobody matched go straight back.
  const byChips = [...hand.players].sort((a, b) => b.contributed - a.contributed);
  const extra = byChips[0].contributed - byChips[1].contributed;
  if (extra > 0 && !byChips[0].folded) {
    byChips[0].contributed -= extra;
    byChips[0].bet = Math.max(0, byChips[0].bet - extra);
    state.seats[byChips[0].seat].stack += extra;
  }

  const contested = contenders.length > 1;
  const ranks = new Map();
  if (contested) {
    hand.revealed = true;
    const board = boardCards(hand).map((c) => c.card);
    hand.players.forEach((p, i) => {
      if (!p.folded) ranks.set(p, evaluate([...holeCards(hand, i).map((c) => c.card), ...board]));
    });
  }

  const pots = buildPots(hand.players);
  pots[0].amount += forfeited(hand); // chips from players who never came back
  hand.results = pots.map((pot) => {
    let winners = pot.eligible;
    if (contested) {
      const best = winners.reduce((a, b) => (compareScores(ranks.get(b).score, ranks.get(a).score) > 0 ? b : a));
      winners = winners.filter((p) => compareScores(ranks.get(p).score, ranks.get(best).score) === 0);
    }
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount % winners.length; // odd chips go to the first winners left of the button
    return {
      amount: pot.amount,
      hand: contested ? ranks.get(winners[0]).name : null,
      winners: winners.map((p) => {
        const won = share + (odd > 0 ? 1 : 0);
        odd -= 1;
        state.seats[p.seat].stack += won;
        return { seat: p.seat, username: state.seats[p.seat].username, amount: won, cards: contested ? ranks.get(p).cards : [] };
      })
    };
  });

  // A hand won is the main pot, or a share of it. Winning only a side pot doesn't count.
  for (const w of hand.results[0].winners) {
    const entry = state.ledger[state.seats[w.seat].userId];
    entry.handsWon = (entry.handsWon ?? 0) + 1;
  }
  for (const p of hand.players) {
    if (state.seats[p.seat].stack === 0) state.ledger[p.userId].bust = [hand.number, p.contributed];
    if (state.seats[p.seat].stack === 0 && rebuysLeft(state, p.userId) < 1) state.ledger[p.userId].out = true;
  }
  hand.phase = 'done';
  hand.toAct = null;
  state.deadline = now + (contested ? WAIT.showdown : WAIT.uncontested);
}

/* ---------- The clock ---------- */

// Runs whatever is due. Dealing a new hand is left to the room, which prepares the deck.
export function tick(state, now) {
  if (state.deadline === null || now < state.deadline) return;
  const hand = state.hand;
  if (hand?.phase === 'cutting') {
    dealHand(state, now);
  } else if (hand?.phase === 'betting') {
    const player = hand.players[hand.toAct];
    const seat = state.seats[player.seat];
    const missed = seat.missed + 1;
    act(state, player.userId, { handId: hand.id, move: legalActions(state, player.seat).canCheck ? 'check' : 'fold' }, now);
    seat.missed = missed;
    if (missed >= 2) seat.sittingOut = true;
  } else if (hand?.phase === 'runout') {
    if (hand.boardCount < 5) {
      nextStreet(state);
      state.deadline = now + WAIT.runout;
    } else {
      finish(state, now);
    }
  } else {
    state.seats.forEach((s, i) => { if (s?.leaving) vacate(state, i); });
    if (state.decideBy) { // out of time to choose
      state.seats.forEach((s) => { if (s?.stack === 0) state.ledger[s.userId].out = true; });
      state.decideBy = null;
    } else if (state.aloneBy) { // nobody came back in time
      const last = state.seats.find((s) => isReady(state, s) && s.online !== false);
      if (last) for (const id of awayHolders(state)) last.stack += forfeit(state, id).chips;
      state.aloneBy = null;
    }
    if (!state.running || readyCount(state) < 2) state.deadline = null;
    checkGame(state, now);
  }
}

/* ---------- What one person is allowed to see ---------- */

// Built field by field on purpose: anything not listed here never leaves the server.
export function viewFor(state, userId, connectedIds, now) {
  const hand = state.hand;
  const you = seatOf(state, userId);
  const dealt = hand && hand.phase !== 'cutting';
  const reveal = (c) => ({ card: c.card, slot: c.slot, salt: c.salt });

  const seats = state.seats.map((s, seat) => {
    if (!s) return null;
    const index = hand ? hand.players.findIndex((p) => p.seat === seat && p.userId === s.userId) : -1;
    const p = index >= 0 ? hand.players[index] : null;
    const visible = dealt && p && (s.userId === userId || (hand.revealed && !p.folded));
    return {
      username: s.username, stack: s.stack, sittingOut: s.sittingOut, leaving: s.leaving, out: !!state.ledger[s.userId]?.out, connected: connectedIds.has(s.userId),
      inHand: !!p, folded: !!p?.folded, allIn: !!p?.allIn, bet: p?.bet ?? 0, lastAction: p?.lastAction ?? null,
      cards: dealt && p ? (visible ? holeCards(hand, index).map(reveal) : [null, null]) : []
    };
  });

  // Worked out only from this person's own cards and the board.
  const mine = dealt && you >= 0 ? hand.players.findIndex((p) => p.seat === you && p.userId === userId && !p.folded) : -1;
  const yourHand = mine < 0 ? null : handName([...holeCards(hand, mine), ...boardCards(hand)].map((c) => c.card));

  const scores = Object.entries(state.ledger).map(([id, entry]) => {
    const seat = seatOf(state, id);
    const inPot = handActive(state) ? hand.players.find((p) => p.userId === id)?.contributed ?? 0 : 0;
    const chips = (seat >= 0 ? state.seats[seat].stack : state.bank[id] ?? 0) + inPot;
    return { username: entry.username, bought: entry.bought, chips, net: chips - entry.bought, rebuys: entry.rebuys ?? 0, handsWon: entry.handsWon ?? 0, out: !!entry.out };
  }).sort((a, b) => b.net - a.net);

  return {
    code: state.code, config: state.config, running: state.running, you: you < 0 ? null : you, yourHand, seats, scores,
    now, deadline: state.pausedAt ? null : state.deadline, decideBy: state.pausedAt ? null : state.decideBy ?? null,
    aloneBy: state.pausedAt ? null : state.aloneBy ?? null, paused: !!state.pausedAt,
    blindsUpAt: state.pausedAt || !state.running || state.blindLevel === BLINDS.length - 1 ? null : state.blindsUpAt ?? null,
    away: state.running && inFinal(state)
      ? awayHolders(state).map((id) => ({ username: state.ledger[id].username, dealsLeft: state.config.missableDeals - (state.ledger[id].missedDeals ?? 0) })) : [],
    winner: state.winner ? { username: state.winner.username, chips: state.winner.chips } : null,
    league: state.league ? { id: state.league.id, name: state.league.name, minPlayers: RULES.minPlayers } : null, ending: !!state.ending,
    result: state.result ? {
      early: state.result.early, status: state.result.status,
      places: scoreGame(state.result.places).map(({ username, place, points, mostHands, handsWon }) => ({ username, place, points, mostHands, handsWon }))
    } : null,
    canRebuy: you >= 0 && !state.winner && state.seats[you].stack === 0 && !state.ledger[userId].out && rebuysLeft(state, userId) > 0,
    legal: you < 0 || state.pausedAt ? null : legalActions(state, you),
    hand: hand && {
      id: hand.id, number: hand.number, phase: hand.phase, stage: hand.stage, button: hand.button, order: hand.order,
      seals: hand.seals, cuts: dealt ? hand.cuts : [], cut: hand.cut,
      board: dealt ? boardCards(hand).map(reveal) : [],
      pot: hand.players.reduce((sum, p) => sum + p.contributed, 0) + forfeited(hand), forfeits: hand.forfeits ?? [],
      currentBet: hand.currentBet, toAct: hand.toAct === null ? null : hand.players[hand.toAct].seat,
      results: hand.results
    }
  };
}
