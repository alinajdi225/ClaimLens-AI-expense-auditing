import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../lib/api';
import { ROLE_LABELS, formatDate } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, PageLoader, Select } from '../components/ui';

function OrgSettings() {
  const { organization, setOrganization } = useAuth();
  const [limit, setLimit] = useState(organization.autoApproveLimit ?? 0);
  const mutation = useMutation({
    mutationFn: async () => (await api.patch('/organization', { autoApproveLimit: Number(limit) })).data.organization,
    onSuccess: setOrganization,
  });
  return (
    <Card>
      <CardHeader title="Auto-approval" description="Claims the AI marks compliant at or below this amount skip manual review. 0 turns it off." />
      <form className="flex items-end gap-3 p-5" onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
        <Field label={`Limit (${organization.currency})`}>
          <Input type="number" min={0} step="1" value={limit} onChange={(e) => setLimit(e.target.value)} className="w-36" />
        </Field>
        <Button type="submit" variant="secondary" loading={mutation.isPending}>Save</Button>
        {mutation.isSuccess && <span className="pb-2 text-xs text-emerald-700">Saved</span>}
      </form>
      {mutation.isError && <div className="px-5 pb-5"><Alert>{errorMessage(mutation.error)}</Alert></div>}
    </Card>
  );
}

function InviteForm() {
  const queryClient = useQueryClient();
  const empty = { name: '', email: '', password: '', role: 'employee', department: '' };
  const [form, setForm] = useState(empty);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const mutation = useMutation({
    mutationFn: () => api.post('/users', form),
    onSuccess: () => {
      setForm(empty);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
  return (
    <Card>
      <CardHeader title="Add a team member" description="Share the temporary password with them." />
      <form className="space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
        {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
        {mutation.isSuccess && <Alert tone="success">User added.</Alert>}
        <Field label="Name"><Input required minLength={2} value={form.name} onChange={set('name')} /></Field>
        <Field label="Email"><Input type="email" required value={form.email} onChange={set('email')} /></Field>
        <Field label="Temporary password"><Input type="text" required minLength={8} value={form.password} onChange={set('password')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Role">
            <Select value={form.role} onChange={set('role')}>
              {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Department"><Input value={form.department} onChange={set('department')} /></Field>
        </div>
        <div className="flex justify-end"><Button type="submit" loading={mutation.isPending}>Add member</Button></div>
      </form>
    </Card>
  );
}

export default function Team() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const { data: users, isLoading } = useQuery({ queryKey: ['users'], queryFn: async () => (await api.get('/users')).data.users });
  const update = useMutation({
    mutationFn: ({ id, ...body }) => api.patch(`/users/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  return (
    <div>
      <PageHeader title="Team & settings" description="Manage who can submit, review and administer claims." />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Members" description="Employees submit claims. Managers also review. Admins also manage policies and the team." />
          {update.isError && <div className="px-5 pt-4"><Alert>{errorMessage(update.error)}</Alert></div>}
          {isLoading ? <PageLoader /> : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3">Member</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Joined</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u._id}>
                      <td className="px-5 py-3">
                        <p className="font-medium">{u.name}{u._id === me._id && <span className="text-slate-400"> (you)</span>}</p>
                        <p className="text-xs text-slate-500">{u.email}{u.department && ` · ${u.department}`}</p>
                      </td>
                      <td className="px-5 py-3">
                        <Select className="w-32 py-1" value={u.role} disabled={u._id === me._id} aria-label={`Role for ${u.name}`} onChange={(e) => update.mutate({ id: u._id, role: e.target.value })}>
                          {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </Select>
                      </td>
                      <td className="px-5 py-3 text-slate-600">{formatDate(u.createdAt)}</td>
                      <td className="px-5 py-3">
                        {u._id !== me._id && (
                          <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: u._id, active: !u.active })}>
                            {u.active ? 'Disable' : 'Enable'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="space-y-6 lg:col-span-2">
          <OrgSettings />
          <InviteForm />
        </div>
      </div>
    </div>
  );
}
