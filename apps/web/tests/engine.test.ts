import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyAction, createRealtimeTable, startHand } from '../../../packages/poker-engine/src/game-play';
import { createWaitingTableState, type Card } from '../../../packages/poker-engine/src/index';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('poker engine history', () => {
  it('records a hand-start event with a generated hand id', () => {
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('hand-123');
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(((array: Uint32Array | null) => {
      if (array) {
        array.fill(0);
      }

      return array as Uint32Array;
    }) as typeof globalThis.crypto.getRandomValues);

    const initial = createRealtimeTable('table-1', [
      { userId: 'u1', username: 'Ada' },
      { userId: 'u2', username: 'Grace' }
    ]);

    const started = startHand(initial);

    expect(started.handId).toBe('hand-123');
    expect(started.stage).toBe('preflop');
    expect(started.handEvents.at(-1)).toEqual({ type: 'hand-started', handId: 'hand-123', dealerIndex: 1 });
    expect(started.players.every((player) => player.holeCards)).toBe(true);
  });

  it('logs a structured action event and advances to the flop after a complete betting round', () => {
    const state = createWaitingTableState('table-2', [
      { userId: 'u1', username: 'Ada' },
      { userId: 'u2', username: 'Grace' }
    ]);

    const preflop = {
      ...state,
      handId: 'hand-1',
      stage: 'preflop' as const,
      deck: [],
      currentTurnIndex: 0,
      currentBet: 0,
      players: [
        {
          ...state.players[0],
          holeCards: [
            { rank: 'A', suit: 'spades', code: 'A-spades' } as Card,
            { rank: 'K', suit: 'spades', code: 'K-spades' } as Card
          ] as [Card, Card]
        },
        {
          ...state.players[1],
          holeCards: [
            { rank: 'Q', suit: 'hearts', code: 'Q-hearts' } as Card,
            { rank: 'J', suit: 'hearts', code: 'J-hearts' } as Card
          ] as [Card, Card]
        }
      ]
    };

    const afterCheck = applyAction(preflop, 'u1', { type: 'check' });
    const afterSecondCheck = applyAction(afterCheck, 'u2', { type: 'check' });

    expect(afterCheck.handEvents.at(-1)).toMatchObject({ type: 'player-action', userId: 'u1', action: 'check', amount: 0 });
    expect(afterSecondCheck.stage).toBe('flop');
    expect(afterSecondCheck.handEvents.at(-1)).toEqual({ type: 'street-advanced', street: 'flop' });
  });

  it('records showdown and hand completion when a player folds', () => {
    const initial = createRealtimeTable('table-3', [
      { userId: 'u1', username: 'Ada' },
      { userId: 'u2', username: 'Grace' }
    ]);

    const ready = {
      ...initial,
      handId: 'hand-9',
      stage: 'preflop' as const,
      currentTurnIndex: 0,
      currentBet: 10,
      pot: 10,
      players: [
        {
          ...initial.players[0],
          stack: 190,
          bet: 10,
          contributed: 10,
          holeCards: [
            { rank: 'A', suit: 'clubs', code: 'A-clubs' } as Card,
            { rank: 'Q', suit: 'clubs', code: 'Q-clubs' } as Card
          ] as [Card, Card]
        },
        {
          ...initial.players[1],
          stack: 200,
          bet: 0,
          contributed: 0,
          holeCards: [
            { rank: '2', suit: 'diamonds', code: '2-diamonds' } as Card,
            { rank: '7', suit: 'diamonds', code: '7-diamonds' } as Card
          ] as [Card, Card]
        }
      ]
    };

    const resolved = applyAction(ready, 'u1', { type: 'fold' });

    expect(resolved.stage).toBe('showdown');
    expect(resolved.lastWinnerName).toContain('Grace');
    expect(resolved.handEvents.at(-2)).toEqual({ type: 'showdown', winners: ['u2'], handName: 'Fold win', sidePots: [] });
    expect(resolved.handEvents.at(-1)).toEqual({ type: 'hand-complete', handId: 'hand-9', winnerName: 'Grace wins the pot by default' });
  });
});