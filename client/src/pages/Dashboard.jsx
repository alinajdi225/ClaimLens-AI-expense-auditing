import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, PlusCircle, ShieldAlert, TableProperties } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { CATEGORY_LABELS, formatMoney } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { Button, Card, CardHeader, EmptyState, PageHeader, PageLoader, Select } from '../components/ui';
import { RiskMeter, VerdictBadge } from '../components/badges';
import { CategorySpendChart, MonthlySpendChart } from '../components/charts';

function Stat({ label, value, sub }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </Card>
  );
}

function VerdictTiles({ byVerdict }) {
  const tiles = [
    { key: 'compliant', label: 'Compliant', icon: CheckCircle2, cls: 'text-emerald-600' },
    { key: 'needs_review', label: 'Needs review', icon: AlertTriangle, cls: 'text-amber-600' },
    { key: 'violation', label: 'Violation', icon: ShieldAlert, cls: 'text-red-600' },
  ];
  return (
    <div className="grid grid-cols-3 divide-x divide-slate-100">
      {tiles.map(({ key, label, icon: Icon, cls }) => (
        <div key={key} className="px-4 py-5 text-center">
          <Icon className={`mx-auto h-5 w-5 ${cls}`} aria-hidden />
          <p className="mt-2 text-2xl font-semibold tabular-nums">{byVerdict[key] ?? 0}</p>
          <p className="text-xs text-slate-500">{label}</p>
        </div>
      ))}
    </div>
  );
}

function DataTable({ rows, currency, first }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
          <th className="py-2">{first}</th>
          <th className="py-2 text-right">Amount</th>
          <th className="py-2 text-right">Claims</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="py-2">{r.label}</td>
            <td className="py-2 text-right tabular-nums">{formatMoney(r.amount, currency)}</td>
            <td className="py-2 text-right tabular-nums">{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Dashboard() {
  const { user, organization, isReviewer } = useAuth();
  const [days, setDays] = useState(90);
  const [tableView, setTableView] = useState(false);
  const currency = organization?.currency ?? 'USD';

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'summary', days],
    queryFn: async () => (await api.get('/analytics/summary', { params: { days } })).data,
  });

  if (isLoading) return <PageLoader />;
  const { totals, byStatus, byVerdict, byCategory, byMonth, topRisk } = data;
  const pending = (byStatus.pending_review ?? 0) + (byStatus.needs_info ?? 0);

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${user.name.split(' ')[0]}`}
        description={isReviewer ? `Spend and compliance across ${organization.name}.` : 'Your expense claims at a glance.'}
        actions={
          <>
            <Select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range" className="w-36">
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 12 months</option>
            </Select>
            <Link to="/claims/new">
              <Button>
                <PlusCircle className="h-4 w-4" aria-hidden /> New claim
              </Button>
            </Link>
          </>
        }
      />

      {totals.count === 0 ? (
        <Card>
          <EmptyState
            icon={PlusCircle}
            title="No claims in this period"
            description="Submit a receipt and ClaimLens will read it and check it against your policy."
            action={<Link to="/claims/new"><Button>Submit a claim</Button></Link>}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Total claimed" value={formatMoney(totals.amount, currency)} sub={`${totals.count} claims`} />
            <Stat label="Approved" value={formatMoney(totals.approvedAmount, currency)} sub={`${byStatus.approved ?? 0} claims · ${totals.autoApproved} auto-approved`} />
            <Stat label="Awaiting action" value={pending} sub="pending review or needs info" />
            <Stat label="Average risk" value={totals.avgRisk != null ? Math.round(totals.avgRisk) : '—'} sub="AI risk score, 0–100" />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Spend by month"
                description="Claimed amount; hover a bar for claim and flag counts"
                action={
                  <Button variant="ghost" size="sm" onClick={() => setTableView((v) => !v)} aria-pressed={tableView}>
                    <TableProperties className="h-3.5 w-3.5" aria-hidden /> {tableView ? 'Chart' : 'Table'}
                  </Button>
                }
              />
              <div className="p-4">
                {tableView ? (
                  <DataTable currency={currency} first="Month" rows={byMonth.map((m) => ({ key: m.month, label: m.month, ...m }))} />
                ) : (
                  <MonthlySpendChart data={byMonth} currency={currency} />
                )}
              </div>
            </Card>
            <Card>
              <CardHeader title="AI audit verdicts" description="All claims in the period" />
              <VerdictTiles byVerdict={byVerdict} />
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Spend by category" />
              <div className="p-4">
                {tableView ? (
                  <DataTable currency={currency} first="Category" rows={byCategory.map((c) => ({ key: c.category, label: CATEGORY_LABELS[c.category], ...c }))} />
                ) : (
                  <CategorySpendChart data={byCategory} currency={currency} />
                )}
              </div>
            </Card>
            <Card>
              <CardHeader
                title={isReviewer ? 'Riskiest open claims' : 'Your open claims by risk'}
                action={isReviewer && <Link to="/review" className="text-xs font-medium text-brand-600 hover:underline">Review queue →</Link>}
              />
              {topRisk.length ? (
                <ul className="divide-y divide-slate-100">
                  {topRisk.map((c) => (
                    <li key={c._id}>
                      <Link to={`/claims/${c._id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{c.title}</p>
                          <p className="text-xs text-slate-500">{formatMoney(c.amount, c.currency)}</p>
                        </div>
                        <VerdictBadge verdict={c.audit?.verdict} />
                        <RiskMeter score={c.audit?.riskScore} compact />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-8 text-center text-sm text-slate-500">No open claims. Nice.</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
