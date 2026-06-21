import { getPlayerStats } from '@poker/shared/player-stats';
import { getProjectMilestones } from '@poker/shared/project-dashboard';
import { readPersistedUsers } from '@poker/shared/persistence';
import { getCurrentUser } from '../../lib/auth';
import Link from 'next/link';
import { signOut } from '../logout/actions';

export default async function DashboardPage() {
  const currentUser = await getCurrentUser();
  const milestones = getProjectMilestones();
  const stats = currentUser
    ? getPlayerStats({
        userId: currentUser.id,
        username: currentUser.username,
        tableIds: currentUser.recentTables
      })
    : getPlayerStats();
  const users = readPersistedUsers();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-amber-300">
          Project dashboard
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-white">Build progress and player stats</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          This view tracks the current implementation phase and the live gameplay data tied to the signed-in player.
        </p>
        <div className="mt-4 rounded-2xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
          {currentUser ? (
            <span>Signed in as {currentUser.username}</span>
          ) : (
            <span>No active session yet. Sign in to bind player stats to an account.</span>
          )}
        </div>
        <div className="mt-4">
          <Link href="/lobby" className="text-sm font-semibold text-emerald-300 mr-4">
            Open lobby
          </Link>
          <Link href="/stats" className="text-sm font-semibold text-sky-300">
            Open player stats dashboard
          </Link>
          <Link href="/admin" className="ml-4 text-sm font-semibold text-violet-300">
            Open admin inspector
          </Link>
          {currentUser ? (
            <form action={signOut} className="mt-4">
              <button className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sm text-slate-200 transition hover:bg-white/10">
                Sign out
              </button>
            </form>
          ) : null}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">User stats</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {stats.map((item) => (
              <div key={item.label} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="text-sm text-slate-400">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-white">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">User accounts</p>
            <p className="mt-1">{users.length} local accounts on disk</p>
            <p className="mt-1 text-slate-400">Recent table tracking is available for each signed-in player.</p>
          </div>

          <h2 className="mt-6 text-xl font-semibold text-white">Project status</h2>
          <div className="mt-4 space-y-3">
            {milestones.map((milestone) => (
              <div
                key={milestone.name}
                className="rounded-xl border border-white/10 bg-slate-950/40 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">{milestone.name}</p>
                    <p className="text-sm text-slate-400">{milestone.description}</p>
                  </div>
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
                    {milestone.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Player stats</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {stats.map((item) => (
              <div key={item.label} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="text-sm text-slate-400">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-white">{item.value}</p>
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}