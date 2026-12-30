import clsx from 'clsx';
import { AlertCircle, CheckCircle2, Circle, Loader2, MinusCircle } from 'lucide-react';

const ICONS = {
  pending: [Circle, 'text-slate-300'],
  running: [Loader2, 'text-brand-600 animate-spin'],
  done: [CheckCircle2, 'text-emerald-600'],
  failed: [AlertCircle, 'text-red-600'],
  skipped: [MinusCircle, 'text-slate-400'],
};

const STEPS = [
  { key: 'extraction', label: 'Receipt extraction', service: 'receipt-extractor · Claude vision' },
  { key: 'audit', label: 'Policy audit', service: 'policy-auditor · RAG + Claude' },
];

export default function PipelineStatus({ pipeline }) {
  return (
    <ol className="space-y-3">
      {STEPS.map(({ key, label, service }) => {
        const stage = pipeline?.[key] ?? { status: 'pending' };
        const [Icon, cls] = ICONS[stage.status] ?? ICONS.pending;
        return (
          <li key={key} className="flex gap-3">
            <Icon className={clsx('mt-0.5 h-5 w-5 shrink-0', cls)} aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                {label} <span className="font-normal text-slate-500">· {stage.status}</span>
              </p>
              <p className="text-xs text-slate-500">{service}</p>
              {stage.error && <p className="mt-1 text-xs text-red-600">{stage.error}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
