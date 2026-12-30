/**
 * Seeds a demo organization so the app can be explored right away.
 *
 *   npm run seed            # creates/refreshes the "Northwind Labs" demo org
 *
 * Sample claims come with pre-filled AI results and are marked `sample: true` (shown with a
 * "Sample" badge). The expense policy is indexed through the real policy-auditor service when
 * it is running, so every new claim you submit goes through the real AI pipeline.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { AiUsage, Claim, Organization, Policy, User } from '../src/models/index.js';
import { aiClient } from '../src/services/aiClient.js';
import { deleteFile, saveFile } from '../src/services/storage.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const POLICY_FILE = path.resolve(here, '../../samples/expense-policy.md');
export const DEMO_PASSWORD = 'Demo1234!';

const USERS = [
  { key: 'admin', name: 'Alex Rivera', email: 'admin@demo.claimlens.dev', role: 'admin', department: 'Finance' },
  { key: 'manager', name: 'Morgan Lee', email: 'manager@demo.claimlens.dev', role: 'manager', department: 'Sales' },
  { key: 'employee', name: 'Sam Patel', email: 'employee@demo.claimlens.dev', role: 'employee', department: 'Sales' },
  { key: 'jordan', name: 'Jordan Kim', email: 'jordan@demo.claimlens.dev', role: 'employee', department: 'Engineering' },
];

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000);
const isoDay = (d) => d.toISOString().slice(0, 10);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function receiptSvg({ merchant, date, items, tax, tip, total }) {
  const lines = items.map(
    (it, i) =>
      `<text x="20" y="${150 + i * 22}">${esc(it.description)}</text><text x="280" y="${150 + i * 22}" text-anchor="end">${it.amount.toFixed(2)}</text>`,
  );
  let y = 150 + items.length * 22 + 20;
  const row = (label, value) => {
    const out = `<text x="20" y="${y}">${label}</text><text x="280" y="${y}" text-anchor="end">${value}</text>`;
    y += 22;
    return out;
  };
  const totals = [
    row('Tax', tax.toFixed(2)),
    tip ? row('Tip', tip.toFixed(2)) : '',
    `<text x="20" y="${y + 6}" font-weight="bold">TOTAL USD</text><text x="280" y="${y + 6}" text-anchor="end" font-weight="bold">${total.toFixed(2)}</text>`,
  ];
  const height = y + 70;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="${height}" font-family="Courier New, monospace" font-size="14">
<rect width="300" height="${height}" fill="#fffdf7"/>
<text x="150" y="40" text-anchor="middle" font-size="18" font-weight="bold">${esc(merchant)}</text>
<text x="150" y="64" text-anchor="middle" fill="#555">SAMPLE RECEIPT</text>
<text x="150" y="100" text-anchor="middle">${date}</text>
<line x1="20" y1="120" x2="280" y2="120" stroke="#999" stroke-dasharray="4"/>
${lines.join('\n')}
<line x1="20" y1="${150 + items.length * 22}" x2="280" y2="${150 + items.length * 22}" stroke="#999" stroke-dasharray="4"/>
${totals.join('\n')}
<text x="150" y="${height - 20}" text-anchor="middle" fill="#777">Thank you!</text>
</svg>`;
}

const cite = (section, text) => [{ section, text }];

const CLAIMS = [
  {
    by: 'employee', age: 3, title: 'Client dinner with Acme', purpose: 'Contract renewal dinner with Acme CFO', attendees: 2,
    merchant: 'Harbor Grill', category: 'meals', items: [{ description: 'Ribeye x2', amount: 140 }, { description: 'Whisky flight x3', amount: 120 }], tax: 20.8, tip: 31.2,
    status: 'pending_review',
    audit: {
      verdict: 'violation', riskScore: 86,
      summary: '156 USD per person exceeds the 90 USD client-meal limit, and spirits are never reimbursable.',
      findings: [
        { rule: 'Client meal limit', severity: 'violation', explanation: '312.00 for 2 attendees is 156.00 per person, above the 90 USD limit.', citations: cite('4.2 Client and team meals', 'Business meals with clients or prospects are reimbursable up to 90 USD per person, including tax and tip.') },
        { rule: 'Spirits not reimbursable', severity: 'violation', explanation: 'The receipt includes a whisky flight; spirits are never reimbursable.', citations: cite('4.4 Alcohol', 'Spirits and bottle service are never reimbursable.') },
      ],
    },
  },
  {
    by: 'employee', age: 6, title: 'Lunch with Globex', purpose: 'Discovery lunch with Globex procurement lead', attendees: 2,
    merchant: 'Cafe Lumen', category: 'meals', items: [{ description: 'Salmon bowl', amount: 38 }, { description: 'Chicken sandwich', amount: 30 }, { description: 'Iced tea x2', amount: 12 }], tax: 6.5, tip: 10,
    status: 'approved', reviewNote: '',
    audit: { verdict: 'compliant', riskScore: 6, summary: 'Client lunch at 48.25 per person is within the 90 USD limit; tip is 12.5%.', findings: [] },
  },
  {
    by: 'jordan', age: 9, title: 'Hotel in Denver', purpose: 'On-site customer workshop', attendees: 1,
    merchant: 'Summit Hotel Denver', category: 'lodging', items: [{ description: 'King room, 1 night', amount: 260 }], tax: 36, tip: 0,
    status: 'pending_review',
    audit: {
      verdict: 'violation', riskScore: 68,
      summary: 'Nightly rate of 260 USD exceeds the 180 USD cap for cities outside the major-city list.',
      findings: [{ rule: 'Hotel nightly cap', severity: 'violation', explanation: 'Denver is not a listed major city, so the cap is 180 USD per night excluding taxes.', citations: cite('5.2 Lodging', 'Hotel rates are capped at 250 USD per night in major cities (New York, London, San Francisco, Tokyo) and 180 USD per night elsewhere, excluding taxes.') }],
    },
  },
  {
    by: 'jordan', age: 14, title: 'Ride to Initech HQ', purpose: 'Customer architecture review', attendees: 1,
    merchant: 'Uber', category: 'ground_transport', items: [{ description: 'Uber Black trip', amount: 62 }], tax: 0, tip: 6,
    status: 'needs_info', reviewNote: 'Was a standard Uber available? Please explain why Uber Black was needed.',
    audit: {
      verdict: 'needs_review', riskScore: 48,
      summary: 'Premium ride-share is only reimbursable when no standard option was available; the claim does not say.',
      findings: [{ rule: 'Premium ride-share', severity: 'warning', explanation: 'Uber Black is a premium option. Reimbursable only if no standard option was available.', citations: cite('5.3 Ground transport', 'Premium ride-share options (Uber Black, Lyft Lux) are not reimbursable unless no standard option was available.') }],
    },
  },
  {
    by: 'employee', age: 21, title: 'Team lunch - sprint demo', purpose: 'Celebrating the Q4 release with the sales team', attendees: 5,
    merchant: 'Brewhouse 9', category: 'meals', items: [{ description: 'Burgers x5', amount: 110 }, { description: 'Beer pitcher x2', amount: 70 }], tax: 14.4, tip: 15.6,
    status: 'rejected', reviewNote: 'Alcohol is not reimbursable on team meals. Please resubmit without the beer.',
    audit: {
      verdict: 'violation', riskScore: 72,
      summary: 'Alcohol on a team meal is not reimbursable; the food portion is within the team-meal limit.',
      findings: [{ rule: 'Alcohol on team meals', severity: 'violation', explanation: 'Two beer pitchers (70.00) on a team meal.', citations: cite('4.4 Alcohol', 'Alcohol on individual or team meals is not reimbursable.') }],
    },
  },
  {
    by: 'jordan', age: 33, title: 'Conference ticket - DevCon', purpose: 'Speaking slot on our platform architecture', attendees: 1,
    merchant: 'DevCon Events', category: 'training', items: [{ description: 'Speaker pass', amount: 450 }], tax: 0, tip: 0,
    status: 'approved', reviewNote: 'Pre-approved in October planning.',
    audit: {
      verdict: 'needs_review', riskScore: 24,
      summary: 'Within the 1,500 USD annual training budget; requires manager approval before registration.',
      findings: [{ rule: 'Training pre-approval', severity: 'warning', explanation: 'Confirm manager approval was obtained before registration.', citations: cite('7. Training and Conferences', 'Training courses, certifications and conference tickets up to 1,500 USD per year are reimbursable with manager approval obtained before registration.') }],
    },
  },
  {
    by: 'employee', age: 47, title: 'Taxi to airport', purpose: 'Flight to Chicago customer visit', attendees: 1,
    merchant: 'Yellow Cab Co', category: 'ground_transport', items: [{ description: 'Taxi fare', amount: 36 }], tax: 0, tip: 6,
    status: 'approved', reviewNote: '',
    audit: { verdict: 'compliant', riskScore: 4, summary: 'Standard taxi for business travel, submitted on time.', findings: [] },
  },
  {
    by: 'jordan', age: 62, title: 'Office supplies', purpose: 'Notebooks and whiteboard markers for the team room', attendees: 1,
    merchant: 'Paper & Co', category: 'office_supplies', items: [{ description: 'Notebooks x6', amount: 30 }, { description: 'Markers pack', amount: 18 }], tax: 3.84, tip: 0,
    status: 'approved', reviewNote: '',
    audit: { verdict: 'compliant', riskScore: 3, summary: 'Office supplies within the 100 USD monthly allowance.', findings: [] },
  },
  {
    by: 'employee', age: 78, title: 'Hotel in New York', purpose: 'Customer summit in Manhattan', attendees: 1,
    merchant: 'Midtown Suites', category: 'lodging', items: [{ description: 'Queen room, 1 night', amount: 239 }], tax: 35.85, tip: 0,
    status: 'approved', reviewNote: '',
    audit: { verdict: 'compliant', riskScore: 9, summary: 'New York is a major city; 239 USD is under the 250 USD nightly cap.', findings: [] },
  },
  {
    by: 'jordan', age: 95, title: 'Diagram tool subscription', purpose: 'Architecture diagrams for the platform team', attendees: 1,
    merchant: 'Lucidly Inc', category: 'software', items: [{ description: 'Pro plan, monthly', amount: 15 }], tax: 0, tip: 0,
    status: 'rejected', reviewNote: 'Please request this through IT security first.',
    audit: {
      verdict: 'needs_review', riskScore: 40,
      summary: 'Software subscriptions require IT security approval regardless of price; no approval is mentioned.',
      findings: [{ rule: 'Software approval', severity: 'warning', explanation: 'No IT security approval referenced.', citations: cite('6. Office Supplies, Equipment and Software', 'Software subscriptions and SaaS tools require IT security approval before purchase, regardless of price.') }],
    },
  },
];

async function resetDemoOrg() {
  const org = await Organization.findOne({ slug: 'northwind-labs-demo' });
  if (!org) return;
  const claims = await Claim.find({ organization: org._id }).select('receipt.fileId');
  await Promise.all(claims.map((c) => deleteFile(c.receipt.fileId)));
  const policies = await Policy.find({ organization: org._id });
  await Promise.all(policies.map((p) => aiClient.deletePolicy({ policyId: p._id }).catch(() => {})));
  await Promise.all(policies.filter((p) => p.file?.fileId).map((p) => deleteFile(p.file.fileId)));
  await Promise.all([
    Claim.deleteMany({ organization: org._id }),
    Policy.deleteMany({ organization: org._id }),
    AiUsage.deleteMany({ organization: org._id }),
    User.deleteMany({ organization: org._id }),
  ]);
  await org.deleteOne();
}

async function seed() {
  await connectDB(env.mongoUri);
  await resetDemoOrg();

  const org = await Organization.create({ name: 'Northwind Labs (Demo)', slug: 'northwind-labs-demo', currency: 'USD', autoApproveLimit: 50 });
  const users = {};
  for (const u of USERS) {
    users[u.key] = await User.create({ ...u, organization: org._id, password: DEMO_PASSWORD });
  }

  // Policy: indexed through the real auditor service when it is reachable.
  const policyText = await fs.readFile(POLICY_FILE);
  const policyFileId = await saveFile({ buffer: policyText, fileName: 'expense-policy.md', mimeType: 'text/markdown', metadata: { kind: 'policy' } });
  const policy = await Policy.create({
    organization: org._id,
    file: { fileId: policyFileId, mimeType: 'text/markdown' },
    title: 'Northwind Travel & Expense Policy v3.1',
    fileName: 'expense-policy.md',
    sourceType: 'text',
    characters: policyText.length,
    uploadedBy: users.admin._id,
  });
  try {
    const result = await aiClient.indexPolicy({ policyId: policy._id, orgId: org._id, title: policy.title, buffer: policyText, mimeType: 'text/markdown' });
    Object.assign(policy, { status: 'ready', active: true, chunkCount: result.chunk_count });
    console.log(`[seed] policy indexed by policy-auditor (${result.chunk_count} chunks)`);
  } catch (err) {
    Object.assign(policy, { status: 'failed', error: `Seed could not reach the policy auditor: ${err.message}` });
    console.warn('[seed] policy-auditor unreachable; use "Re-index" on the Policies page once it runs.');
  }
  await policy.save();

  for (const c of CLAIMS) {
    const created = daysAgo(c.age);
    const expenseDate = isoDay(daysAgo(c.age + 1));
    const subtotal = c.items.reduce((s, i) => s + i.amount, 0);
    const total = Math.round((subtotal + c.tax + c.tip) * 100) / 100;
    const svg = receiptSvg({ merchant: c.merchant, date: expenseDate, items: c.items, tax: c.tax, tip: c.tip, total });
    const fileId = await saveFile({ buffer: Buffer.from(svg), fileName: `${c.merchant}.svg`, mimeType: 'image/svg+xml', metadata: { sample: true } });
    const reviewed = !['pending_review'].includes(c.status);

    const claim = new Claim({
      organization: org._id,
      submittedBy: users[c.by]._id,
      title: c.title,
      businessPurpose: c.purpose,
      attendees: c.attendees,
      receipt: { fileId, fileName: `${c.merchant}.svg`, mimeType: 'image/svg+xml', size: svg.length },
      amount: total,
      currency: 'USD',
      category: c.category,
      expenseDate,
      extraction: {
        isReceipt: true, merchantName: c.merchant, transactionDate: expenseDate, currency: 'USD', subtotal, tax: c.tax, tip: c.tip || null, total,
        paymentMethod: 'card', category: c.category, confidence: 0.96, warnings: [],
        lineItems: c.items.map((i) => ({ description: i.description, quantity: 1, unitPrice: i.amount, amount: i.amount })),
      },
      audit: { ...c.audit, findings: c.audit.findings.map((f) => ({ ...f, source: 'ai' })), policy: policy._id },
      pipeline: { extraction: { status: 'done', completedAt: created }, audit: { status: 'done', completedAt: created } },
      status: c.status,
      review: reviewed ? { reviewer: users.manager._id, decision: c.status, note: c.reviewNote, reviewedAt: new Date(created.getTime() + 86_400_000) } : undefined,
      sample: true,
      createdAt: created,
      updatedAt: created,
    });
    await claim.save({ timestamps: false });
  }

  console.log(`[seed] created ${CLAIMS.length} sample claims for "${org.name}"`);
  console.log('[seed] demo logins (password: %s)', DEMO_PASSWORD);
  for (const u of USERS) console.log(`        ${u.role.padEnd(8)} ${u.email}`);
  await disconnectDB();
}

seed().catch(async (err) => {
  console.error('[seed] failed', err);
  await disconnectDB();
  process.exit(1);
});
