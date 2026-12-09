import type { ProjectCategory, ProjectStatus, SaleVerdict } from '@workbench/shared';

export function formatMoney(cents: number | null | undefined): string {
  if (cents == null) return '—';
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCategory(cat: ProjectCategory | string): string {
  switch (cat) {
    case 'homelab':
      return 'Homelab';
    case 'electronics':
      return 'Electronics';
    case 'home_renovation':
      return 'Home Renovation';
    default:
      return 'Other';
  }
}

export function categoryBadgeClass(cat: ProjectCategory | string): string {
  switch (cat) {
    case 'homelab':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    case 'electronics':
      return 'bg-violet-500/15 text-violet-300 border-violet-500/30';
    case 'home_renovation':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    default:
      return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
  }
}

export function formatStatus(status: ProjectStatus | string): string {
  switch (status) {
    case 'idea':
      return 'Idea';
    case 'planning':
      return 'Planning';
    case 'in_progress':
      return 'In Progress';
    case 'on_hold':
      return 'On Hold';
    case 'completed':
      return 'Completed';
    case 'archived':
      return 'Archived';
    default:
      return status;
  }
}

export function statusBadgeClass(status: ProjectStatus | string): string {
  switch (status) {
    case 'in_progress':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'planning':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    case 'completed':
      return 'bg-teal-500/15 text-teal-300 border-teal-500/30';
    case 'on_hold':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'archived':
      return 'bg-slate-700/40 text-slate-400 border-slate-600/40';
    default:
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
  }
}

export function verdictLabel(verdict: SaleVerdict): string {
  switch (verdict) {
    case 'target_price_hit':
      return 'TARGET HIT';
    case 'all_time_low':
      return 'ALL-TIME LOW';
    case 'real_sale':
      return 'REAL SALE';
    case 'fake_sale':
      return 'FAKE SALE';
    case 'gathering_history':
      return 'GATHERING DATA';
    case 'above_typical':
      return 'OVERPRICED';
    case 'typical_price':
      return 'TYPICAL';
    default:
      return 'NO URL';
  }
}
