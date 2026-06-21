'use client';

import { useEffect, useRef, useState } from 'react';
import type { ClientToServerEvent, ServerToClientEvent, TableSnapshot } from '@poker/shared/realtime';
import type { Card } from '@poker/engine';
import { CardChip } from '@poker/ui/card-chip';

type Props = {
  currentUserId: string;
  currentUsername: string;
};

function getSocketUrl() {
  return process.env.NEXT_PUBLIC_POKER_SOCKET_URL ?? 'ws://localhost:4010';
}

function formatSeatLabel(userId: string) {
  return userId === 'guest' ? 'Guest player' : userId;
}

export function TableClient({ currentUserId, currentUsername }: Props) {
  const [snapshot, setSnapshot] = useState<TableSnapshot | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const socketUrl = getSocketUrl();

  useEffect(() => {
    const socket = new WebSocket(socketUrl);
    socketRef.current = socket;

    socket.addEventListener('open', () => {
      setConnectionStatus('connected');
      const joinEvent: ClientToServerEvent = {
        type: 'join-table',
        tableId: 'friends-night',
        userId: currentUserId,
        username: currentUsername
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
      setConnectionStatus('offline');
      socketRef.current = null;
    });

    socket.addEventListener('error', () => {
      setConnectionStatus('offline');
      setError('Unable to connect to the realtime server.');
    });

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [currentUserId, socketUrl]);

  function sendAction(action: 'check' | 'call' | 'raise' | 'fold', amount?: number) {
    const socket = socketRef.current;

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError('The table is not connected yet.');
      return;
    }

    const event: ClientToServerEvent = {
      type: 'action',
      tableId: 'friends-night',
      userId: currentUserId,
      action,
      amount
    };

    socket.send(JSON.stringify(event));
  }

  const boardCards: Card[] = snapshot?.state.board ?? [];

  return (
    <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Table status</h2>
            <p className="text-sm text-slate-400">{formatSeatLabel(currentUserId)}</p>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
            {connectionStatus}
          </span>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">
            {error}
          </div>
        ) : null}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Table</p>
            <p className="mt-2 text-lg font-semibold text-white">friends-night</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Pot</p>
            <p className="mt-2 text-lg font-semibold text-white">${snapshot?.state.pot ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Players</p>
            <p className="mt-2 text-lg font-semibold text-white">{snapshot?.connectedUsers.length ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Deck cards left</p>
            <p className="mt-2 text-lg font-semibold text-white">{snapshot?.state.deck.length ?? 52}</p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-400">Board</h3>
            <span className="text-xs text-slate-500">Server-authored state</span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
            {boardCards.length > 0 ? (
              boardCards.map((card) => <CardChip key={card.code} rank={card.rank} suit={card.suit} />)
            ) : (
              <p className="col-span-full text-sm text-slate-400">Community cards appear here as the hand progresses.</p>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            onClick={() => sendAction('check')}
            className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Check
          </button>
          <button
            onClick={() => sendAction('call')}
            className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Call
          </button>
          <button
            onClick={() => sendAction('raise', 50)}
            className="rounded-full bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300"
          >
            Raise 50
          </button>
          <button
            onClick={() => sendAction('fold')}
            className="rounded-full border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/20"
          >
            Fold
          </button>
        </div>
      </article>

      <aside className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="text-xl font-semibold text-white">Players and audit trail</h2>

        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Connected users</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(snapshot?.connectedUsers ?? [currentUserId]).map((userId) => (
                <span key={userId} className="rounded-full bg-white/10 px-3 py-1 text-sm text-slate-200">
                  {userId}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <p className="text-sm text-slate-400">Audit trail</p>
            <ul className="mt-2 space-y-2 text-sm text-slate-300">
              {(snapshot?.state.auditTrail ?? ['Waiting for the first hand.']).slice(-6).map((entry) => (
                <li key={entry} className="rounded-lg bg-white/5 px-3 py-2">
                  {entry}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>
    </section>
  );
}