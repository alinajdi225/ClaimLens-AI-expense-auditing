import { AlertTriangle, Bot, Info, Quote, ShieldAlert, Wrench } from 'lucide-react';

const SEVERITY = {
  violation: { icon: ShieldAlert, label: 'Violation', cls: 'border-red-200 bg-red-50/60', iconCls: 'text-red-600' },
  warning: { icon: AlertTriangle, label: 'Warning', cls: 'border-amber-200 bg-amber-50/60', iconCls: 'text-amber-600' },
  info: { icon: Info, label: 'Info', cls: 'border-slate-200 bg-slate-50', iconCls: 'text-slate-500' },
};

export default function FindingList({ findings }) {
  if (!findings?.length) {
    return <p className="text-sm text-slate-500">No issues found against the policy.</p>;
  }
  return (
    <ul className="space-y-3">
      {findings.map((f, i) => {
        const s = SEVERITY[f.severity] ?? SEVERITY.info;
        const Icon = s.icon;
        return (
          <li key={i} className={`rounded-lg border p-4 ${s.cls}`}>
            <div className="flex items-start gap-3">
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${s.iconCls}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">{f.rule}</p>
                  <span className="text-xs text-slate-500">{s.label}</span>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    {f.source === 'system' ? <Wrench className="h-3 w-3" aria-hidden /> : <Bot className="h-3 w-3" aria-hidden />}
                    {f.source === 'system' ? 'Rule check' : 'AI audit'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">{f.explanation}</p>
                {f.citations?.map((c, j) => (
                  <blockquote key={j} className="mt-2 flex gap-2 rounded-md bg-white/80 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
                    <Quote className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                    <span>
                      <span className="font-semibold text-slate-800">{c.section}: </span>
                      {c.text}
                    </span>
                  </blockquote>
                ))}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
