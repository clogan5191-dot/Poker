import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '../../lib/auth';
import { readPersistedRoomSnapshots } from '@poker/shared/persistence';
import { buildPlayerHandHistory, describeHandEvent } from '@poker/shared/hand-history';

export default async function HistoryPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect('/login');
  }

  const rooms = readPersistedRoomSnapshots();
  const history = buildPlayerHandHistory(rooms, currentUser.recentTables);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Hand history</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">Recent completed hands</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          This view groups persisted hand events into completed hands so you can review how a table reached its result.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200">Signed in as {currentUser.username}</span>
          <Link href="/lobby" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
            Back to lobby
          </Link>
          <Link href="/stats" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
            Player stats
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Tracked tables</p>
          <p className="mt-2 text-3xl font-semibold text-white">{currentUser.recentTables.length || rooms.length}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Completed hands</p>
          <p className="mt-2 text-3xl font-semibold text-white">{history.length}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Latest table</p>
          <p className="mt-2 text-3xl font-semibold text-white">{history[0]?.tableId ?? 'None yet'}</p>
        </article>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Completed hands</h2>
          <div className="mt-4 space-y-3">
            {history.length > 0 ? history.map((hand) => (
              <Link
                key={`${hand.tableId}-${hand.handId ?? 'pending'}-${hand.eventCount}`}
                href={`/history/${hand.tableId}`}
                className="block rounded-xl border border-white/10 bg-slate-950/40 p-4 transition hover:border-amber-400/30 hover:bg-slate-950/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">{hand.tableId}</p>
                    <p className="text-sm text-slate-400">{hand.summary}</p>
                  </div>
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
                    {hand.actionCount} actions
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Hand id</p>
                    <p className="mt-1">{hand.handId ?? 'Open hand'}</p>
                  </div>
                  <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Winner</p>
                    <p className="mt-1">{hand.winnerName ?? 'Pending'}</p>
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  {hand.recentEvents.map((label) => (
                    <div key={label} className="rounded-md bg-white/5 px-3 py-2 text-xs text-slate-300">
                      {label}
                    </div>
                  ))}
                </div>
              </Link>
            )) : (
              <p className="text-sm text-slate-400">No completed hands yet.</p>
            )}
          </div>
        </article>

        <aside className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">How it was built</h2>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            The page uses the structured events persisted on each room snapshot. That means completed hands can be grouped without needing a separate history database yet.
          </p>
          <div className="mt-4 space-y-2">
            {rooms.slice(0, 4).map((room) => (
              <div key={room.tableId} className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                <p className="font-medium text-white">{room.tableId}</p>
                <p className="mt-1 text-slate-400">{room.snapshot.state.handEvents.length} recorded events</p>
                <p className="mt-1 text-slate-500">Latest: {describeHandEvent(room.snapshot.state.handEvents[room.snapshot.state.handEvents.length - 1] ?? { type: 'hand-complete', handId: null, winnerName: null })}</p>
              </div>
            ))}
          </div>
        </aside>
      </section>
    </main>
  );
}