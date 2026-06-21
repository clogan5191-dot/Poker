export type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades';

export type Card = {
  rank: string;
  suit: Suit;
  code: string;
};

export type TableState = {
  tableId: string;
  handId: string | null;
  dealerIndex: number;
  pot: number;
  currentBet: number;
  currentTurnIndex: number;
  stage: 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
  board: Card[];
  players: TablePlayer[];
  deck: Card[];
  actedPlayerIds: string[];
  auditTrail: string[];
  handEvents: HandEvent[];
  lastWinnerId: string | null;
  lastWinnerName: string | null;
};

export type HandEvent =
  | { type: 'table-created'; tableId: string }
  | { type: 'player-joined'; userId: string; username: string }
  | { type: 'hand-started'; handId: string; dealerIndex: number }
  | { type: 'street-advanced'; street: 'flop' | 'turn' | 'river' }
  | { type: 'player-action'; userId: string; action: 'fold' | 'check' | 'call' | 'bet' | 'raise'; amount: number; contributed: number; pot: number }
  | { type: 'showdown'; winners: string[]; handName: string; sidePots: string[] }
  | { type: 'hand-complete'; handId: string | null; winnerName: string | null };

export type TablePlayer = {
  userId: string;
  username: string;
  stack: number;
  folded: boolean;
  allIn: boolean;
  bet: number;
  contributed: number;
  holeCards: [Card, Card] | null;
};

export type PokerAction =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'bet'; amount: number }
  | { type: 'raise'; amount: number };

export type TableStage = TableState['stage'];

export type TableViewPlayer = Omit<TablePlayer, 'holeCards'> & {
  holeCards: [Card, Card] | null;
  isSelf: boolean;
  cardsVisible: boolean;
};

export type TableViewState = Omit<TableState, 'players'> & {
  players: TableViewPlayer[];
  activePlayerId: string | null;
  winningHandDescription: string | null;
};

const suits: Suit[] = ['clubs', 'diamonds', 'hearts', 'spades'];
const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];

export function createDeck(): Card[] {
  return suits.flatMap((suit) =>
    ranks.map((rank) => ({
      rank,
      suit,
      code: `${rank}-${suit}`
    }))
  );
}

export function shuffleDeck(deck: Card[], random: () => number = Math.random): Card[] {
  const result = [...deck];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }

  return result;
}

export function shuffleDeckWithEntropy(deck: Card[], entropy: Uint32Array): Card[] {
  const result = [...deck];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const entropyIndex = result.length - 1 - index;
    const randomValue = entropy[entropyIndex % entropy.length] / 0xffffffff;
    const swapIndex = Math.floor(randomValue * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }

  return result;
}

export function createCryptographicEntropy(wordCount = 16) {
  const entropy = new Uint32Array(wordCount);
  globalThis.crypto.getRandomValues(entropy);
  return entropy;
}

export function createWaitingTableState(tableId: string, participants: Array<{ userId: string; username: string }>): TableState {
  return {
    tableId,
    handId: null,
    dealerIndex: 0,
    pot: 0,
    currentBet: 0,
    currentTurnIndex: 0,
    stage: 'waiting',
    board: [],
    players: participants.map((participant): TablePlayer => ({
      userId: participant.userId,
      username: participant.username,
      stack: 2000,
      folded: false,
      allIn: false,
      bet: 0,
      contributed: 0,
      holeCards: null
    })),
    deck: [],
    actedPlayerIds: [],
    auditTrail: [`table:${tableId}`],
    handEvents: [{ type: 'table-created', tableId }],
    lastWinnerId: null,
    lastWinnerName: null
  };
}

export function startHand(state: TableState): TableState {
  if (state.players.length < 2) {
    return state;
  }

  const handId = crypto.randomUUID();
  const entropy = createCryptographicEntropy();
  const shuffledDeck = shuffleDeckWithEntropy(createDeck(), entropy);
  const players: TablePlayer[] = state.players.map((player) => ({
    ...player,
    folded: false,
    allIn: false,
    bet: 0,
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

  return {
    ...state,
    handId,
    dealerIndex: (state.dealerIndex + 1) % players.length,
    pot: 0,
    currentBet: 0,
    currentTurnIndex: 0,
    stage: 'preflop',
    board: [],
    players,
    deck: nextDeck,
    actedPlayerIds: [],
    auditTrail: [...state.auditTrail, `hand:${handId}`, 'shuffle:server-authoritative'],
    handEvents: [...state.handEvents, { type: 'hand-started', handId, dealerIndex: (state.dealerIndex + 1) % players.length }],
    lastWinnerId: null,
    lastWinnerName: null
  };
}

export function getDeckPreview(): Card[] {
  return shuffleDeck(createDeck(), () => 0.3141592653589793);
}

export function getActivePlayerId(state: TableState) {
  const activePlayer = state.players[state.currentTurnIndex] ?? null;
  return activePlayer ? activePlayer.userId : null;
}

export function toTableViewState(state: TableState, selfUserId: string): TableViewState {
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