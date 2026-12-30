import { useQuery } from '@tanstack/react-query';
import { Activity, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { formatRelative } from '../lib/format';
import { Badge, Card, CardHeader, EmptyState, PageHeader, PageLoader } from '../components/ui';

const usd = (v) => `$${(v ?? 0).toFixed(v < 1 ? 4 : 2)}`;
const ms = (v) => (v == null ? '—' : v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`);

function Health({ health }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Object.entries(health).map(([service, status]) => (
        <Badge key={service} className={status === 'ok' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-red-50 text-red-700 ring-red-200'}>
          {status === 'ok' ? <CheckCircle2 className="h-3 w-3" aria-hidden /> : <XCircle className="h-3 w-3" aria-hidden />}
          {service}: {status}
        </Badge>
      ))}
    </div>
  );
}

export default function AiUsage() {
  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'ai-usage'],
    queryFn: async () => (await api.get('/analytics/ai-usage', { params: { days: 90 } })).data,
    refetchInterval: 15000,
  });
  if (isLoading) return <PageLoader />;
  const { totals, services, recent, health } = data;

  return (
    <div>
      <PageHeader title="AI usage" description="Cost, latency and reliability of the AI microservices (last 90 days)." actions={<Health health={health} />} />

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {[
          ['AI calls', totals.calls],
          ['Success rate', totals.calls ? `${(((totals.calls - totals.failures) / totals.calls) * 100).toFixed(1)}%` : '—'],
          ['Tokens', totals.tokens.toLocaleString()],
          ['Total cost', usd(totals.costUsd)],
        ].map(([label, value]) => (
          <Card key={label} className="p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-6">
        <CardHeader title="By service" />
        {!services.length ? (
          <EmptyState icon={Activity} title="No AI calls yet" description="Submit a claim or upload a policy to see live metrics." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">Service</th>
                  <th className="px-5 py-3 text-right">Calls</th>
                  <th className="px-5 py-3 text-right">Success</th>
                  <th className="px-5 py-3 text-right">Avg latency</th>
                  <th className="px-5 py-3 text-right">p95 latency</th>
                  <th className="px-5 py-3 text-right">Tokens in / out</th>
                  <th className="px-5 py-3 text-right">Cost</th>
                  <th className="px-5 py-3 text-right">Cost / call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {services.map((s) => (
                  <tr key={`${s.service}-${s.operation}`}>
                    <td className="px-5 py-3">
                      <p className="font-medium">{s.service}</p>
                      <p className="text-xs text-slate-500">{s.operation}</p>
                    </td>
                    <td className="px-5 py-3 text-right">{s.calls}</td>
                    <td className="px-5 py-3 text-right">{s.successRate == null ? '—' : `${(s.successRate * 100).toFixed(0)}%`}</td>
                    <td className="px-5 py-3 text-right">{ms(s.avgLatencyMs)}</td>
                    <td className="px-5 py-3 text-right">{ms(s.p95LatencyMs)}</td>
                    <td className="px-5 py-3 text-right">{s.inputTokens.toLocaleString()} / {s.outputTokens.toLocaleString()}</td>
                    <td className="px-5 py-3 text-right">{usd(s.costUsd)}</td>
                    <td className="px-5 py-3 text-right">{usd(s.costUsd / Math.max(1, s.calls - s.failures))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {recent.length > 0 && (
        <Card>
          <CardHeader title="Recent calls" />
          <ul className="divide-y divide-slate-100 text-sm">
            {recent.map((r) => (
              <li key={r._id} className="flex items-center gap-4 px-5 py-2.5">
                {r.success ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Succeeded" /> : <XCircle className="h-4 w-4 text-red-600" aria-label="Failed" />}
                <span className="w-44 font-medium">{r.service}</span>
                <span className="w-24 text-slate-500">{r.operation}</span>
                <span className="flex-1 truncate text-slate-500">{r.success ? r.model : r.error}</span>
                <span className="w-16 text-right tabular-nums text-slate-600">{ms(r.latencyMs)}</span>
                <span className="w-20 text-right tabular-nums text-slate-600">{usd(r.costUsd)}</span>
                <span className="w-20 text-right text-xs text-slate-400">{formatRelative(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
