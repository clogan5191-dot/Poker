import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '../../lib/auth';
import { createTable, openTable } from './actions';
import { signOut } from '../logout/actions';
import { CopyTableCodeButton } from './copy-table-code-button';

export default async function LobbyPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect('/login');
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">Lobby</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">Choose a table</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          Create a fresh table for your group or join an existing private table by name.
          This is the natural landing page after login.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-300">
          <span className="rounded-full bg-white/10 px-3 py-1">Signed in as {currentUser.username}</span>
          <Link href="/dashboard" className="rounded-full bg-amber-400 px-3 py-1 font-semibold text-slate-950">
            Project dashboard
          </Link>
          <Link href="/stats" className="rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-sky-200">
            Player stats
          </Link>
          <Link href="/history" className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-amber-200">
            Hand history
          </Link>
          <Link href="/table/friends-night" className="rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-violet-200">
            Live replay table
          </Link>
          <form action={signOut}>
            <button className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-slate-200 transition hover:bg-white/10">
              Sign out
            </button>
          </form>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Create a table</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Start a new private room and share the table code with friends.
          </p>
          <form action={createTable} className="mt-5 space-y-4">
            <button className="w-full rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-emerald-300">
              Create new table
            </button>
          </form>
          <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
            We will generate a private table code and send you straight into the room.
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-xl font-semibold text-white">Join a table</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Paste the code your friend gave you, then jump directly to the table.
          </p>
          <form action={openTable} className="mt-5 space-y-4">
            <label className="block space-y-2 text-sm text-slate-200">
              <span>Table code</span>
              <input
                name="tableId"
                placeholder="friends-night"
                className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white outline-none placeholder:text-slate-500 focus:border-emerald-400/50"
              />
            </label>
            <button className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-semibold text-white transition hover:bg-white/10">
              Join table
            </button>
          </form>
        </article>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Recent tables</h2>
            <p className="mt-1 text-sm leading-6 text-slate-400">
              Quick links to tables you recently created or joined.
            </p>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
            Saved locally
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(currentUser.recentTables.length > 0 ? currentUser.recentTables : ['friends-night', 'table-demo']).map((tableId) => (
            <div
              key={tableId}
              className="rounded-xl border border-white/10 bg-slate-950/40 p-4 transition hover:border-emerald-400/30 hover:bg-slate-950/60"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-white">{tableId}</p>
                  <p className="mt-1 text-sm text-slate-400">Open this table again</p>
                </div>
                <CopyTableCodeButton tableId={tableId} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <Link href={`/table/${tableId}`} className="rounded-full bg-emerald-400 px-3 py-1 font-semibold text-slate-950">
                  Open table
                </Link>
                <Link href={`/history/${tableId}`} className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-amber-200">
                  Hand history
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}