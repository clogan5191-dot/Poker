import Link from 'next/link';
import { getDeckPreview } from '@poker/engine';
import { CardChip } from '@poker/ui/card-chip';

const featureCards = [
  {
    title: 'Invite-only tables',
    copy: 'Keep the game private for friends with simple logins and protected rooms.'
  },
  {
    title: 'Server-owned shuffle',
    copy: 'The server controls the deck, state transitions, and payouts so clients cannot rig play.'
  },
  {
    title: 'Responsive by default',
    copy: 'Large touch targets and tight layouts keep the table usable on phones and desktop.'
  }
];

export default function HomePage() {
  const deckPreview = getDeckPreview();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8">
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[var(--surface)] shadow-2xl shadow-black/30 backdrop-blur">
        <div className="grid gap-8 p-6 lg:grid-cols-[1.25fr_0.75fr] lg:p-10">
          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <span className="inline-flex w-fit rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.28em] text-emerald-300">
                Private hold'em platform
              </span>
              <div className="space-y-3">
                <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
                  Play Texas Hold'em with friends on phone or desktop.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
                  Login, join a table, play through a hand, and review the action later.
                  The game is built for private rooms, simple controls, and server-authoritative randomness.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/login"
                className="rounded-full bg-emerald-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300"
              >
                Sign in
              </Link>
              <Link
                href="/lobby"
                className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-5 py-3 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/20"
              >
                Open lobby
              </Link>
              <Link
                href="/stats"
                className="rounded-full border border-sky-400/30 bg-sky-400/10 px-5 py-3 text-sm font-semibold text-sky-200 transition hover:bg-sky-400/20"
              >
                Open player stats
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/50 p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.25em] text-slate-400">
                Deck preview
              </h2>
              <span className="rounded-full bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
                Cryptographic shuffle
              </span>
            </div>
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-4">
              {deckPreview.slice(0, 12).map((card) => (
                <CardChip key={card.code} rank={card.rank} suit={card.suit} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {featureCards.map((feature) => (
          <article
            key={feature.title}
            className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-lg shadow-black/20"
          >
            <h3 className="text-lg font-semibold text-white">{feature.title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">{feature.copy}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <article className="rounded-2xl border border-white/10 bg-[var(--surface)] p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-white">How the game flows</h2>
              <p className="mt-1 text-sm text-slate-400">A quick rundown of the playing experience.</p>
            </div>
            <Link href="/lobby" className="text-sm font-semibold text-emerald-300">
              Open lobby
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {[
              { title: '1. Sign in', copy: 'Use a simple username and password to access private rooms.' },
              { title: '2. Join or create', copy: 'Jump into a table your friends already made or start a new one.' },
              { title: '3. Play live', copy: 'Take turns, see the board, and follow the hand replay after each round.' },
              { title: '4. Review history', copy: 'Open the hand history pages to inspect completed games later.' }
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="font-medium text-white">{item.title}</p>
                <p className="mt-1 text-sm text-slate-400">{item.copy}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-2xl border border-white/10 bg-[var(--surface)] p-5">
          <h2 className="text-xl font-semibold text-white">Why it feels fair</h2>
          <div className="mt-4 space-y-3 text-sm leading-6 text-slate-300">
            <p>The server shuffles the deck, deals the cards, and advances the hand state.</p>
            <p>The table replay shows the recent hand events so everyone can review the action.</p>
            <p>The layout keeps controls large and readable on both phones and desktops.</p>
          </div>
        </article>
      </section>
    </main>
  );
}