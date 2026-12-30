import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookText, CheckCircle2, Loader2, RefreshCw, Trash2, UploadCloud, XCircle } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatRelative } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, PageLoader, Textarea } from '../components/ui';

function PolicyStatus({ policy }) {
  if (policy.status === 'processing')
    return <Badge className="bg-brand-50 text-brand-700 ring-brand-100"><Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Indexing</Badge>;
  if (policy.status === 'failed') return <Badge className="bg-red-50 text-red-700 ring-red-200"><XCircle className="h-3 w-3" aria-hidden /> Failed</Badge>;
  if (policy.active) return <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200"><CheckCircle2 className="h-3 w-3" aria-hidden /> Active</Badge>;
  return <Badge className="bg-slate-100 text-slate-600 ring-slate-200">Ready</Badge>;
}

function UploadForm() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [mode, setMode] = useState('file');

  const mutation = useMutation({
    mutationFn: async () => {
      if (mode === 'file') {
        const data = new FormData();
        data.append('title', title);
        data.append('file', file);
        return api.post('/policies', data);
      }
      return api.post('/policies', { title, text });
    },
    onSuccess: () => {
      setTitle('');
      setFile(null);
      setText('');
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });

  return (
    <Card>
      <CardHeader title="Add a policy" description="It is split into sections, embedded and indexed by the policy-auditor service." />
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
        <Field label="Title">
          <Input required minLength={3} placeholder="Travel & Expense Policy 2026" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm" role="tablist">
          {[['file', 'Upload PDF / text'], ['text', 'Paste text']].map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`flex-1 rounded-md px-3 py-1.5 font-medium ${mode === m ? 'bg-white shadow-sm' : 'text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'file' ? (
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 p-4 hover:border-brand-500">
            <UploadCloud className="h-6 w-6 text-slate-400" aria-hidden />
            <span className="text-sm text-slate-600">{file ? file.name : 'Choose a PDF, .txt or .md file (max 10 MB)'}</span>
            <input type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" className="sr-only" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        ) : (
          <Textarea rows={8} required minLength={50} placeholder="Paste your expense policy…" value={text} onChange={(e) => setText(e.target.value)} />
        )}
        <div className="flex justify-end">
          <Button type="submit" loading={mutation.isPending}>Upload and index</Button>
        </div>
      </form>
    </Card>
  );
}

export default function Policies() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['policies'],
    queryFn: async () => (await api.get('/policies')).data.policies,
    refetchInterval: (q) => (q.state.data?.some((p) => p.status === 'processing') ? 2000 : false),
  });

  const action = useMutation({
    mutationFn: ({ id, op }) => (op === 'delete' ? api.delete(`/policies/${id}`) : api.post(`/policies/${id}/${op}`)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['policies'] }),
  });

  return (
    <div>
      <PageHeader title="Expense policies" description="Claims are audited against the active policy, with citations to the exact clause." />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Policies" />
          {action.isError && <div className="px-5 pt-4"><Alert>{errorMessage(action.error)}</Alert></div>}
          {isLoading ? (
            <PageLoader />
          ) : !data.length ? (
            <EmptyState icon={BookText} title="No policy yet" description={isAdmin ? 'Upload your expense policy to enable AI audits.' : 'Your admin has not uploaded a policy yet.'} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.map((p) => (
                <li key={p._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{p.title}</p>
                      <PolicyStatus policy={p} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {p.status === 'ready' ? `${p.chunkCount} sections indexed` : p.status === 'failed' ? p.error : 'Indexing…'} · {formatRelative(p.createdAt)}
                      {p.uploadedBy && ` · by ${p.uploadedBy.name}`}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex gap-2">
                      {p.status === 'failed' && (
                        <Button size="sm" variant="secondary" onClick={() => action.mutate({ id: p._id, op: 'reindex' })}>
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Re-index
                        </Button>
                      )}
                      {p.status === 'ready' && !p.active && (
                        <Button size="sm" variant="secondary" onClick={() => action.mutate({ id: p._id, op: 'activate' })}>Make active</Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600 hover:bg-red-50"
                        aria-label={`Delete ${p.title}`}
                        onClick={() => window.confirm(`Delete "${p.title}"?`) && action.mutate({ id: p._id, op: 'delete' })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="lg:col-span-2">{isAdmin ? <UploadForm /> : null}</div>
      </div>
    </div>
  );
}
