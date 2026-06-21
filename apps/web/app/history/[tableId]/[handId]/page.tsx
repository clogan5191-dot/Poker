import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '../../../../lib/auth';
import { readPersistedRoomSnapshot } from '@poker/shared/persistence';
import { describeHandEvent, findHandEventSlice, findHandHistoryEntry } from '@poker/shared/hand-history';

export default async function HandHistoryPage({
  params
}: {
  params: Promise<{ tableId: string; handId: string }>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect('/login');
  }

  const { tableId, handId } = await params;
  const room = readPersistedRoomSnapshot(tableId);

  if (!room) {
    return redirect('/history');
  }

  const hand = findHandHistoryEntry(room, handId);
  const handEvents = findHandEventSlice(room, handId);

  if (!hand || handEvents.length === 0) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-4xl items-center px-4 py-8 sm:px-6">
        <section className="w-full rounded-3xl border border-white/10 bg-[var(--surface)] p-6 text-slate-300 shadow-2xl shadow-black/30 backdrop-blur">
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Hand history</p>
          <h1 className="mt-3 text-3xl font-semibold text-white">Hand not found</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">That hand id does not exist in this table's persisted history.</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <Link href={`/history/${room.tableId}`} className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
              Back to table history
            </Link>
            <Link href="/history" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
              Back to all history
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Hand history</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">{room.tableId}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">{hand.summary}</p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link href={`/history/${room.tableId}`} className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
            Back to table history
          </Link>
          <Link href="/history" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
            Back to all history
          </Link>
          <Link href={`/table/${room.tableId}`} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
            Open live table
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Hand id</p>
          <p className="mt-2 break-all text-lg font-semibold text-white">{hand.handId}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Winner</p>
          <p className="mt-2 text-lg font-semibold text-white">{hand.winnerName ?? 'Pending'}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Actions</p>
          <p className="mt-2 text-lg font-semibold text-white">{hand.actionCount}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-sm text-slate-400">Events</p>
          <p className="mt-2 text-lg font-semibold text-white">{handEvents.length}</p>
        </article>
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Summary</h2>
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Table</p>
              <p className="mt-1">{room.tableId}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Recent events</p>
              <div className="mt-2 space-y-2">
                {hand.recentEvents.map((label) => (
                  <div key={label} className="rounded-md bg-white/5 px-3 py-2 text-xs text-slate-300">
                    {label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Event timeline</h2>
          <div className="mt-4 space-y-3">
            {handEvents.map((event, index) => (
              <div key={`${event.type}-${index}`} className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                {describeHandEvent(event)}
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}