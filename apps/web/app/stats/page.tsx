import Link from 'next/link';
import { getPlayerStats, getRecentHands, getStatsSummary } from '@poker/shared/player-stats';
import { getCurrentUser } from '../../lib/auth';
import { signOut } from '../logout/actions';

export default async function StatsPage() {
  const currentUser = await getCurrentUser();
  const statsContext = currentUser
    ? {
        userId: currentUser.id,
        username: currentUser.username,
        tableIds: currentUser.recentTables
      }
    : {};
  const summary = getStatsSummary(statsContext);
  const stats = getPlayerStats(statsContext);
  const recentHands = getRecentHands(statsContext);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Player dashboard</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">Your table stats</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          Track your poker history, win rate, and long-term tendencies from completed hands that are saved to disk.
          The cards and recent hands shown here come from the persisted game history.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200">
            {currentUser ? `Signed in as ${currentUser.username}` : 'Viewing as guest'}
          </span>
          <Link href="/dashboard" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
            Project dashboard
          </Link>
          <Link href="/history" className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-amber-200">
            Hand history
          </Link>
          <Link href="/table" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
            Live table
          </Link>
          {currentUser ? (
            <form action={signOut}>
              <button className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-slate-200 transition hover:bg-white/10">
                Sign out
              </button>
            </form>
          ) : null}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((item) => (
          <article key={item.label} className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-slate-400">{item.label}</p>
            <p className="mt-2 text-3xl font-semibold text-white">{item.value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <article className="rounded-2xl border border-white/10 bg-[var(--surface)] p-5">
          <h2 className="text-xl font-semibold text-white">Play style</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {summary.map((item) => (
              <div key={item.label} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-slate-400">{item.label}</p>
                  <p className="font-semibold text-white">{item.value}</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-400">{item.description}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-[var(--surface)] p-5">
          <h2 className="text-xl font-semibold text-white">Recent hands</h2>
          <div className="mt-4 space-y-3">
            {recentHands.map((hand) => (
              <div key={`${hand.table}-${hand.result}`} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">{hand.table}</p>
                    <p className="text-sm text-slate-400">{hand.result}</p>
                  </div>
                  <span className="rounded-full bg-white/10 px-3 py-1 text-sm text-slate-200">{hand.delta}</span>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Hand history</h2>
            <p className="mt-1 text-sm leading-6 text-slate-400">
              Review completed hands and follow the action step by step from the history view.
            </p>
          </div>
          <Link href="/history" className="rounded-full bg-amber-400 px-3 py-1 text-sm font-semibold text-slate-950">
            Open history
          </Link>
        </div>
      </section>
    </main>
  );
}