import Link from 'next/link';
import { signIn, signUp } from './actions';

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4 py-8 sm:px-6">
      <section className="w-full rounded-3xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl shadow-black/30 backdrop-blur">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-300">
          Private access
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-white">Sign in</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Username and password auth will be wired in next. This page is the first
          protected entry point.
        </p>

        <form action={signIn} className="mt-6 space-y-4">
          <label className="block space-y-2 text-sm text-slate-200">
            <span>Username</span>
            <input
              name="username"
              placeholder="your name"
              className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white outline-none ring-0 placeholder:text-slate-500 focus:border-emerald-400/50"
            />
          </label>
          <label className="block space-y-2 text-sm text-slate-200">
            <span>Password</span>
            <input
              type="password"
              name="password"
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white outline-none ring-0 placeholder:text-slate-500 focus:border-emerald-400/50"
            />
          </label>

          <button className="w-full rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-emerald-300">
            Continue
          </button>
        </form>

        <form action={signUp} className="mt-3 space-y-4">
          <button className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-semibold text-white transition hover:bg-white/10">
            Create account
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between text-sm text-slate-400">
          <Link href="/">Back home</Link>
          <Link href="/dashboard">Project dashboard</Link>
        </div>
      </section>
    </main>
  );
}