import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '../../../lib/auth';
import { readPersistedRoomSnapshot } from '@poker/shared/persistence';

export default async function AdminTablePage({
  params
}: {
  params: Promise<{ tableId: string }>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect('/login');
  }

  const { tableId } = await params;
  const room = readPersistedRoomSnapshot(tableId);

  if (!room) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-4xl items-center px-4 py-8 sm:px-6">
        <section className="w-full rounded-3xl border border-white/10 bg-[var(--surface)] p-6 text-slate-300 shadow-2xl shadow-black/30 backdrop-blur">
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-violet-300">Admin drilldown</p>
          <h1 className="mt-3 text-3xl font-semibold text-white">Table not found</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">No persisted room exists for this table id yet.</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <Link href="/admin" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
              Back to admin inspector
            </Link>
            <Link href="/lobby" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
              Back to lobby
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const handEntries = room.snapshot.state.handEvents.map((event, index) => ({
    id: `${index}-${event.type}`,
    label:
      event.type === 'table-created'
        ? `Table created: ${event.tableId}`
        : event.type === 'player-joined'
          ? `${event.username} joined`
          : event.type === 'hand-started'
            ? `Hand ${event.handId} started with dealer ${event.dealerIndex}`
            : event.type === 'street-advanced'
              ? `Street advanced to ${event.street}`
              : event.type === 'player-action'
                ? `${event.userId} ${event.action} ${event.amount} (contributed ${event.contributed}, pot ${event.pot})`
                : event.type === 'showdown'
                  ? `Showdown ${event.handName}: ${event.winners.join(', ') || 'no winners'} | side pots ${event.sidePots.join(', ') || 'none'}`
                  : `Hand complete: ${event.winnerName ?? 'nobody'}`
  }));

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-violet-300">Admin drilldown</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">{room.tableId}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          A full persisted table inspection view with current state, connected players, and the hand timeline.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200">Stage {room.snapshot.state.stage}</span>
          <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200">Pot ${room.snapshot.state.pot}</span>
          <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200">Players {room.snapshot.state.players.length}</span>
          <Link href="/admin" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
            Back to admin inspector
          </Link>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_0.95fr]">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Current table state</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Winner</p>
              <p className="mt-2">{room.snapshot.state.lastWinnerName ?? 'None yet'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Connected users</p>
              <p className="mt-2">{room.snapshot.connectedUsers.join(', ') || 'None'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300 sm:col-span-2">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Board</p>
              <p className="mt-2">{room.snapshot.state.board.map((card) => `${card.rank}${card.suit[0].toUpperCase()}`).join(' ') || 'No board cards yet'}</p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {room.snapshot.state.players.map((player) => (
              <div key={player.userId} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">{player.username}</p>
                    <p className="text-sm text-slate-400">
                      Stack ${player.stack} - Bet ${player.bet} - Contributed ${player.contributed}
                    </p>
                  </div>
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
                    {player.folded ? 'Folded' : player.allIn ? 'All-in' : 'Live'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Hole cards {player.holeCards ? player.holeCards.map((card) => `${card.rank}${card.suit[0].toUpperCase()}`).join(' ') : 'hidden'}
                </p>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Hand timeline</h2>
          <div className="mt-4 space-y-3">
            {handEntries.map((entry) => (
              <div key={entry.id} className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                {entry.label}
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}