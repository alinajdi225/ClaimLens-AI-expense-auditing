import { z } from 'zod';
import { AiUsage, Claim } from '../models/index.js';
import { isReviewer } from '../middleware/auth.js';
import { aiClient } from '../services/aiClient.js';

export const rangeSchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(90),
});

const since = (days) => new Date(Date.now() - days * 86_400_000);

export async function claimsSummary(req, res) {
  const { days } = req.validatedQuery;
  const match = { organization: req.orgId, createdAt: { $gte: since(days) } };
  if (!isReviewer(req.user)) match.submittedBy = req.user._id;

  const [result] = await Claim.aggregate([
    { $match: match },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              amount: { $sum: { $ifNull: ['$amount', 0] } },
              approvedAmount: {
                $sum: { $cond: [{ $eq: ['$status', 'approved'] }, { $ifNull: ['$amount', 0] }, 0] },
              },
              avgRisk: { $avg: '$audit.riskScore' },
              autoApproved: { $sum: { $cond: ['$review.autoApproved', 1, 0] } },
            },
          },
        ],
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        byVerdict: [{ $group: { _id: '$audit.verdict', count: { $sum: 1 } } }],
        byCategory: [
          { $group: { _id: { $ifNull: ['$category', 'other'] }, amount: { $sum: { $ifNull: ['$amount', 0] } }, count: { $sum: 1 } } },
          { $sort: { amount: -1 } },
        ],
        byMonth: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
              amount: { $sum: { $ifNull: ['$amount', 0] } },
              count: { $sum: 1 },
              flagged: { $sum: { $cond: [{ $eq: ['$audit.verdict', 'violation'] }, 1, 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ],
        topRisk: [
          { $match: { status: { $in: ['pending_review', 'needs_info'] } } },
          { $sort: { 'audit.riskScore': -1 } },
          { $limit: 5 },
          { $project: { title: 1, amount: 1, currency: 1, status: 1, 'audit.riskScore': 1, 'audit.verdict': 1 } },
        ],
      },
    },
  ]);

  const toMap = (rows) => Object.fromEntries(rows.filter((r) => r._id).map((r) => [r._id, r.count]));
  const totals = result.totals[0] ?? { count: 0, amount: 0, approvedAmount: 0, avgRisk: null, autoApproved: 0 };
  delete totals._id;

  res.json({
    days,
    totals,
    byStatus: toMap(result.byStatus),
    byVerdict: toMap(result.byVerdict),
    byCategory: result.byCategory.map((r) => ({ category: r._id, amount: r.amount, count: r.count })),
    byMonth: result.byMonth.map((r) => ({ month: r._id, amount: r.amount, count: r.count, flagged: r.flagged })),
    topRisk: result.topRisk,
  });
}

export async function aiUsageSummary(req, res) {
  const { days } = req.validatedQuery;
  const match = { organization: req.orgId, createdAt: { $gte: since(days) } };

  const [byService, recent, health] = await Promise.all([
    AiUsage.aggregate([
      { $match: match },
      {
        $group: {
          _id: { service: '$service', operation: '$operation' },
          calls: { $sum: 1 },
          failures: { $sum: { $cond: ['$success', 0, 1] } },
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
          costUsd: { $sum: '$costUsd' },
          avgLatencyMs: { $avg: { $cond: ['$success', '$latencyMs', null] } },
          latencies: { $push: { $cond: ['$success', '$latencyMs', '$$REMOVE'] } },
        },
      },
      { $sort: { '_id.service': 1, '_id.operation': 1 } },
    ]),
    AiUsage.find(match).sort({ createdAt: -1 }).limit(20).lean(),
    aiClient.health(),
  ]);

  const p95 = (arr) => {
    if (!arr.length) return null;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  };

  const services = byService.map(({ _id, latencies, ...rest }) => ({
    service: _id.service,
    operation: _id.operation,
    ...rest,
    avgLatencyMs: rest.avgLatencyMs == null ? null : Math.round(rest.avgLatencyMs),
    p95LatencyMs: p95(latencies),
    successRate: rest.calls ? (rest.calls - rest.failures) / rest.calls : null,
  }));

  const totals = services.reduce(
    (t, s) => ({
      calls: t.calls + s.calls,
      failures: t.failures + s.failures,
      costUsd: t.costUsd + s.costUsd,
      tokens: t.tokens + s.inputTokens + s.outputTokens,
    }),
    { calls: 0, failures: 0, costUsd: 0, tokens: 0 },
  );

  res.json({ days, totals, services, recent, health });
}
