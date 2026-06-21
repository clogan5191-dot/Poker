import Link from 'next/link';
import { getPlayerStats } from '@poker/shared/player-stats';
import { getProjectMilestones } from '@poker/shared/project-dashboard';
import { readPersistedRoomSnapshots, readPersistedUsers } from '@poker/shared/persistence';
import { getCurrentUser } from '../../lib/auth';
import { redirect } from 'next/navigation';

export default async function AdminPage() {
  const currentUser = await getCurrentUser();
  const playerStats = getPlayerStats();
  const milestones = getProjectMilestones();

  if (!currentUser) {
    redirect('/login');
  }

  const rooms = readPersistedRoomSnapshots();
  const users = readPersistedUsers();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-violet-300">Admin inspector</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">Persisted tables and accounts</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          This view reads the shared local store so you can inspect live rooms, hand outcomes, and user records without opening a table.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200">Signed in as {currentUser.username}</span>
          <Link href="/lobby" className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
            Back to lobby
          </Link>
          <Link href="/dashboard" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white">
            Project dashboard
          </Link>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">User stats</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {playerStats.map((item) => (
              <div key={item.label} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="text-sm text-slate-400">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-white">{item.value}</p>
              </div>
            ))}
          </div>

          <h2 className="mt-6 text-xl font-semibold text-white">Project status</h2>
          <div className="mt-4 space-y-3">
            {milestones.map((milestone) => (
              <div key={milestone.name} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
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

          <h2 className="text-xl font-semibold text-white">Persisted rooms</h2>
          <div className="mt-4 space-y-3">
            {rooms.length > 0 ? rooms.map((room) => (
              <div key={room.tableId} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">{room.tableId}</p>
                    <p className="text-sm text-slate-400">
                      Stage {room.snapshot.state.stage} - Pot ${room.snapshot.state.pot} - Players {room.snapshot.state.players.length}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/admin/${room.tableId}`} className="rounded-full bg-emerald-400 px-3 py-1 text-sm font-semibold text-slate-950">
                      Inspect hand log
                    </Link>
                    <Link href={`/table/${room.tableId}`} className="rounded-full bg-white/10 px-3 py-1 text-sm text-slate-200">
                      Open table
                    </Link>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Winner</p>
                    <p className="mt-1">{room.snapshot.state.lastWinnerName ?? 'None yet'}</p>
                  </div>
                  <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Connected users</p>
                    <p className="mt-1">{room.snapshot.connectedUsers.length}</p>
                  </div>
                </div>

                <div className="mt-4 rounded-lg bg-slate-950/60 p-3">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Recent audit entries</p>
                  <div className="mt-2 space-y-2">
                    {room.snapshot.state.auditTrail.slice(-5).map((entry) => (
                      <div key={entry} className="rounded-md bg-white/5 px-2 py-1 text-xs text-slate-300">
                        {entry}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )) : (
              <p className="text-sm text-slate-400">No persisted rooms yet.</p>
            )}
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Persisted users</h2>
          <div className="mt-4 space-y-3">
            {users.length > 0 ? users.map((user) => (
              <div key={user.id} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="font-medium text-white">{user.username}</p>
                <p className="mt-1 text-sm text-slate-400">Recent tables: {user.recentTables.join(', ') || 'None'}</p>
              </div>
            )) : (
              <p className="text-sm text-slate-400">No persisted users yet.</p>
            )}
          </div>
        </article>
      </section>
    </main>
  );
}