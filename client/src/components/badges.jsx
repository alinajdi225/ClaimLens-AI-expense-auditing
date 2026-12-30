import { AlertTriangle, CheckCircle2, Clock, HelpCircle, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { Badge } from './ui';
import { STATUS_LABELS, VERDICT_LABELS } from '../lib/format';

const STATUS_STYLES = {
  processing: ['bg-brand-50 text-brand-700 ring-brand-100', Loader2, 'animate-spin'],
  pending_review: ['bg-amber-50 text-amber-800 ring-amber-200', Clock],
  approved: ['bg-emerald-50 text-emerald-700 ring-emerald-200', CheckCircle2],
  rejected: ['bg-red-50 text-red-700 ring-red-200', XCircle],
  needs_info: ['bg-violet-50 text-violet-700 ring-violet-200', HelpCircle],
};

export function StatusBadge({ status }) {
  const [style, Icon, iconClass] = STATUS_STYLES[status] ?? STATUS_STYLES.pending_review;
  return (
    <Badge className={style}>
      <Icon className={`h-3 w-3 ${iconClass ?? ''}`} aria-hidden />
      {STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

// Status colors always travel with an icon and a label, never color alone.
const VERDICT_STYLES = {
  compliant: ['bg-emerald-50 text-emerald-700 ring-emerald-200', CheckCircle2],
  needs_review: ['bg-amber-50 text-amber-800 ring-amber-200', AlertTriangle],
  violation: ['bg-red-50 text-red-700 ring-red-200', ShieldAlert],
};

export function VerdictBadge({ verdict }) {
  if (!verdict) return <span className="text-xs text-slate-400">—</span>;
  const [style, Icon] = VERDICT_STYLES[verdict];
  return (
    <Badge className={style}>
      <Icon className="h-3 w-3" aria-hidden />
      {VERDICT_LABELS[verdict]}
    </Badge>
  );
}

export function SampleBadge() {
  return (
    <Badge className="bg-slate-100 text-slate-600 ring-slate-200" title="Seeded demo data with pre-filled AI results">
      Sample
    </Badge>
  );
}

export function RiskMeter({ score, compact = false }) {
  if (score == null) return <span className="text-xs text-slate-400">—</span>;
  const tone = score > 60 ? 'bg-status-critical' : score > 20 ? 'bg-status-warning' : 'bg-status-good';
  const label = score > 60 ? 'High' : score > 20 ? 'Medium' : 'Low';
  return (
    <div className="flex items-center gap-2" title={`Risk score ${score}/100`}>
      <div
        className={compact ? 'h-1.5 w-14 rounded-full bg-slate-100' : 'h-2 w-full rounded-full bg-slate-100'}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-label="Risk score"
      >
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(4, score)}%` }} />
      </div>
      <span className="text-xs tabular-nums text-slate-600">
        {score}
        {!compact && <span className="text-slate-400"> · {label}</span>}
      </span>
    </div>
  );
}
