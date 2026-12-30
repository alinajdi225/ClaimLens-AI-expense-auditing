import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FileStack, Inbox, PlusCircle, Search } from 'lucide-react';
import { api } from '../lib/api';
import { CATEGORY_LABELS, STATUS_LABELS, VERDICT_LABELS, formatDate, formatMoney } from '../lib/format';
import { Button, Card, EmptyState, Input, PageHeader, PageLoader, Select } from '../components/ui';
import { RiskMeter, SampleBadge, StatusBadge, VerdictBadge } from '../components/badges';

export default function Claims({ mode = 'mine' }) {
  const isReview = mode === 'review';
  const navigate = useNavigate();
  const [filters, setFilters] = useState({
    status: isReview ? 'pending_review' : '',
    verdict: '',
    q: '',
    sort: isReview ? 'risk' : 'newest',
    page: 1,
  });
  const set = (key) => (e) => setFilters({ ...filters, [key]: e.target.value, page: 1 });

  const params = { ...filters, scope: isReview ? 'all' : 'mine', limit: 15 };
  Object.keys(params).forEach((k) => params[k] === '' && delete params[k]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['claims', params],
    queryFn: async () => (await api.get('/claims', { params })).data,
    placeholderData: keepPreviousData,
    // Keep polling while any listed claim is still being processed by the AI services.
    refetchInterval: (q) => (q.state.data?.claims?.some((c) => c.status === 'processing') ? 3000 : false),
  });

  return (
    <div>
      <PageHeader
        title={isReview ? 'Review queue' : 'My claims'}
        description={isReview ? 'Claims across your organization, riskiest first.' : 'Everything you have submitted.'}
        actions={
          !isReview && (
            <Link to="/claims/new">
              <Button>
                <PlusCircle className="h-4 w-4" aria-hidden /> New claim
              </Button>
            </Link>
          )
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <Input className="pl-9" placeholder="Search title, merchant or purpose" value={filters.q} onChange={set('q')} aria-label="Search claims" />
          </div>
          <Select className="sm:w-40" value={filters.status} onChange={set('status')} aria-label="Status">
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          <Select className="sm:w-40" value={filters.verdict} onChange={set('verdict')} aria-label="AI verdict">
            <option value="">All verdicts</option>
            {Object.entries(VERDICT_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          <Select className="sm:w-36" value={filters.sort} onChange={set('sort')} aria-label="Sort">
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="risk">Highest risk</option>
            <option value="amount">Largest amount</option>
          </Select>
        </div>

        {isLoading ? (
          <PageLoader />
        ) : !data?.claims.length ? (
          <EmptyState
            icon={isReview ? Inbox : FileStack}
            title={isReview ? 'Nothing to review' : 'No claims yet'}
            description={isReview ? 'No claims match these filters.' : 'Upload your first receipt to get started.'}
            action={!isReview && <Link to="/claims/new"><Button>New claim</Button></Link>}
          />
        ) : (
          <div className={`overflow-x-auto ${isFetching ? 'opacity-70' : ''}`}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Claim</th>
                  {isReview && <th className="px-4 py-3">Submitted by</th>}
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">AI verdict</th>
                  <th className="px-4 py-3">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.claims.map((c) => (
                  <tr key={c._id} onClick={() => navigate(`/claims/${c._id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link to={`/claims/${c._id}`} className="font-medium text-slate-900 hover:text-brand-600" onClick={(e) => e.stopPropagation()}>
                        {c.title}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                        {c.extraction?.merchantName ?? 'Reading receipt…'}
                        {c.category && <span>· {CATEGORY_LABELS[c.category]}</span>}
                        {c.sample && <SampleBadge />}
                      </div>
                    </td>
                    {isReview && <td className="px-4 py-3 text-slate-600">{c.submittedBy?.name}</td>}
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatMoney(c.amount, c.currency)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(c.expenseDate ?? c.createdAt)}</td>
                    <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                    <td className="px-4 py-3"><VerdictBadge verdict={c.audit?.verdict} /></td>
                    <td className="px-4 py-3"><RiskMeter score={c.audit?.riskScore} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data?.pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              Page {data.page} of {data.pages} · {data.total} claims
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={data.page >= data.pages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
