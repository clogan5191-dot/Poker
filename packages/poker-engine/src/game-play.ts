import { createWaitingTableState, shuffleDeck, type Card, type HandEvent, type PokerAction, type TablePlayer, type TableState } from './index';

type HandScore = {
  category: number;
  kickers: number[];
  name: string;
};

type HandEvaluation = {
  score: HandScore;
  cards: Card[];
};

const rankValueMap = new Map<string, number>([
  ['A', 14],
  ['K', 13],
  ['Q', 12],
  ['J', 11],
  ['10', 10],
  ['9', 9],
  ['8', 8],
  ['7', 7],
  ['6', 6],
  ['5', 5],
  ['4', 4],
  ['3', 3],
  ['2', 2]
]);

export function createRealtimeTable(tableId: string, participants: Array<{ userId: string; username: string }>): TableState {
  return createWaitingTableState(tableId, participants);
}

export function addParticipant(
  state: TableState,
  participant: { userId: string; username: string }
): TableState {
  const existingPlayer = state.players.find((player) => player.userId === participant.userId);

  if (existingPlayer) {
    return {
      ...state,
      players: state.players.map((player) =>
        player.userId === participant.userId ? { ...player, username: participant.username } : player
      )
    };
  }

  return {
    ...state,
    players: [
      ...state.players,
      {
        userId: participant.userId,
        username: participant.username,
        stack: 2000,
        folded: false,
        allIn: false,
        bet: 0,
        contributed: 0,
        holeCards: null
      }
    ],
    auditTrail: [...state.auditTrail, `join:${participant.userId}`],
    handEvents: [...state.handEvents, { type: 'player-joined', userId: participant.userId, username: participant.username }]
  };
}

function rankValue(rank: string) {
  return rankValueMap.get(rank) ?? 0;
}

function compareArrays(left: number[], right: number[]) {
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

function compareScores(left: HandScore, right: HandScore) {
  if (left.category !== right.category) {
    return left.category - right.category;
  }

  return compareArrays(left.kickers, right.kickers);
}

function getNextActiveIndex(state: TableState, startIndex: number) {
  if (state.players.length === 0) {
    return 0;
  }

  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const nextIndex = (startIndex + offset) % state.players.length;
    const player = state.players[nextIndex];
    if (!player.folded && !player.allIn && player.stack > 0) {
      return nextIndex;
    }
  }

  return startIndex;
}

function getActivePlayers(state: TableState) {
  return state.players.filter((player) => !player.folded);
}

function clonePlayers(players: TablePlayer[]) {
  return players.map((player) => ({ ...player }));
}

function appendHandEvent(state: TableState, event: HandEvent) {
  return {
    ...state,
    handEvents: [...state.handEvents, event]
  };
}

function getContributionLevels(players: TablePlayer[]) {
  return [...new Set(players.map((player) => player.contributed).filter((value) => value > 0))].sort((left, right) => left - right);
}

function getBestHandForPlayers(board: Card[], players: TablePlayer[]) {
  const eligiblePlayers = players.filter((player) => !player.folded && player.holeCards);

  if (eligiblePlayers.length === 0) {
    return null;
  }

  return eligiblePlayers.reduce<{ player: TablePlayer; evaluation: HandEvaluation } | null>((best, player) => {
    const evaluation = evaluateHand([...board, ...(player.holeCards ?? [])]);

    if (!best) {
      return { player, evaluation };
    }

    return compareScores(evaluation.score, best.evaluation.score) > 0 ? { player, evaluation } : best;
  }, null);
}

function drawCards(state: TableState, count: number) {
  const drawnCards = state.deck.slice(0, count);
  return {
    board: [...state.board, ...drawnCards],
    deck: state.deck.slice(count)
  };
}

function isBettingRoundComplete(state: TableState) {
  const activePlayers = getActivePlayers(state);

  if (activePlayers.length <= 1) {
    return true;
  }

  return activePlayers.every(
    (player) => player.allIn || player.bet === state.currentBet
  ) && activePlayers.every((player) => player.allIn || state.actedPlayerIds.includes(player.userId));
}

function getStraightHigh(values: number[]) {
  const uniqueValues = [...new Set(values)].sort((left, right) => right - left);
  const uniqueSet = new Set(uniqueValues);

  if (uniqueSet.has(14)) {
    uniqueSet.add(1);
  }

  for (let high = 14; high >= 5; high -= 1) {
    const isStraight = [high, high - 1, high - 2, high - 3, high - 4].every((value) => uniqueSet.has(value));
    if (isStraight) {
      return high;
    }
  }

  return null;
}

function getFiveCardCombinations(cards: Card[]) {
  const combinations: Card[][] = [];

  function choose(startIndex: number, chosenCards: Card[]) {
    if (chosenCards.length === 5) {
      combinations.push([...chosenCards]);
      return;
    }

    for (let index = startIndex; index < cards.length; index += 1) {
      chosenCards.push(cards[index]);
      choose(index + 1, chosenCards);
      chosenCards.pop();
    }
  }

  choose(0, []);
  return combinations;
}

function scoreFiveCards(cards: Card[]): HandScore {
  const values = cards.map((card) => rankValue(card.rank)).sort((left, right) => right - left);
  const suits = new Map<string, number[]>();
  const ranks = new Map<number, number[]>();

  for (const card of cards) {
    const value = rankValue(card.rank);
    const suitValues = suits.get(card.suit) ?? [];
    suitValues.push(value);
    suits.set(card.suit, suitValues);

    const rankValues = ranks.get(value) ?? [];
    rankValues.push(value);
    ranks.set(value, rankValues);
  }

  const flushSuitEntry = [...suits.entries()].find(([, suitValues]) => suitValues.length === 5);
  const flushValues = flushSuitEntry ? [...flushSuitEntry[1]].sort((left, right) => right - left) : null;
  const straightHigh = getStraightHigh(values);
  const flushStraightHigh = flushValues ? getStraightHigh(flushValues) : null;

  if (flushStraightHigh) {
    return {
      category: 8,
      kickers: [flushStraightHigh],
      name: flushStraightHigh === 14 ? 'Royal flush' : 'Straight flush'
    };
  }

  const groups = [...ranks.entries()]
    .map(([value, countValues]) => ({ value, count: countValues.length }))
    .sort((left, right) => right.count - left.count || right.value - left.value);

  const fourKind = groups.find((group) => group.count === 4);
  if (fourKind) {
    const kicker = values.find((value) => value !== fourKind.value) ?? 0;
    return {
      category: 7,
      kickers: [fourKind.value, kicker],
      name: 'Four of a kind'
    };
  }

  const triples = groups.filter((group) => group.count === 3).sort((left, right) => right.value - left.value);
  const pairs = groups.filter((group) => group.count === 2).sort((left, right) => right.value - left.value);
  if (triples.length > 0 && (pairs.length > 0 || triples.length > 1)) {
    const topTriple = triples[0];
    const topPair = pairs[0] ?? triples[1];
    return {
      category: 6,
      kickers: [topTriple.value, topPair.value],
      name: 'Full house'
    };
  }

  if (flushValues) {
    return {
      category: 5,
      kickers: flushValues,
      name: 'Flush'
    };
  }

  if (straightHigh) {
    return {
      category: 4,
      kickers: [straightHigh],
      name: 'Straight'
    };
  }

  if (triples.length > 0) {
    const triple = triples[0];
    const kickers = values.filter((value) => value !== triple.value).slice(0, 2);
    return {
      category: 3,
      kickers: [triple.value, ...kickers],
      name: 'Three of a kind'
    };
  }

  if (pairs.length >= 2) {
    const [topPair, secondPair] = pairs;
    const kicker = values.find((value) => value !== topPair.value && value !== secondPair.value) ?? 0;
    return {
      category: 2,
      kickers: [topPair.value, secondPair.value, kicker],
      name: 'Two pair'
    };
  }

  if (pairs.length === 1) {
    const pair = pairs[0];
    const kickers = values.filter((value) => value !== pair.value).slice(0, 3);
    return {
      category: 1,
      kickers: [pair.value, ...kickers],
      name: 'One pair'
    };
  }

  return {
    category: 0,
    kickers: values.slice(0, 5),
    name: 'High card'
  };
}

function evaluateHand(cards: Card[]): HandEvaluation {
  const combinations = getFiveCardCombinations(cards);
  let bestEvaluation: HandEvaluation | null = null;

  for (const combo of combinations) {
    const score = scoreFiveCards(combo);
    const nextEvaluation = { score, cards: combo };

    if (!bestEvaluation || compareScores(nextEvaluation.score, bestEvaluation.score) > 0) {
      bestEvaluation = nextEvaluation;
    }
  }

  if (!bestEvaluation) {
    throw new Error('Unable to evaluate hand');
  }

  return bestEvaluation;
}

function resetBets(players: TablePlayer[]) {
  return players.map((player) => ({
    ...player,
    bet: 0
  }));
}

function advanceStreet(state: TableState): TableState {
  const resetState = {
    ...state,
    players: resetBets(clonePlayers(state.players)),
    currentBet: 0,
    actedPlayerIds: []
  };

  if (state.stage === 'preflop') {
    const { board, deck } = drawCards(resetState, 3);
    return {
      ...resetState,
      stage: 'flop',
      board,
      deck,
      currentTurnIndex: getNextActiveIndex(resetState, resetState.dealerIndex),
      auditTrail: [...state.auditTrail, 'street:flop'],
      handEvents: [...state.handEvents, { type: 'street-advanced', street: 'flop' }]
    };
  }

  if (state.stage === 'flop') {
    const { board, deck } = drawCards(resetState, 1);
    return {
      ...resetState,
      stage: 'turn',
      board,
      deck,
      currentTurnIndex: getNextActiveIndex(resetState, resetState.dealerIndex),
      auditTrail: [...state.auditTrail, 'street:turn'],
      handEvents: [...state.handEvents, { type: 'street-advanced', street: 'turn' }]
    };
  }

  if (state.stage === 'turn') {
    const { board, deck } = drawCards(resetState, 1);
    return {
      ...resetState,
      stage: 'river',
      board,
      deck,
      currentTurnIndex: getNextActiveIndex(resetState, resetState.dealerIndex),
      auditTrail: [...state.auditTrail, 'street:river'],
      handEvents: [...state.handEvents, { type: 'street-advanced', street: 'river' }]
    };
  }

  return resolveShowdown(resetState);
}

function resolveShowdown(state: TableState): TableState {
  const showdownState = {
    ...state,
    stage: 'showdown' as const,
    currentBet: 0,
    currentTurnIndex: getNextActiveIndex(state, state.dealerIndex)
  };

  const board = showdownState.board.length >= 5 ? showdownState.board.slice(0, 5) : [...showdownState.board];
  const deck = [...showdownState.deck];

  while (board.length < 5 && deck.length > 0) {
    const nextCard = deck.shift();
    if (nextCard) {
      board.push(nextCard);
    }
  }

  const activePlayers = showdownState.players.filter((player) => !player.folded && player.holeCards);

  if (activePlayers.length === 0) {
    const winnerName = 'No winner';
    return {
      ...showdownState,
      board,
      deck,
      lastWinnerId: null,
      lastWinnerName: winnerName,
      pot: 0,
      auditTrail: [...showdownState.auditTrail, 'showdown:no-active-players'],
      handEvents: [...showdownState.handEvents, { type: 'showdown', winners: [], handName: winnerName, sidePots: [] }, { type: 'hand-complete', handId: showdownState.handId, winnerName }]
    };
  }

  if (activePlayers.length === 1) {
    const winner = activePlayers[0];
    const winningPot = showdownState.pot;
    const winnerName = `${winner.username} wins the pot by default`;

    return {
      ...showdownState,
      board,
      deck,
      players: showdownState.players.map((player) =>
        player.userId === winner.userId ? { ...player, stack: player.stack + winningPot } : player
      ),
      lastWinnerId: winner.userId,
      lastWinnerName: winnerName,
      pot: 0,
      auditTrail: [...showdownState.auditTrail, `showdown:${winner.userId}:fold-win`],
      handEvents: [...showdownState.handEvents, { type: 'showdown', winners: [winner.userId], handName: 'Fold win', sidePots: [] }, { type: 'hand-complete', handId: showdownState.handId, winnerName }]
    };
  }

  const contributionLevels = getContributionLevels(showdownState.players);
  const awards = new Map<string, number>();
  const potSummaries: string[] = [];

  let previousLevel = 0;
  for (const level of contributionLevels) {
    const contributors = showdownState.players.filter((player) => player.contributed >= level);
    const eligibleWinners = contributors.filter((player) => !player.folded && player.holeCards);
    const sidePot = (level - previousLevel) * contributors.length;
    previousLevel = level;

    if (sidePot <= 0 || eligibleWinners.length === 0) {
      continue;
    }

    const best = getBestHandForPlayers(board, eligibleWinners);
    if (!best) {
      continue;
    }

    const tiedWinners = eligibleWinners.filter((player) => {
      const evaluation = evaluateHand([...board, ...(player.holeCards ?? [])]);
      return compareScores(evaluation.score, best.evaluation.score) === 0;
    });

    const splitPot = Math.floor(sidePot / tiedWinners.length);
    const remainder = sidePot % tiedWinners.length;

    tiedWinners.forEach((winner, index) => {
      awards.set(winner.userId, (awards.get(winner.userId) ?? 0) + splitPot + (index === 0 ? remainder : 0));
    });

    potSummaries.push(`${sidePot}:${tiedWinners.map((winner) => winner.username).join('/')}:${best.evaluation.score.name}`);
  }

  const bestOverall = getBestHandForPlayers(board, activePlayers);
  const awardedPlayers = showdownState.players.map((player) => {
    const award = awards.get(player.userId) ?? 0;
    return award > 0 ? { ...player, stack: player.stack + award } : player;
  });
  const winnerName = bestOverall ? `${bestOverall.player.username} wins with ${bestOverall.evaluation.score.name}` : null;

  return {
    ...showdownState,
    board,
    deck,
    players: awardedPlayers,
    lastWinnerId: bestOverall?.player.userId ?? null,
    lastWinnerName:
      potSummaries.length > 0
        ? `${bestOverall?.player.username ?? 'Hand'} wins with ${bestOverall?.evaluation.score.name ?? 'showdown'}; side pots: ${potSummaries.join(' | ')}`
        : `${bestOverall?.player.username ?? 'Hand'} wins with ${bestOverall?.evaluation.score.name ?? 'showdown'}`,
    pot: 0,
    auditTrail: [...showdownState.auditTrail, `showdown:${bestOverall?.player.userId ?? 'none'}:${potSummaries.join('|') || 'no-side-pots'}`],
    handEvents: [...showdownState.handEvents, { type: 'showdown', winners: bestOverall ? [bestOverall.player.userId] : [], handName: bestOverall?.evaluation.score.name ?? 'showdown', sidePots: potSummaries }, { type: 'hand-complete', handId: showdownState.handId, winnerName }]
  };
}

export function startHand(state: TableState): TableState {
  if (state.players.length < 2) {
    return state;
  }

  const handId = crypto.randomUUID();
  const entropy = new Uint32Array(16);
  globalThis.crypto.getRandomValues(entropy);
  const shuffledDeck = shuffleDeckWithEntropy(createDeck(), entropy);
  const players: TablePlayer[] = state.players.map((player) => ({
    ...player,
    folded: false,
    allIn: false,
    bet: 0,
    contributed: 0,
    holeCards: null
  }));
  const nextDeck = [...shuffledDeck];

  for (const player of players) {
    const firstCard = nextDeck.shift();
    const secondCard = nextDeck.shift();
    if (!firstCard || !secondCard) {
      throw new Error('Unable to deal hand');
    }
    player.holeCards = [firstCard, secondCard];
  }

  const handStartedEvent: HandEvent = { type: 'hand-started', handId, dealerIndex: (state.dealerIndex + 1) % players.length };

  const nextState: TableState = {
    ...state,
    handId,
    dealerIndex: (state.dealerIndex + 1) % players.length,
    pot: 0,
    currentBet: 0,
    currentTurnIndex: 0,
    stage: 'preflop' as const,
    board: [],
    players,
    deck: nextDeck,
    actedPlayerIds: [],
    lastWinnerId: null,
    lastWinnerName: null,
    auditTrail: [...state.auditTrail, `hand:${handId}`, 'shuffle:server-authoritative'],
    handEvents: [...state.handEvents, handStartedEvent]
  };

  return {
    ...nextState,
    currentTurnIndex: getNextActiveIndex(nextState, nextState.dealerIndex)
  };
}

export function dealNextHand(state: TableState): TableState {
  return startHand(state);
}

export function getDeckPreview(): Card[] {
  return shuffleDeck(createDeck(), () => 0.3141592653589793);
}

function cloneStateWithUpdatedPlayers(state: TableState, players: TablePlayer[]) {
  return {
    ...state,
    players
  };
}

export function getActivePlayerId(state: TableState) {
  const activePlayer = state.players[state.currentTurnIndex] ?? null;
  return activePlayer ? activePlayer.userId : null;
}

export function toTableViewState(state: TableState, selfUserId: string) {
  return {
    ...state,
    players: state.players.map((player) => ({
      ...player,
      holeCards: player.userId === selfUserId || state.stage === 'showdown' ? player.holeCards : null,
      isSelf: player.userId === selfUserId,
      cardsVisible: player.userId === selfUserId || state.stage === 'showdown'
    })),
    activePlayerId: getActivePlayerId(state),
    winningHandDescription: state.lastWinnerName
  };
}

export function applyAction(
  state: TableState,
  userId: string,
  action: PokerAction,
  amount = 0
): TableState {
  if (state.stage === 'showdown' || state.stage === 'waiting') {
    return state;
  }

  const actingPlayerIndex = state.players.findIndex((player) => player.userId === userId);
  if (actingPlayerIndex === -1 || state.players[state.currentTurnIndex]?.userId !== userId) {
    return state;
  }

  const nextPlayers = clonePlayers(state.players);
  const actor = nextPlayers[actingPlayerIndex];
  let nextCurrentBet = state.currentBet;
  let nextPot = state.pot;
  const normalizedAmount = Math.max(0, amount);
  let contributedAmount = 0;

  switch (action.type) {
    case 'fold':
      actor.folded = true;
      break;
    case 'check':
      break;
    case 'call': {
      const callAmount = Math.min(actor.stack, Math.max(state.currentBet - actor.bet, 0));
      actor.stack -= callAmount;
      actor.bet += callAmount;
      actor.contributed += callAmount;
      nextPot += callAmount;
      contributedAmount = callAmount;
      break;
    }
    case 'bet':
    case 'raise': {
      const wager = Math.min(actor.stack, normalizedAmount);
      if (wager <= 0) {
        return state;
      }

      actor.stack -= wager;
      actor.bet += wager;
      actor.contributed += wager;
      actor.allIn = actor.stack === 0;
      nextPot += wager;
      nextCurrentBet = Math.max(nextCurrentBet, actor.bet);
      contributedAmount = wager;
      break;
    }
  }

  const nextState = cloneStateWithUpdatedPlayers(state, nextPlayers);
  nextState.pot = nextPot;
  nextState.currentBet = nextCurrentBet;
  nextState.currentTurnIndex = getNextActiveIndex(nextState, actingPlayerIndex);
  nextState.actedPlayerIds =
    action.type === 'bet' || action.type === 'raise'
      ? [userId]
      : [...new Set([...state.actedPlayerIds, userId])];
  nextState.auditTrail = [...state.auditTrail, `action:${userId}:${action.type}:${normalizedAmount}:${contributedAmount}`];
  nextState.handEvents = [...state.handEvents, { type: 'player-action', userId, action: action.type, amount: normalizedAmount, contributed: contributedAmount, pot: nextPot }];

  const remainingPlayers = getActivePlayers(nextState);
  if (remainingPlayers.length <= 1) {
    return resolveShowdown(nextState);
  }

  if (isBettingRoundComplete(nextState)) {
    return advanceStreet(nextState);
  }

  return nextState;
}

function shuffleDeckWithEntropy(deck: Card[], entropy: Uint32Array) {
  const result = [...deck];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const entropyIndex = result.length - 1 - index;
    const randomValue = entropy[entropyIndex % entropy.length] / 0xffffffff;
    const swapIndex = Math.floor(randomValue * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }

  return result;
}

function createDeck() {
  const suits: Card['suit'][] = ['clubs', 'diamonds', 'hearts', 'spades'];
  const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];

  return suits.flatMap((suit) =>
    ranks.map((rank) => ({
      rank,
      suit,
      code: `${rank}-${suit}`
    }))
  );
}