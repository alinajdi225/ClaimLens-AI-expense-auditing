import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CATEGORY_LABELS, formatCompactMoney, formatMoney } from '../lib/format';

// Single-series charts: one validated hue (series slot 1), recessive grid/axes, hover tooltips.
const SERIES = 'var(--color-series-1)';
const AXIS = { fontSize: 12, fill: '#64748b' };

function ChartTooltip({ active, payload, label, currency, labelFormatter }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200">
      <p className="font-medium text-slate-900">{labelFormatter ? labelFormatter(label, row) : label}</p>
      <p className="mt-0.5 text-slate-700">{formatMoney(row.amount, currency)}</p>
      <p className="text-slate-500">
        {row.count} claim{row.count === 1 ? '' : 's'}
        {row.flagged ? ` · ${row.flagged} flagged` : ''}
      </p>
    </div>
  );
}

const monthLabel = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });

export function MonthlySpendChart({ data, currency }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke="#eef2f7" />
        <XAxis dataKey="month" tickFormatter={monthLabel} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v) => formatCompactMoney(v, currency)} tick={AXIS} axisLine={false} tickLine={false} width={56} />
        <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip currency={currency} labelFormatter={monthLabel} />} />
        <Bar dataKey="amount" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategorySpendChart({ data, currency }) {
  const rows = data.map((d) => ({ ...d, label: CATEGORY_LABELS[d.category] ?? d.category }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 38)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 64, left: 0, bottom: 0 }} barCategoryGap="30%">
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="label" tick={AXIS} axisLine={false} tickLine={false} width={120} />
        <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip currency={currency} />} />
        <Bar dataKey="amount" fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={22}>
          <LabelList dataKey="amount" position="right" formatter={(v) => formatCompactMoney(v, currency)} style={{ fontSize: 12, fill: '#334155' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
