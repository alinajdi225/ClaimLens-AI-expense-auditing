import request from 'supertest';
import { createApp } from '../src/app.js';
import { User } from '../src/models/index.js';
import { signToken } from '../src/utils/jwt.js';

export const app = createApp();

// 1x1 PNG
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

export async function registerOrg(overrides = {}) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      organizationName: 'Northwind Labs',
      name: 'Ada Admin',
      email: 'ada@northwind.test',
      password: 'Password123!',
      ...overrides,
    });
  return { token: res.body.token, user: res.body.user, organization: res.body.organization, res };
}

export async function addUser(orgId, role, email) {
  const user = await User.create({
    organization: orgId,
    name: `${role} user`,
    email: email ?? `${role}-${Math.random().toString(36).slice(2, 8)}@northwind.test`,
    password: 'Password123!',
    role,
  });
  return { user, token: signToken(user) };
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

export const extractionResponse = (overrides = {}) => ({
  receipt: {
    is_receipt: true,
    merchant_name: 'Blue Door Bistro',
    transaction_date: '2026-11-04',
    currency: 'USD',
    subtotal: 200,
    tax: 16,
    tip: 24,
    total: 240,
    payment_method: 'card',
    category: 'meals',
    line_items: [{ description: 'Dinner', quantity: 1, unit_price: 200, amount: 200 }],
    confidence: 0.95,
    warnings: [],
    ...overrides,
  },
  usage: { model: 'claude-opus-5-6', input_tokens: 1500, output_tokens: 300, cost_usd: 0.012, latency_ms: 2000 },
});

export const auditResponse = (overrides = {}) => ({
  verdict: 'violation',
  risk_score: 80,
  summary: 'Over the client meal limit.',
  findings: [
    {
      rule: 'Client meal limit',
      severity: 'violation',
      explanation: '120 USD per person exceeds 90 USD.',
      citations: [{ chunk_id: 4, section: '4.2 Client and team meals', text: 'up to 90 USD per person' }],
    },
  ],
  usage: { model: 'claude-opus-5-6', input_tokens: 3000, output_tokens: 400, cost_usd: 0.02, latency_ms: 4000 },
  ...overrides,
});
