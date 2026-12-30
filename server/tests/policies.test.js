import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/services/aiClient.js', () => ({
  AiServiceError: class extends Error {},
  aiClient: {
    extractReceipt: vi.fn(),
    auditClaim: vi.fn(),
    indexPolicy: vi.fn(),
    deletePolicy: vi.fn(async () => ({ deleted: true })),
    health: vi.fn(async () => ({ 'receipt-extractor': 'ok', 'policy-auditor': 'ok' })),
  },
}));

const { aiClient } = await import('../src/services/aiClient.js');
const { Policy, AiUsage } = await import('../src/models/index.js');
const { addUser, app, auth, registerOrg } = await import('./helpers.js');

const waitFor = async (fn, timeout = 3000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('condition not met in time');
};

beforeEach(() => {
  vi.clearAllMocks();
  aiClient.indexPolicy.mockResolvedValue({ chunk_count: 16, characters: 5400 });
});

describe('policies', () => {
  it('indexes a pasted policy and activates the first one', async () => {
    const { token } = await registerOrg();
    const res = await request(app)
      .post('/api/policies')
      .set(auth(token))
      .send({ title: 'Expense Policy 2026', text: '# Meals\nClient meals up to 90 USD per person.' });
    expect(res.status).toBe(201);
    expect(res.body.policy.status).toBe('processing');

    const policy = await waitFor(async () => {
      const p = await Policy.findById(res.body.policy._id);
      return p.status === 'ready' ? p : null;
    });
    expect(policy).toMatchObject({ chunkCount: 16, active: true });
    expect(aiClient.indexPolicy.mock.calls[0][0].mimeType).toBe('text/plain');
  });

  it('uploads a PDF file', async () => {
    const { token } = await registerOrg();
    const res = await request(app)
      .post('/api/policies')
      .set(auth(token))
      .field('title', 'PDF policy')
      .attach('file', Buffer.from('%PDF-1.4 fake'), { filename: 'policy.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(201);
    expect(res.body.policy).toMatchObject({ sourceType: 'pdf', fileName: 'policy.pdf' });
  });

  it('marks the policy failed when indexing fails', async () => {
    const { token } = await registerOrg();
    aiClient.indexPolicy.mockRejectedValue(new Error('policy-auditor: document has no text'));
    const res = await request(app).post('/api/policies').set(auth(token)).send({ title: 'Bad', text: 'x' });
    const policy = await waitFor(async () => {
      const p = await Policy.findById(res.body.policy._id);
      return p.status === 'failed' ? p : null;
    });
    expect(policy.error).toContain('no text');
    expect(policy.active).toBe(false);
  });

  it('re-indexes a failed policy from the stored document', async () => {
    const { token } = await registerOrg();
    aiClient.indexPolicy.mockRejectedValueOnce(new Error('policy-auditor: unreachable'));
    const res = await request(app).post('/api/policies').set(auth(token)).send({ title: 'Retry me', text: '# Meals\nUp to 90 USD.' });
    await waitFor(async () => (await Policy.findById(res.body.policy._id)).status === 'failed');

    const retry = await request(app).post(`/api/policies/${res.body.policy._id}/reindex`).set(auth(token));
    expect(retry.status).toBe(202);
    const policy = await waitFor(async () => {
      const p = await Policy.findById(res.body.policy._id);
      return p.status === 'ready' ? p : null;
    });
    expect(policy.active).toBe(true);
    expect(aiClient.indexPolicy.mock.calls[1][0].buffer.toString()).toContain('Up to 90 USD.');
  });

  it('switches the active policy', async () => {
    const { token, organization } = await registerOrg();
    const a = await Policy.create({ organization: organization._id, title: 'A', sourceType: 'text', status: 'ready', active: true });
    const b = await Policy.create({ organization: organization._id, title: 'B', sourceType: 'text', status: 'ready' });

    const res = await request(app).post(`/api/policies/${b._id}/activate`).set(auth(token));
    expect(res.body.policy.active).toBe(true);
    expect((await Policy.findById(a._id)).active).toBe(false);
  });

  it('only admins can upload; everyone can read', async () => {
    const { organization } = await registerOrg();
    const employee = await addUser(organization._id, 'employee');
    const upload = await request(app).post('/api/policies').set(auth(employee.token)).send({ title: 'Mine', text: 'x' });
    expect(upload.status).toBe(403);
    const list = await request(app).get('/api/policies').set(auth(employee.token));
    expect(list.status).toBe(200);
  });

  it('deletes a policy from the auditor too', async () => {
    const { token, organization } = await registerOrg();
    const p = await Policy.create({ organization: organization._id, title: 'A', sourceType: 'text', status: 'ready' });
    const res = await request(app).delete(`/api/policies/${p._id}`).set(auth(token));
    expect(res.status).toBe(204);
    expect(aiClient.deletePolicy).toHaveBeenCalledWith({ policyId: p._id });
  });
});

describe('analytics', () => {
  it('summarises AI usage for admins', async () => {
    const { token, organization } = await registerOrg();
    await AiUsage.create([
      { organization: organization._id, service: 'receipt-extractor', operation: 'extract', success: true, inputTokens: 1000, outputTokens: 200, costUsd: 0.01, latencyMs: 2000 },
      { organization: organization._id, service: 'receipt-extractor', operation: 'extract', success: false, latencyMs: 90000, error: 'timed out' },
      { organization: organization._id, service: 'policy-auditor', operation: 'audit', success: true, inputTokens: 3000, outputTokens: 400, costUsd: 0.02, latencyMs: 4000 },
    ]);

    const res = await request(app).get('/api/analytics/ai-usage').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({ calls: 3, failures: 1, tokens: 4600 });
    expect(res.body.totals.costUsd).toBeCloseTo(0.03);
    const extractor = res.body.services.find((s) => s.service === 'receipt-extractor');
    expect(extractor).toMatchObject({ calls: 2, failures: 1, successRate: 0.5, avgLatencyMs: 2000 });
    expect(res.body.health['policy-auditor']).toBe('ok');
  });

  it('returns an empty claims summary for a new organization', async () => {
    const { token } = await registerOrg();
    const res = await request(app).get('/api/analytics/summary').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.totals.count).toBe(0);
    expect(res.body.byMonth).toEqual([]);
  });

  it('keeps AI usage admin-only', async () => {
    const { organization } = await registerOrg();
    const manager = await addUser(organization._id, 'manager');
    const res = await request(app).get('/api/analytics/ai-usage').set(auth(manager.token));
    expect(res.status).toBe(403);
  });
});
