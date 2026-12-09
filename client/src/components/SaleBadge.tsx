import type { SaleVerdict } from '@workbench/shared';
import { Flame, AlertTriangle, Clock, TrendingUp, Target, Tag } from 'lucide-react';
import { verdictLabel } from '../utils/format';

export function SaleBadge({
  verdict,
  dropPercent,
  title,
}: {
  verdict: SaleVerdict;
  dropPercent?: number | null;
  title?: string;
}) {
  const label = verdictLabel(verdict);

  if (verdict === 'target_price_hit') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300"
      >
        <Target className="h-3 w-3" />
        {label}
      </span>
    );
  }

  if (verdict === 'all_time_low' || verdict === 'real_sale') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300"
      >
        <Flame className="h-3 w-3" />
        {label}
        {dropPercent != null && dropPercent > 0 ? ` -${Math.round(dropPercent)}%` : ''}
      </span>
    );
  }

  if (verdict === 'fake_sale') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
      >
        <AlertTriangle className="h-3 w-3" />
        {label}
      </span>
    );
  }

  if (verdict === 'gathering_history') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-300"
      >
        <Clock className="h-3 w-3" />
        {label}
      </span>
    );
  }

  if (verdict === 'above_typical') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
      >
        <TrendingUp className="h-3 w-3" />
        {label}
      </span>
    );
  }

  if (verdict === 'typical_price') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 rounded-full border border-slate-600 bg-slate-800/80 px-2.5 py-0.5 text-xs font-medium text-slate-300"
      >
        <Tag className="h-3 w-3" />
        {label}
      </span>
    );
  }

  return (
    <span
      title={title}
      className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-xs text-slate-400"
    >
      {label}
    </span>
  );
}
