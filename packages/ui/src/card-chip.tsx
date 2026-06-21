import type { Suit } from '@poker/engine';

const suitGlyphs: Record<Suit, string> = {
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
  spades: '♠'
};

const suitColors: Record<Suit, string> = {
  clubs: 'text-emerald-300',
  diamonds: 'text-rose-300',
  hearts: 'text-rose-300',
  spades: 'text-slate-100'
};

export function CardChip({ rank, suit }: { rank: string; suit: Suit }) {
  return (
    <div className="flex aspect-[3/4] min-h-[72px] flex-col justify-between rounded-xl border border-white/10 bg-gradient-to-br from-white/95 to-slate-200 p-2 text-slate-950 shadow-lg shadow-black/30">
      <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">
        {rank}
      </span>
      <span className={`text-2xl font-semibold ${suitColors[suit]}`}>
        {suitGlyphs[suit]}
      </span>
    </div>
  );
}