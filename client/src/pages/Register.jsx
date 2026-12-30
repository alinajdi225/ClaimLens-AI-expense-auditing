import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout from './AuthLayout';
import { Alert, Button, Field, Input, Select } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'SAR', 'LBP', 'INR', 'JPY'];

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ organizationName: '', currency: 'USD', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await register(form);
      navigate('/policies', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not create the organization'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <h1 className="text-2xl font-semibold tracking-tight">Create your organization</h1>
      <p className="mt-1 text-sm text-slate-500">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-brand-600 hover:underline">
          Sign in
        </Link>
      </p>
      <form className="mt-8 space-y-4" onSubmit={onSubmit}>
        {error && <Alert>{error}</Alert>}
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <Field label="Organization" htmlFor="org">
              <Input id="org" required minLength={2} value={form.organizationName} onChange={set('organizationName')} />
            </Field>
          </div>
          <Field label="Currency" htmlFor="currency">
            <Select id="currency" value={form.currency} onChange={set('currency')}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Your name" htmlFor="name">
          <Input id="name" required minLength={2} autoComplete="name" value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Work email" htmlFor="email">
          <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters">
          <Input id="password" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Create organization
        </Button>
        <p className="text-xs text-slate-500">You will be the organization admin and can invite your team afterwards.</p>
      </form>
    </AuthLayout>
  );
}
