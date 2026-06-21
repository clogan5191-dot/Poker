'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClientToServerEvent, ServerToClientEvent, TableSnapshot } from '@poker/shared/realtime';
import { describeHandEvent } from '@poker/shared/hand-history';

type TableRoomProps = {
  tableId: string;
  userId: string;
  username: string;
};

type ConnectionStatus = 'connecting' | 'connected' | 'offline';

function getSocketUrl() {
  return process.env.NEXT_PUBLIC_POKER_SOCKET_URL ?? 'ws://localhost:4010';
}

export function TableRoom({ tableId, userId, username }: TableRoomProps) {
  const [snapshot, setSnapshot] = useState<TableSnapshot | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [raiseAmount, setRaiseAmount] = useState('20');
  const [replayIndex, setReplayIndex] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const socketUrl = useMemo(() => getSocketUrl(), []);

  useEffect(() => {
    const socket = new WebSocket(socketUrl);
    socketRef.current = socket;

    socket.addEventListener('open', () => {
      setStatus('connected');
      const joinEvent: ClientToServerEvent = {
        type: 'join-table',
        tableId,
        userId,
        username
      };

      socket.send(JSON.stringify(joinEvent));
    });

    socket.addEventListener('message', (event) => {
      const payload = JSON.parse(String(event.data)) as ServerToClientEvent;

      if (payload.type === 'snapshot') {
        setSnapshot(payload.snapshot);
        setError(null);
      }

      if (payload.type === 'error') {
        setError(payload.message);
      }
    });

    socket.addEventListener('close', () => {
      setStatus('offline');
      socketRef.current = null;
    });

    socket.addEventListener('error', () => {
      setStatus('offline');
      setError('Unable to connect to the realtime server.');
    });

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [socketUrl, tableId, userId, username]);

  const me = useMemo(() => snapshot?.state.players.find((player) => player.userId === userId) ?? null, [snapshot, userId]);
  const activePlayer = snapshot?.state.players[snapshot?.state.currentTurnIndex ?? 0] ?? null;
  const communityCards = snapshot?.state.board ?? [];
  const isMyTurn = activePlayer?.userId === userId;
  const callAmount = me && snapshot ? Math.max(snapshot.state.currentBet - me.bet, 0) : 0;
  const shouldCall = callAmount > 0;
  const primaryActionLabel = shouldCall ? `Call $${callAmount}` : 'Check';
  const replayTrail = snapshot?.state.handEvents.slice(-12) ?? [];
  const replayEntry = replayTrail[replayIndex] ?? 'Waiting for the first hand.';
  const canAct = snapshot?.state.stage !== 'showdown' && snapshot?.state.stage !== 'waiting' && isMyTurn;
  const replayPosition = replayTrail.length > 0 ? replayIndex + 1 : 0;

  useEffect(() => {
    setReplayIndex(replayTrail.length > 0 ? replayTrail.length - 1 : 0);
  }, [replayTrail.length, snapshot?.state.handId]);

  function sendEvent(event: ClientToServerEvent) {
    const socket = socketRef.current;

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError('The table is not connected yet.');
      return;
    }

    socket.send(JSON.stringify(event));
  }

  function sendAction(action: { type: 'fold' | 'check' | 'call' | 'raise'; amount?: number }) {
    sendEvent({
      type: 'action',
      tableId,
      userId,
      action: action.type,
      amount: 'amount' in action ? action.amount : undefined
    });
  }

  function dealNextHand() {
    sendEvent({
      type: 'deal-next-hand',
      tableId,
      userId
    });
  }

  function stepReplay(direction: -1 | 1) {
    setReplayIndex((currentIndex) => {
      if (replayTrail.length === 0) {
        return 0;
      }

      const nextIndex = currentIndex + direction;
      if (nextIndex < 0) {
        return 0;
      }

      if (nextIndex >= replayTrail.length) {
        return replayTrail.length - 1;
      }

      return nextIndex;
    });
  }

  return (
    <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Table status</h2>
            <p className="text-sm text-slate-400">{username}</p>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
            {status}
          </span>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">
            {error}
          </div>
        ) : null}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Stage</p>
            <p className="mt-2 text-lg font-semibold text-white">{snapshot?.state.stage ?? 'waiting'}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Pot</p>
            <p className="mt-2 text-lg font-semibold text-white">${snapshot?.state.pot ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Turn</p>
            <p className="mt-2 text-lg font-semibold text-white">{activePlayer?.username ?? 'waiting'}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">To call</p>
            <p className="mt-2 text-lg font-semibold text-white">${callAmount}</p>
          </div>
        </div>

        {snapshot?.state.lastWinnerName ? (
          <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
            {snapshot.state.lastWinnerName}
          </div>
        ) : null}

        {snapshot?.state.stage === 'showdown' ? (
          <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            Showdown complete. Deal the next hand when everyone is ready.
          </div>
        ) : null}

        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-400">Board</h3>
            <span className="text-xs text-slate-500">Server-authored state</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            {communityCards.length > 0 ? (
              communityCards.map((card) => (
                <div
                  key={card.code}
                  className="flex h-24 w-16 flex-col justify-between rounded-xl border border-white/10 bg-gradient-to-br from-white/95 to-slate-200 p-2 text-slate-950"
                >
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{card.rank}</span>
                  <span className="text-2xl">{card.suit[0].toUpperCase()}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-400">No community cards yet.</p>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-400">Hand log</h3>
            <span className="text-xs text-slate-500">Latest structured hand events</span>
          </div>
          <div className="mt-4 space-y-2">
            {(snapshot?.state.handEvents.slice(-8) ?? []).length > 0 ? (
              snapshot!.state.handEvents.slice(-8).map((entry, index) => (
                <div key={`${entry.type}-${index}`} className="rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-300">
                  {describeHandEvent(entry)}
                </div>
              ))
            ) : (
              <div className="rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-300">Waiting for the first hand.</div>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-400">Replay</h3>
            <span className="text-xs text-slate-500">Step through the last {replayTrail.length} events</span>
          </div>

          <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.22em] text-slate-500">Current step</p>
            <p className="mt-2 text-sm leading-6 text-slate-200">
              {replayTrail[replayIndex] ? describeHandEvent(replayTrail[replayIndex]) : 'Waiting for the first hand.'}
            </p>
          </div>

          <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs uppercase tracking-[0.22em] text-slate-500">Scrubber</p>
              <p className="text-xs text-slate-500">
                {replayPosition}/{replayTrail.length || 0}
              </p>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(replayTrail.length - 1, 0)}
              value={replayIndex}
              onChange={(event) => setReplayIndex(Number(event.target.value))}
              disabled={replayTrail.length === 0}
              className="mt-3 w-full accent-amber-400 disabled:opacity-50"
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              onClick={() => stepReplay(-1)}
              disabled={replayTrail.length === 0}
              className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              onClick={() => setReplayIndex(0)}
              disabled={replayTrail.length === 0}
              className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Start
            </button>
            <button
              onClick={() => setReplayIndex(replayTrail.length > 0 ? replayTrail.length - 1 : 0)}
              disabled={replayTrail.length === 0}
              className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Latest
            </button>
            <button
              onClick={() => stepReplay(1)}
              disabled={replayTrail.length === 0}
              className="rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => sendAction({ type: 'fold' })}
            disabled={!canAct}
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Fold
          </button>
          <button
            onClick={() => sendAction(shouldCall ? { type: 'call' } : { type: 'check' })}
            disabled={!canAct}
            className="rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {primaryActionLabel}
          </button>
          <div className="flex gap-3 sm:col-span-2">
            <input
              value={raiseAmount}
              onChange={(event) => setRaiseAmount(event.target.value)}
              inputMode="numeric"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white outline-none placeholder:text-slate-500 disabled:opacity-50"
              placeholder="Raise amount"
              disabled={!canAct}
            />
            <button
              onClick={() => sendAction({ type: 'raise', amount: Number(raiseAmount) })}
              disabled={!canAct}
              className="rounded-xl bg-amber-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Raise
            </button>
          </div>
          {snapshot?.state.stage === 'showdown' || snapshot?.state.stage === 'waiting' ? (
            <button
              onClick={dealNextHand}
              className="sm:col-span-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-semibold text-white transition hover:bg-white/10"
            >
              Deal next hand
            </button>
          ) : null}
        </div>
      </article>

      <aside className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="text-xl font-semibold text-white">Players</h2>
        <div className="mt-4 space-y-3">
          {snapshot?.state.players.map((player) => (
            <div
              key={player.userId}
              className={`rounded-xl border p-4 ${player.userId === userId ? 'border-emerald-400/40 bg-emerald-400/10' : 'border-white/10 bg-slate-950/40'}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-white">{player.username}</p>
                  <p className="text-sm text-slate-400">Stack ${player.stack} - Bet ${player.bet}</p>
                </div>
                {player.userId === activePlayer?.userId ? (
                  <span className="rounded-full bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
                    Acting now
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex gap-2">
                {player.holeCards?.map((card) => (
                  <div key={card.code} className="rounded-lg border border-white/10 bg-white/90 px-2 py-1 text-xs font-semibold text-slate-950">
                    {card.rank}
                    {card.suit[0].toUpperCase()}
                  </div>
                )) ?? <span className="text-xs text-slate-500">Hidden cards</span>}
              </div>
              <p className="mt-2 text-xs text-slate-500">Contributed ${player.contributed}</p>
            </div>
          )) ?? <p className="text-sm text-slate-400">Waiting for players.</p>}
        </div>

        {me ? (
          <div className="mt-5 rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
            <p className="font-medium text-white">Your seat</p>
            <p className="mt-1">Stack ${me.stack}</p>
            <p>Cards: {me.holeCards ? 'dealt' : 'waiting'}</p>
            <p>To call: ${callAmount}</p>
            <p>Contributed: ${me.contributed}</p>
          </div>
        ) : null}
      </aside>
    </section>
  );
}