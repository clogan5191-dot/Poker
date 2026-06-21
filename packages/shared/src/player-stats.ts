import { readPersistedRoomSnapshots } from './persistence';
import type { PersistedRoomSnapshot } from './hand-history';

export type PlayerStat = {
  label: string;
  value: string;
};

export type RecentHand = {
  table: string;
  result: string;
  delta: string;
};

export type StatsSummary = {
  label: string;
  value: string;
  description: string;
};

export type PlayerStatsContext = {
  userId?: string;
  username?: string;
  tableIds?: string[];
  rooms?: PersistedRoomSnapshot[];
};

type CompletedHandRecord = {
  tableId: string;
  handId: string | null;
  handName: string;
  winnerUserIds: string[];
  winnerName: string | null;
  pot: number;
  actionCount: number;
  showdownCount: number;
  foldCount: number;
  betRaiseCount: number;
  participants: Array<{ userId: string; username: string }>;
};

function getRooms(context: PlayerStatsContext = {}) {
  const rooms = context.rooms ?? readPersistedRoomSnapshots();

  if (!context.tableIds || context.tableIds.length === 0) {
    return rooms;
  }

  const allowedTableIds = new Set(context.tableIds);
  return rooms.filter((room) => allowedTableIds.has(room.tableId));
}

function collectCompletedHands(rooms: PersistedRoomSnapshot[]): CompletedHandRecord[] {
  const completedHands: CompletedHandRecord[] = [];

  for (const room of rooms) {
    let currentHand: CompletedHandRecord | null = null;

    for (const event of room.snapshot.state.handEvents) {
      if (event.type === 'hand-started') {
        currentHand = {
          tableId: room.tableId,
          handId: event.handId,
          handName: 'showdown',
          winnerUserIds: [],
          winnerName: null,
          pot: 0,
          actionCount: 0,
          showdownCount: 0,
          foldCount: 0,
          betRaiseCount: 0,
          participants: room.snapshot.state.players.map((player) => ({
            userId: player.userId,
            username: player.username
          }))
        };
        continue;
      }

      if (!currentHand) {
        continue;
      }

      if (event.type === 'player-action') {
        currentHand.actionCount += 1;
        currentHand.pot = Math.max(currentHand.pot, event.pot);

        if (event.action === 'fold') {
          currentHand.foldCount += 1;
        }

        if (event.action === 'bet' || event.action === 'raise') {
          currentHand.betRaiseCount += 1;
        }

        continue;
      }

      if (event.type === 'showdown') {
        currentHand.showdownCount = 1;
        currentHand.handName = event.handName;
        currentHand.winnerUserIds = event.winners;
        continue;
      }

      if (event.type === 'hand-complete') {
        currentHand.winnerName = event.winnerName;
        completedHands.push(currentHand);
        currentHand = null;
      }
    }
  }

  return completedHands;
}

function matchesContext(record: CompletedHandRecord, context: PlayerStatsContext) {
  if (!context.userId && !context.username) {
    return true;
  }

  const normalizedUsername = context.username?.trim().toLowerCase();

  return record.participants.some((participant) => {
    if (context.userId && participant.userId === context.userId) {
      return true;
    }

    if (normalizedUsername && participant.username.toLowerCase() === normalizedUsername) {
      return true;
    }

    return false;
  });
}

function getRelevantHands(context: PlayerStatsContext = {}) {
  const rooms = getRooms(context);
  const hands = collectCompletedHands(rooms);
  return hands.filter((record) => matchesContext(record, context));
}

function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

function formatMoney(value: number) {
  return `$${value.toLocaleString()}`;
}

export function getPlayerStats(context: PlayerStatsContext = {}): PlayerStat[] {
  const hands = getRelevantHands(context);

  if (hands.length === 0) {
    return [
      { label: 'Hands played', value: '0' },
      { label: 'Win rate', value: '0%' },
      { label: 'Biggest pot', value: '$0' },
      { label: 'Sessions joined', value: '0' }
    ];
  }

  const wins = hands.filter((hand) => {
    if (context.userId) {
      return hand.winnerUserIds.includes(context.userId);
    }

    return hand.winnerUserIds.length > 0;
  }).length;

  const biggestPot = Math.max(...hands.map((hand) => hand.pot), 0);
  const sessionsJoined = new Set(hands.map((hand) => hand.tableId)).size;

  return [
    { label: 'Hands played', value: `${hands.length}` },
    { label: 'Win rate', value: formatPercent((wins / hands.length) * 100) },
    { label: 'Biggest pot', value: formatMoney(biggestPot) },
    { label: 'Sessions joined', value: `${sessionsJoined}` }
  ];
}

export function getStatsSummary(context: PlayerStatsContext = {}): StatsSummary[] {
  const hands = getRelevantHands(context);

  if (hands.length === 0) {
    return [
      { label: 'Stack trend', value: 'Flat', description: 'No completed hands have been recorded yet.' },
      { label: 'Fold rate', value: '0%', description: 'Disciplined play will be calculated once hands complete.' },
      { label: 'Aggression', value: 'N/A', description: 'Bet and raise frequency needs completed hands.' },
      { label: 'Showdown rate', value: '0%', description: 'Showdown frequency appears after the first finished hand.' }
    ];
  }

  const totalActions = hands.reduce((total, hand) => total + hand.actionCount, 0);
  const totalFolds = hands.reduce((total, hand) => total + hand.foldCount, 0);
  const totalAggressiveActions = hands.reduce((total, hand) => total + hand.betRaiseCount, 0);
  const showdowns = hands.reduce((total, hand) => total + hand.showdownCount, 0);
  const wins = hands.filter((hand) => {
    if (context.userId) {
      return hand.winnerUserIds.includes(context.userId);
    }

    return hand.winnerUserIds.length > 0;
  }).length;
  const losses = Math.max(hands.length - wins, 0);
  const netHands = wins - losses;
  const stackTrend = netHands > 0 ? 'Up' : netHands < 0 ? 'Down' : 'Flat';
  const foldRate = totalActions > 0 ? formatPercent((totalFolds / totalActions) * 100) : '0%';
  const aggressionRatio = totalActions > 0 ? totalAggressiveActions / totalActions : 0;
  const aggression = aggressionRatio > 0.45 ? 'Aggressive' : aggressionRatio > 0.2 ? 'Balanced' : 'Passive';
  const showdownRate = formatPercent((showdowns / hands.length) * 100);

  return [
    {
      label: 'Stack trend',
      value: stackTrend,
      description: `Completed ${hands.length} hand${hands.length === 1 ? '' : 's'} with ${wins} win${wins === 1 ? '' : 's'}.`
    },
    {
      label: 'Fold rate',
      value: foldRate,
      description: totalActions > 0 ? `${totalFolds} folds across ${totalActions} total actions.` : 'No betting decisions to measure yet.'
    },
    {
      label: 'Aggression',
      value: aggression,
      description:
        totalActions > 0
          ? `${totalAggressiveActions} bet/raise action${totalAggressiveActions === 1 ? '' : 's'} recorded.`
          : 'No aggression profile until more hands complete.'
    },
    {
      label: 'Showdown rate',
      value: showdownRate,
      description: `${showdowns} showdown${showdowns === 1 ? '' : 's'} from ${hands.length} completed hand${hands.length === 1 ? '' : 's'}.`
    }
  ];
}

export function getRecentHands(context: PlayerStatsContext = {}): RecentHand[] {
  const hands = getRelevantHands(context).slice().reverse().slice(0, 3);

  if (hands.length === 0) {
    return [
      { table: 'No tables yet', result: 'Waiting for a completed hand', delta: '$0' },
      { table: 'Invite a friend', result: 'Play a hand to populate history', delta: '$0' },
      { table: 'Live table', result: 'Replay will appear here after play', delta: '$0' }
    ];
  }

  return hands.map((hand) => {
    const won = context.userId ? hand.winnerUserIds.includes(context.userId) : hand.winnerUserIds.length > 0;
    const winnerLabel = hand.winnerName ?? (hand.winnerUserIds.length > 0 ? 'A player' : 'No winner');

    return {
      table: hand.tableId,
      result: context.userId
        ? won
          ? `Won with ${hand.handName}`
          : `Lost to ${winnerLabel}`
        : `${winnerLabel} won with ${hand.handName}`,
      delta: `${won ? '+' : '-'}${formatMoney(hand.pot)} pot`
    };
  });
}