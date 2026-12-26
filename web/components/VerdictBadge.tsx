import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import type { InvestigationStatus, Verdict } from '../../shared/types.js';

export function VerdictBadge({
  verdict,
  status,
  large = false,
}: {
  verdict: Verdict;
  status: InvestigationStatus;
  large?: boolean;
}) {
  const base = large
    ? 'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold tracking-wider uppercase'
    : 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase';

  if (status === 'NEEDS_REVIEW') {
    return (
      <span className={`${base} bg-rose-500/15 text-rose-400 border border-rose-500/30`}>
        <ShieldAlert className={large ? 'w-4 h-4' : 'w-3 h-3'} />
        Needs Review
      </span>
    );
  }

  if (verdict === 'REPRODUCED') {
    return (
      <span className={`${base} bg-emerald-500/15 text-emerald-400 border border-emerald-500/30`}>
        <CheckCircle2 className={large ? 'w-4 h-4' : 'w-3 h-3'} />
        Reproduced
      </span>
    );
  }

  if (verdict === 'NOT_REPRODUCED') {
    return (
      <span className={`${base} bg-[#C4F135]/20 text-[#3F6212] dark:text-[#C4F135] border border-[#84CC16]/35`}>
        <XCircle className={large ? 'w-4 h-4' : 'w-3 h-3'} />
        Not Reproduced
      </span>
    );
  }

  if (verdict === 'UNCLEAR') {
    return (
      <span className={`${base} bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30`}>
        <AlertTriangle className={large ? 'w-4 h-4' : 'w-3 h-3'} />
        Unclear
      </span>
    );
  }

  return (
    <span className={`${base} bg-black/10 dark:bg-white/10 text-current border border-current/20`}>
      <Clock className={`${large ? 'w-4 h-4' : 'w-3 h-3'} animate-pulse`} />
      {status.replace(/_/g, ' ')}
    </span>
  );
}
