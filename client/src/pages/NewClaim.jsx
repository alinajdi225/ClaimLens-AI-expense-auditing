import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { FileText, Sparkles, UploadCloud, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { CATEGORY_LABELS } from '../lib/format';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui';

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const MAX_MB = 5;

export default function NewClaim() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const [form, setForm] = useState({ title: '', businessPurpose: '', attendees: 1, amount: '', category: '', expenseDate: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const pickFile = useCallback((f) => {
    setFileError('');
    if (!f) return;
    if (!ACCEPT.includes(f.type)) return setFileError('Upload a JPG, PNG, WebP, GIF or PDF.');
    if (f.size > MAX_MB * 1024 * 1024) return setFileError(`The file must be under ${MAX_MB} MB.`);
    setFile(f);
    setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
  }, []);

  const mutation = useMutation({
    mutationFn: async () => {
      const data = new FormData();
      data.append('receipt', file);
      Object.entries(form).forEach(([k, v]) => v !== '' && data.append(k, v));
      return (await api.post('/claims', data)).data.claim;
    },
    onSuccess: (claim) => {
      queryClient.invalidateQueries({ queryKey: ['claims'] });
      navigate(`/claims/${claim._id}`);
    },
  });

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="New expense claim" description="Upload the receipt. The AI fills in the details and checks it against your policy." />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!file) return setFileError('A receipt is required.');
          mutation.mutate();
        }}
        className="grid gap-6 lg:grid-cols-5"
      >
        <Card className="p-5 lg:col-span-2">
          <p className="mb-3 text-sm font-medium text-slate-700">Receipt</p>
          {file ? (
            <div className="relative">
              {preview ? (
                <img src={preview} alt="Receipt preview" className="max-h-80 w-full rounded-lg border border-slate-200 object-contain" />
              ) : (
                <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600">
                  <FileText className="mb-2 h-8 w-8 text-slate-400" aria-hidden /> {file.name}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setPreview(null);
                }}
                className="absolute right-2 top-2 rounded-full bg-white p-1 shadow ring-1 ring-slate-200"
                aria-label="Remove file"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={clsx(
                'flex h-64 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed text-center transition',
                dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-500 hover:bg-slate-50',
              )}
            >
              <UploadCloud className="mb-3 h-8 w-8 text-slate-400" aria-hidden />
              <span className="text-sm font-medium text-slate-700">Drop a receipt or click to upload</span>
              <span className="mt-1 text-xs text-slate-500">JPG, PNG, WebP or PDF up to {MAX_MB} MB</span>
              <input type="file" accept={ACCEPT.join(',')} className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
            </label>
          )}
          {fileError && <p className="mt-2 text-xs text-red-600">{fileError}</p>}
        </Card>

        <Card className="space-y-4 p-5 lg:col-span-3">
          {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
          <Field label="Title" htmlFor="title">
            <Input id="title" required minLength={3} maxLength={160} placeholder="e.g. Client dinner with Acme" value={form.title} onChange={set('title')} />
          </Field>
          <Field label="Business purpose" htmlFor="purpose" hint="Who was it for and why? The policy audit uses this.">
            <Textarea id="purpose" rows={3} maxLength={1000} value={form.businessPurpose} onChange={set('businessPurpose')} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Attendees" htmlFor="attendees" hint="Including you">
              <Input id="attendees" type="number" min={1} max={200} value={form.attendees} onChange={set('attendees')} />
            </Field>
            <Field label="Category" htmlFor="category">
              <Select id="category" value={form.category} onChange={set('category')}>
                <option value="">Detect from receipt</option>
                {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Amount" htmlFor="amount">
              <Input id="amount" type="number" step="0.01" min={0} placeholder="From receipt" value={form.amount} onChange={set('amount')} />
            </Field>
            <Field label="Expense date" htmlFor="date">
              <Input id="date" type="date" value={form.expenseDate} onChange={set('expenseDate')} />
            </Field>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Sparkles className="h-3.5 w-3.5 text-brand-500" aria-hidden /> Leave amount, date and category empty to use the AI-extracted values.
            </p>
            <Button type="submit" loading={mutation.isPending}>
              Submit claim
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
