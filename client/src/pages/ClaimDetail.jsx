import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, HelpCircle, Pencil, RefreshCw, Sparkles, Trash2, XCircle } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { CATEGORY_LABELS, formatDate, formatMoney, formatRelative } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Card, CardHeader, Field, Input, PageLoader, Select, Textarea } from '../components/ui';
import { RiskMeter, SampleBadge, StatusBadge, VerdictBadge } from '../components/badges';
import ReceiptPreview from '../components/ReceiptPreview';
import PipelineStatus from '../components/PipelineStatus';
import FindingList from '../components/FindingList';

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{children ?? '—'}</dd>
    </div>
  );
}

function ExtractionCard({ claim }) {
  const x = claim.extraction;
  if (!x) return null;
  const cur = x.currency ?? claim.currency;
  return (
    <Card>
      <CardHeader
        title="Extracted from receipt"
        description={x.confidence != null ? `Confidence ${(x.confidence * 100).toFixed(0)}%` : undefined}
        action={<Sparkles className="h-4 w-4 text-brand-500" aria-hidden />}
      />
      <div className="px-5 py-3">
        {x.isReceipt === false && <Alert tone="warning">This file does not look like a receipt.</Alert>}
        <dl className="divide-y divide-slate-100">
          <Row label="Merchant">{x.merchantName}</Row>
          <Row label="Date">{x.transactionDate && formatDate(x.transactionDate)}</Row>
          <Row label="Subtotal">{x.subtotal != null && formatMoney(x.subtotal, cur)}</Row>
          <Row label="Tax">{x.tax != null && formatMoney(x.tax, cur)}</Row>
          {x.tip != null && <Row label="Tip">{formatMoney(x.tip, cur)}</Row>}
          <Row label="Total">{x.total != null && formatMoney(x.total, cur)}</Row>
          <Row label="Payment">{x.paymentMethod}</Row>
        </dl>
        {x.lineItems?.length > 0 && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Line items</p>
            <ul className="space-y-1 text-sm">
              {x.lineItems.map((li, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span className="text-slate-700">
                    {li.quantity && li.quantity !== 1 ? `${li.quantity} × ` : ''}
                    {li.description}
                  </span>
                  <span className="tabular-nums text-slate-900">{li.amount != null ? li.amount.toFixed(2) : '—'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {x.warnings?.length > 0 && (
          <ul className="mt-3 space-y-1">
            {x.warnings.map((w) => (
              <li key={w} className="text-xs text-amber-700">⚠ {w}</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function ReviewPanel({ claim }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const mutation = useMutation({
    mutationFn: async (decision) => (await api.post(`/claims/${claim._id}/review`, { decision, note })).data.claim,
    onSuccess: (updated) => {
      queryClient.setQueryData(['claim', claim._id], updated);
      queryClient.invalidateQueries({ queryKey: ['claims'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  return (
    <Card>
      <CardHeader title="Your decision" description="Rejecting or asking for info needs a note to the employee." />
      <div className="space-y-3 p-5">
        {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
        <Textarea rows={3} placeholder="Note to the employee (optional for approvals)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Review note" />
        <div className="flex flex-wrap gap-2">
          <Button variant="success" loading={mutation.isPending && mutation.variables === 'approved'} disabled={mutation.isPending} onClick={() => mutation.mutate('approved')}>
            <CheckCircle2 className="h-4 w-4" aria-hidden /> Approve
          </Button>
          <Button variant="secondary" loading={mutation.isPending && mutation.variables === 'needs_info'} disabled={mutation.isPending} onClick={() => mutation.mutate('needs_info')}>
            <HelpCircle className="h-4 w-4" aria-hidden /> Ask for info
          </Button>
          <Button variant="danger" loading={mutation.isPending && mutation.variables === 'rejected'} disabled={mutation.isPending} onClick={() => mutation.mutate('rejected')}>
            <XCircle className="h-4 w-4" aria-hidden /> Reject
          </Button>
        </div>
      </div>
    </Card>
  );
}

function EditPanel({ claim, onDone }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    title: claim.title,
    businessPurpose: claim.businessPurpose ?? '',
    attendees: claim.attendees ?? 1,
    amount: claim.amount ?? '',
    category: claim.category ?? '',
    expenseDate: claim.expenseDate ?? '',
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const mutation = useMutation({
    mutationFn: async () => {
      const body = { ...form, attendees: Number(form.attendees) };
      body.amount = form.amount === '' ? undefined : Number(form.amount);
      return (await api.patch(`/claims/${claim._id}`, body)).data.claim;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['claim', claim._id], updated);
      queryClient.invalidateQueries({ queryKey: ['claims'] });
      onDone();
    },
  });

  return (
    <Card>
      <CardHeader title="Edit claim" description="Saving re-runs the policy audit." />
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
        <Field label="Title"><Input required minLength={3} value={form.title} onChange={set('title')} /></Field>
        <Field label="Business purpose"><Textarea rows={3} value={form.businessPurpose} onChange={set('businessPurpose')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Attendees"><Input type="number" min={1} value={form.attendees} onChange={set('attendees')} /></Field>
          <Field label="Amount"><Input type="number" step="0.01" min={0} value={form.amount} onChange={set('amount')} /></Field>
          <Field label="Category">
            <Select value={form.category} onChange={set('category')}>
              <option value="">—</option>
              {Object.entries(CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Expense date"><Input type="date" value={form.expenseDate} onChange={set('expenseDate')} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          <Button type="submit" loading={mutation.isPending}>Save and re-audit</Button>
        </div>
      </form>
    </Card>
  );
}

export default function ClaimDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isReviewer } = useAuth();
  const [editing, setEditing] = useState(false);

  const { data: claim, isLoading, error } = useQuery({
    queryKey: ['claim', id],
    queryFn: async () => (await api.get(`/claims/${id}`)).data.claim,
    refetchInterval: (q) => (q.state.data?.status === 'processing' ? 2000 : false),
  });

  const reprocess = useMutation({
    mutationFn: async () => (await api.post(`/claims/${id}/reprocess`)).data.claim,
    onSuccess: (c) => queryClient.setQueryData(['claim', id], c),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/claims/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['claims'] });
      navigate('/claims');
    },
  });

  if (isLoading) return <PageLoader />;
  if (error) return <Alert>{errorMessage(error, 'Claim not found')}</Alert>;

  const isOwner = claim.submittedBy?._id === user._id;
  const open = ['pending_review', 'needs_info'].includes(claim.status);
  const canReview = isReviewer && !isOwner && open;
  const canEdit = isOwner && open;
  const aiFailed = ['failed'].includes(claim.pipeline?.extraction?.status) || claim.pipeline?.audit?.status === 'failed';

  return (
    <div>
      <Link to={isReviewer && !isOwner ? '/review' : '/claims'} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{claim.title}</h1>
            <StatusBadge status={claim.status} />
            {claim.sample && <SampleBadge />}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {claim.submittedBy?.name} · submitted {formatRelative(claim.createdAt)} · {claim.attendees} attendee{claim.attendees > 1 ? 's' : ''}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-3xl font-semibold tabular-nums">{formatMoney(claim.amount, claim.currency)}</p>
          <p className="text-sm text-slate-500">
            {claim.category ? CATEGORY_LABELS[claim.category] : 'Uncategorised'} · {formatDate(claim.expenseDate)}
          </p>
        </div>
      </div>

      {claim.review?.decision && (
        <div className="mb-6">
          <Alert tone={claim.status === 'approved' ? 'success' : claim.status === 'rejected' ? 'error' : 'warning'}>
            <strong className="font-semibold">
              {claim.review.autoApproved ? 'Auto-approved' : `${claim.status === 'needs_info' ? 'More info requested' : claim.status === 'approved' ? 'Approved' : 'Rejected'} by ${claim.review.reviewer?.name ?? 'reviewer'}`}
            </strong>
            {claim.review.reviewedAt && <span className="text-xs opacity-80"> · {formatRelative(claim.review.reviewedAt)}</span>}
            {claim.review.note && <p className="mt-1">{claim.review.note}</p>}
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-4">
            <ReceiptPreview claimId={claim._id} mimeType={claim.receipt.mimeType} fileName={claim.receipt.fileName} />
          </Card>
          <ExtractionCard claim={claim} />
        </div>

        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader
              title="AI pipeline"
              action={
                (isOwner || isReviewer) && open && !claim.sample && (
                  <Button variant="ghost" size="sm" loading={reprocess.isPending} onClick={() => reprocess.mutate()}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Re-run AI
                  </Button>
                )
              }
            />
            <div className="p-5">
              <PipelineStatus pipeline={claim.pipeline} />
              {aiFailed && (
                <p className="mt-3 text-xs text-slate-500">An AI step failed, so this claim was routed to manual review. You can re-run it.</p>
              )}
              {reprocess.isError && <div className="mt-3"><Alert>{errorMessage(reprocess.error)}</Alert></div>}
            </div>
          </Card>

          {claim.audit && (
            <Card>
              <CardHeader title="Policy audit" description={claim.audit.summary} action={<VerdictBadge verdict={claim.audit.verdict} />} />
              <div className="space-y-5 p-5">
                <div>
                  <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">Risk score</p>
                  <RiskMeter score={claim.audit.riskScore} />
                </div>
                <FindingList findings={claim.audit.findings} />
              </div>
            </Card>
          )}

          {claim.businessPurpose && (
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Business purpose</p>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{claim.businessPurpose}</p>
            </Card>
          )}

          {canReview && <ReviewPanel claim={claim} />}
          {canEdit && (editing ? (
            <EditPanel claim={claim} onDone={() => setEditing(false)} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" aria-hidden /> Edit claim
              </Button>
              <Button
                variant="ghost"
                className="text-red-600 hover:bg-red-50"
                loading={remove.isPending}
                onClick={() => window.confirm('Delete this claim and its receipt?') && remove.mutate()}
              >
                <Trash2 className="h-4 w-4" aria-hidden /> Delete
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
