import { describe, expect, it } from 'vitest';
import { getPlayerStats, getRecentHands, getStatsSummary } from '../../../packages/shared/src/player-stats';
import type { PersistedRoomSnapshot } from '../../../packages/shared/src/hand-history';

function createRoomSnapshot(): PersistedRoomSnapshot {
  return {
    tableId: 'friends-night',
    snapshot: {
      tableId: 'friends-night',
      connectedUsers: [],
      state: {
        tableId: 'friends-night',
        handId: 'hand-2',
        dealerIndex: 1,
        pot: 0,
        currentBet: 0,
        currentTurnIndex: 0,
        stage: 'showdown',
        board: [],
        players: [
          {
            userId: 'u1',
            username: 'ada',
            stack: 2100,
            folded: false,
            allIn: false,
            bet: 0,
            contributed: 0,
            holeCards: null
          },
          {
            userId: 'u2',
            username: 'grace',
            stack: 1900,
            folded: false,
            allIn: false,
            bet: 0,
            contributed: 0,
            holeCards: null
          }
        ],
        deck: [],
        actedPlayerIds: ['u1', 'u2'],
        auditTrail: [],
        handEvents: [
          { type: 'table-created', tableId: 'friends-night' },
          { type: 'hand-started', handId: 'hand-1', dealerIndex: 0 },
          { type: 'player-action', userId: 'u1', action: 'call', amount: 40, contributed: 40, pot: 40 },
          { type: 'player-action', userId: 'u2', action: 'call', amount: 40, contributed: 40, pot: 80 },
          { type: 'showdown', winners: ['u1'], handName: 'Pair of aces', sidePots: [] },
          { type: 'hand-complete', handId: 'hand-1', winnerName: 'ada wins with Pair of aces' },
          { type: 'hand-started', handId: 'hand-2', dealerIndex: 1 },
          { type: 'player-action', userId: 'u1', action: 'check', amount: 0, contributed: 0, pot: 0 },
          { type: 'player-action', userId: 'u2', action: 'bet', amount: 100, contributed: 100, pot: 100 },
          { type: 'showdown', winners: ['u2'], handName: 'Two pair', sidePots: [] },
          { type: 'hand-complete', handId: 'hand-2', winnerName: 'grace wins with Two pair' }
        ],
        lastWinnerId: 'u2',
        lastWinnerName: 'grace wins with Two pair'
      }
    }
  };
}

describe('player stats derivation', () => {
  it('builds player stats from completed hands', () => {
    const rooms = [createRoomSnapshot()];
    const context = { userId: 'u1', username: 'ada', rooms };

    expect(getPlayerStats(context)).toEqual([
      { label: 'Hands played', value: '2' },
      { label: 'Win rate', value: '50%' },
      { label: 'Biggest pot', value: '$100' },
      { label: 'Sessions joined', value: '1' }
    ]);

    expect(getStatsSummary(context)).toEqual([
      {
        label: 'Stack trend',
        value: 'Flat',
        description: 'Completed 2 hands with 1 win.'
      },
      {
        label: 'Fold rate',
        value: '0%',
        description: '0 folds across 4 total actions.'
      },
      {
        label: 'Aggression',
        value: 'Balanced',
        description: '1 bet/raise action recorded.'
      },
      {
        label: 'Showdown rate',
        value: '100%',
        description: '2 showdowns from 2 completed hands.'
      }
    ]);

    expect(getRecentHands(context)).toEqual([
      {
        table: 'friends-night',
        result: 'Lost to grace wins with Two pair',
        delta: '-$100 pot'
      },
      {
        table: 'friends-night',
        result: 'Won with Pair of aces',
        delta: '+$80 pot'
      }
    ]);
  });
});
