import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { addUser, app, auth, registerOrg } from './helpers.js';

describe('team management', () => {
  it('lets admins add and update users', async () => {
    const { token } = await registerOrg();
    const created = await request(app)
      .post('/api/users')
      .set(auth(token))
      .send({ name: 'Eve Employee', email: 'eve@northwind.test', password: 'Password123!', role: 'employee' });
    expect(created.status).toBe(201);

    const updated = await request(app)
      .patch(`/api/users/${created.body.user._id}`)
      .set(auth(token))
      .send({ role: 'manager', department: 'Sales' });
    expect(updated.body.user).toMatchObject({ role: 'manager', department: 'Sales' });

    const list = await request(app).get('/api/users').set(auth(token));
    expect(list.body.users).toHaveLength(2);
  });

  it('forbids employees from managing users', async () => {
    const { organization } = await registerOrg();
    const { token } = await addUser(organization._id, 'employee');
    const res = await request(app)
      .post('/api/users')
      .set(auth(token))
      .send({ name: 'X', email: 'x@northwind.test', password: 'Password123!' });
    expect(res.status).toBe(403);
  });

  it('prevents admins from locking themselves out', async () => {
    const { token, user } = await registerOrg();
    const res = await request(app).patch(`/api/users/${user._id}`).set(auth(token)).send({ active: false });
    expect(res.status).toBe(400);
  });

  it('isolates organizations', async () => {
    const a = await registerOrg();
    const b = await registerOrg({ organizationName: 'Globex', email: 'boss@globex.test' });
    const res = await request(app).patch(`/api/users/${a.user._id}`).set(auth(b.token)).send({ role: 'employee' });
    expect(res.status).toBe(404);
  });
});
