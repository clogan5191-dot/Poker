'use client';

import { useState } from 'react';

type CopyTableCodeButtonProps = {
  tableId: string;
};

export function CopyTableCodeButton({ tableId }: CopyTableCodeButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(tableId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
    >
      {copied ? 'Copied' : 'Copy code'}
    </button>
  );
}