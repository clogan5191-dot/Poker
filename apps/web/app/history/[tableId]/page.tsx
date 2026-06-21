import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '../../../lib/auth';
import { readPersistedRoomSnapshot } from '@poker/shared/persistence';
import { describeHandEvent, summarizeHandEvents } from '@poker/shared/hand-history';

export default async function TableHistoryPage({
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
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Hand history</p>
          <h1 className="mt-3 text-3xl font-semibold text-white">Table not found</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">No persisted room exists for this table id yet.</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <Link href="/history" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
              Back to hand history
            </Link>
            <Link href="/lobby" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
              Back to lobby
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const completedHands = summarizeHandEvents(room.tableId, room.snapshot.state.handEvents);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Hand history</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">{room.tableId}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          Completed hands for this table, grouped from the persisted structured event feed.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link href="/history" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
            Back to hand history
          </Link>
          <Link href={`/table/${room.tableId}`} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
            Open live table
          </Link>
          <Link href={`/admin/${room.tableId}`} className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-amber-200">
            Admin drilldown
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Completed hands</p>
          <p className="mt-2 text-3xl font-semibold text-white">{completedHands.length}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Recorded events</p>
          <p className="mt-2 text-3xl font-semibold text-white">{room.snapshot.state.handEvents.length}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Current winner</p>
          <p className="mt-2 text-3xl font-semibold text-white">{room.snapshot.state.lastWinnerName ?? 'None yet'}</p>
        </article>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Completed hands</h2>
          <div className="mt-4 space-y-3">
            {completedHands.length > 0 ? completedHands.map((hand, index) => (
              <Link
                key={`${hand.handId ?? 'open'}-${index}`}
                href={hand.handId ? `/history/${room.tableId}/${hand.handId}` : `/history/${room.tableId}`}
                className="block rounded-xl border border-white/10 bg-slate-950/40 p-4 transition hover:border-amber-400/30 hover:bg-slate-950/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">Hand {index + 1}</p>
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
              </Link>
            )) : (
              <p className="text-sm text-slate-400">No completed hands yet.</p>
            )}
          </div>
        </article>

        <aside className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Event trail</h2>
          <div className="mt-4 space-y-2">
            {room.snapshot.state.handEvents.length > 0 ? room.snapshot.state.handEvents.map((event, index) => (
              <div key={`${event.type}-${index}`} className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                {describeHandEvent(event)}
              </div>
            )) : (
              <p className="text-sm text-slate-400">No recorded events yet.</p>
            )}
          </div>
        </aside>
      </section>
    </main>
  );
}