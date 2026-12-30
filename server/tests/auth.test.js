import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, auth, registerOrg } from './helpers.js';

describe('auth', () => {
  it('registers an organization with an admin user', async () => {
    const { res } = await registerOrg();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user).toMatchObject({ email: 'ada@northwind.test', role: 'admin' });
    expect(res.body.user.password).toBeUndefined();
    expect(res.body.organization).toMatchObject({ name: 'Northwind Labs', slug: 'northwind-labs', currency: 'USD' });
  });

  it('rejects duplicate emails', async () => {
    await registerOrg();
    const { res } = await registerOrg({ organizationName: 'Other Co' });
    expect(res.status).toBe(409);
  });

  it('validates input', async () => {
    const { res } = await registerOrg({ email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path)).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('logs in with correct credentials only', async () => {
    await registerOrg();
    const ok = await request(app).post('/api/auth/login').send({ email: 'ADA@northwind.test', password: 'Password123!' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTypeOf('string');

    const bad = await request(app).post('/api/auth/login').send({ email: 'ada@northwind.test', password: 'wrong-pass' });
    expect(bad.status).toBe(401);
  });

  it('returns the current user for a valid token', async () => {
    const { token } = await registerOrg();
    const res = await request(app).get('/api/auth/me').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('ada@northwind.test');

    const anon = await request(app).get('/api/auth/me');
    expect(anon.status).toBe(401);
    const forged = await request(app).get('/api/auth/me').set(auth('abc.def.ghi'));
    expect(forged.status).toBe(401);
  });
});
