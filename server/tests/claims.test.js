import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/services/aiClient.js', () => ({
  AiServiceError: class extends Error {},
  aiClient: {
    extractReceipt: vi.fn(),
    auditClaim: vi.fn(),
    indexPolicy: vi.fn(),
    deletePolicy: vi.fn(),
    health: vi.fn(async () => ({})),
  },
}));

// Run the pipeline explicitly in tests instead of in the background.
vi.mock('../src/services/claimPipeline.js', async (importOriginal) => ({
  ...(await importOriginal()),
  processClaimInBackground: vi.fn(),
}));

const { aiClient } = await import('../src/services/aiClient.js');
const { processClaim } = await import('../src/services/claimPipeline.js');
const { Claim, Organization, Policy } = await import('../src/models/index.js');
const { PNG, addUser, app, auditResponse, auth, extractionResponse, registerOrg } = await import('./helpers.js');

async function setup() {
  const admin = await registerOrg();
  const orgId = admin.organization._id;
  const employee = await addUser(orgId, 'employee', 'eve@northwind.test');
  const manager = await addUser(orgId, 'manager', 'max@northwind.test');
  return { admin, orgId, employee, manager };
}

async function submitClaim(token, fields = {}) {
  let req = request(app).post('/api/claims').set(auth(token)).attach('receipt', PNG, 'receipt.png');
  for (const [k, v] of Object.entries({ title: 'Client dinner', attendees: 2, ...fields })) req = req.field(k, String(v));
  return req;
}

async function activePolicy(orgId) {
  return Policy.create({ organization: orgId, title: 'Policy', sourceType: 'text', status: 'ready', active: true });
}

beforeEach(() => {
  vi.clearAllMocks();
  aiClient.extractReceipt.mockResolvedValue(extractionResponse());
  aiClient.auditClaim.mockResolvedValue(auditResponse());
});

describe('claim submission and AI pipeline', () => {
  it('creates a claim with the receipt stored and processing status', async () => {
    const { employee } = await setup();
    const res = await submitClaim(employee.token, { businessPurpose: 'Renewal dinner' });
    expect(res.status).toBe(201);
    expect(res.body.claim).toMatchObject({ title: 'Client dinner', status: 'processing', attendees: 2 });
    expect(res.body.claim.receipt).toMatchObject({ fileName: 'receipt.png', mimeType: 'image/png' });

    const file = await request(app).get(`/api/claims/${res.body.claim._id}/receipt`).set(auth(employee.token));
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
  });

  it('requires a receipt and rejects unsupported files', async () => {
    const { employee } = await setup();
    const none = await request(app).post('/api/claims').set(auth(employee.token)).field('title', 'No receipt');
    expect(none.status).toBe(400);

    const html = await request(app)
      .post('/api/claims')
      .set(auth(employee.token))
      .attach('receipt', Buffer.from('<html></html>'), { filename: 'x.html', contentType: 'text/html' })
      .field('title', 'Bad file');
    expect(html.status).toBe(400);
  });

  it('extracts, audits and routes to review', async () => {
    const { employee, orgId } = await setup();
    const policy = await activePolicy(orgId);
    const { body } = await submitClaim(employee.token);

    const claim = await processClaim(body.claim._id);
    expect(claim.status).toBe('pending_review');
    expect(claim.extraction.merchantName).toBe('Blue Door Bistro');
    // Fields are pre-filled from the receipt.
    expect(claim.amount).toBe(240);
    expect(claim.category).toBe('meals');
    expect(claim.audit.verdict).toBe('violation');
    expect(claim.audit.policy.toString()).toBe(policy._id.toString());
    expect(claim.audit.findings[0].citations[0].section).toBe('4.2 Client and team meals');
    expect(claim.pipeline.extraction.status).toBe('done');
    expect(claim.pipeline.audit.status).toBe('done');

    const auditPayload = aiClient.auditClaim.mock.calls[0][0].claim;
    expect(auditPayload).toMatchObject({ title: 'Client dinner', attendees: 2, claimed_amount: 240 });
    expect(auditPayload.receipt.merchant_name).toBe('Blue Door Bistro');
  });

  it('falls back to manual review when extraction fails', async () => {
    const { employee } = await setup();
    aiClient.extractReceipt.mockRejectedValue(new Error('receipt-extractor: unreachable'));
    const { body } = await submitClaim(employee.token);

    const claim = await processClaim(body.claim._id);
    expect(claim.status).toBe('pending_review');
    expect(claim.pipeline.extraction).toMatchObject({ status: 'failed' });
    expect(claim.pipeline.audit.status).toBe('skipped');
    expect(aiClient.auditClaim).not.toHaveBeenCalled();
  });

  it('keeps rule-based checks when the audit service fails', async () => {
    const { employee, orgId } = await setup();
    await activePolicy(orgId);
    aiClient.auditClaim.mockRejectedValue(new Error('policy-auditor: timed out'));
    const { body } = await submitClaim(employee.token, { amount: 300 });

    const claim = await processClaim(body.claim._id);
    expect(claim.pipeline.audit.status).toBe('failed');
    expect(claim.audit.verdict).toBe('needs_review');
    expect(claim.audit.findings.map((f) => f.rule)).toContain('Claimed amount differs from receipt');
  });

  it('audits with rules only when there is no active policy', async () => {
    const { employee } = await setup();
    const { body } = await submitClaim(employee.token);
    const claim = await processClaim(body.claim._id);
    expect(aiClient.auditClaim).not.toHaveBeenCalled();
    expect(claim.pipeline.audit.status).toBe('skipped');
    expect(claim.audit.verdict).toBe('needs_review');
  });

  it('flags duplicate submissions as violations even if the AI says compliant', async () => {
    const { employee, orgId } = await setup();
    await activePolicy(orgId);
    aiClient.auditClaim.mockResolvedValue(auditResponse({ verdict: 'compliant', risk_score: 5, findings: [] }));

    const first = await submitClaim(employee.token);
    await processClaim(first.body.claim._id);
    const second = await submitClaim(employee.token, { title: 'Same dinner again' });
    const claim = await processClaim(second.body.claim._id);

    expect(claim.audit.verdict).toBe('violation');
    expect(claim.audit.riskScore).toBeGreaterThanOrEqual(70);
    expect(claim.audit.findings[0]).toMatchObject({ rule: 'Possible duplicate submission', source: 'system' });
  });

  it('auto-approves small compliant claims when enabled', async () => {
    const { employee, orgId } = await setup();
    await activePolicy(orgId);
    await Organization.updateOne({ _id: orgId }, { autoApproveLimit: 300 });
    aiClient.auditClaim.mockResolvedValue(auditResponse({ verdict: 'compliant', risk_score: 4, findings: [] }));

    const { body } = await submitClaim(employee.token);
    const claim = await processClaim(body.claim._id);
    expect(claim.status).toBe('approved');
    expect(claim.review.autoApproved).toBe(true);
  });
});

describe('claim access and review', () => {
  async function reviewableClaim() {
    const ctx = await setup();
    const { body } = await submitClaim(ctx.employee.token);
    await processClaim(body.claim._id);
    return { ...ctx, claimId: body.claim._id };
  }

  it('shows employees only their own claims', async () => {
    const { employee, manager, orgId } = await reviewableClaim();
    const other = await addUser(orgId, 'employee');

    const mine = await request(app).get('/api/claims').set(auth(employee.token));
    expect(mine.body.total).toBe(1);
    const theirs = await request(app).get('/api/claims').set(auth(other.token));
    expect(theirs.body.total).toBe(0);
    const all = await request(app).get('/api/claims?scope=all').set(auth(manager.token));
    expect(all.body.total).toBe(1);
  });

  it('hides claims from other employees and other organizations', async () => {
    const { claimId, orgId } = await reviewableClaim();
    const colleague = await addUser(orgId, 'employee');
    const outsider = await registerOrg({ organizationName: 'Globex', email: 'boss@globex.test' });

    expect((await request(app).get(`/api/claims/${claimId}`).set(auth(colleague.token))).status).toBe(404);
    expect((await request(app).get(`/api/claims/${claimId}`).set(auth(outsider.token))).status).toBe(404);
  });

  it('lets managers approve, with a note required to reject', async () => {
    const { claimId, manager } = await reviewableClaim();

    const noNote = await request(app)
      .post(`/api/claims/${claimId}/review`)
      .set(auth(manager.token))
      .send({ decision: 'rejected' });
    expect(noNote.status).toBe(400);

    const approved = await request(app)
      .post(`/api/claims/${claimId}/review`)
      .set(auth(manager.token))
      .send({ decision: 'approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.claim.status).toBe('approved');
    expect(approved.body.claim.review.reviewer.email).toBe('max@northwind.test');

    const again = await request(app)
      .post(`/api/claims/${claimId}/review`)
      .set(auth(manager.token))
      .send({ decision: 'rejected', note: 'Changed my mind' });
    expect(again.status).toBe(400);
  });

  it('stops employees reviewing claims and managers reviewing their own', async () => {
    const { claimId, employee, manager } = await reviewableClaim();
    const byEmployee = await request(app)
      .post(`/api/claims/${claimId}/review`)
      .set(auth(employee.token))
      .send({ decision: 'approved' });
    expect(byEmployee.status).toBe(403);

    const own = await submitClaim(manager.token);
    await processClaim(own.body.claim._id);
    const selfReview = await request(app)
      .post(`/api/claims/${own.body.claim._id}/review`)
      .set(auth(manager.token))
      .send({ decision: 'approved' });
    expect(selfReview.status).toBe(403);
  });

  it('lets the submitter fix a claim after "needs info", which re-audits it', async () => {
    const { claimId, employee, manager, orgId } = await reviewableClaim();
    await activePolicy(orgId);
    await request(app)
      .post(`/api/claims/${claimId}/review`)
      .set(auth(manager.token))
      .send({ decision: 'needs_info', note: 'Who attended?' });

    aiClient.auditClaim.mockResolvedValue(auditResponse({ verdict: 'compliant', risk_score: 8, findings: [] }));
    const res = await request(app)
      .patch(`/api/claims/${claimId}`)
      .set(auth(employee.token))
      .send({ attendees: 3, businessPurpose: 'Dinner with 2 Acme buyers' });

    expect(res.status).toBe(200);
    expect(res.body.claim.status).toBe('pending_review');
    expect(res.body.claim.attendees).toBe(3);
    expect(res.body.claim.audit.verdict).toBe('compliant');
    expect(aiClient.auditClaim).toHaveBeenCalledTimes(1);
  });

  it('filters by verdict and searches by merchant', async () => {
    const { manager, orgId } = await reviewableClaim();
    await activePolicy(orgId);
    const c = await Claim.findOne();
    await processClaim(c._id);

    const flagged = await request(app).get('/api/claims?scope=all&verdict=violation').set(auth(manager.token));
    expect(flagged.body.total).toBe(1);
    const search = await request(app).get('/api/claims?scope=all&q=blue door').set(auth(manager.token));
    expect(search.body.total).toBe(1);
    const none = await request(app).get('/api/claims?scope=all&q=nothing-matches').set(auth(manager.token));
    expect(none.body.total).toBe(0);
  });

  it('lets the owner delete an open claim', async () => {
    const { claimId, employee } = await reviewableClaim();
    const res = await request(app).delete(`/api/claims/${claimId}`).set(auth(employee.token));
    expect(res.status).toBe(204);
    expect(await Claim.countDocuments()).toBe(0);
  });
});
