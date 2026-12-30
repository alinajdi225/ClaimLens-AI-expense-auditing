import { Claim } from '../models/index.js';

// Deterministic checks that run next to the LLM audit. They are cheap, explainable,
// and catch things a model should not be trusted with alone.

const sameAmount = (a, b) => a != null && b != null && Math.abs(a - b) < 0.01;

export async function findDuplicate(claim) {
  const x = claim.extraction;
  if (!x?.merchantName || !x?.transactionDate || x.total == null) return null;

  const candidates = await Claim.find({
    _id: { $ne: claim._id },
    organization: claim.organization,
    'extraction.transactionDate': x.transactionDate,
    status: { $ne: 'rejected' },
  })
    .select('title extraction.merchantName extraction.total submittedBy createdAt')
    .lean();

  const merchant = x.merchantName.trim().toLowerCase();
  return (
    candidates.find(
      (c) =>
        c.extraction?.merchantName?.trim().toLowerCase() === merchant && sameAmount(c.extraction?.total, x.total),
    ) ?? null
  );
}

export async function systemFindings(claim) {
  const findings = [];
  const x = claim.extraction ?? {};

  if (x.isReceipt === false) {
    findings.push({
      rule: 'Valid receipt required',
      severity: 'violation',
      explanation: 'The uploaded file does not appear to be a receipt or invoice.',
      source: 'system',
    });
  }

  const duplicate = await findDuplicate(claim);
  if (duplicate) {
    findings.push({
      rule: 'Possible duplicate submission',
      severity: 'violation',
      explanation: `Another claim ("${duplicate.title}") has the same merchant, date and total.`,
      source: 'system',
    });
  }

  if (x.total != null && claim.amount != null && !sameAmount(x.total, claim.amount)) {
    findings.push({
      rule: 'Claimed amount differs from receipt',
      severity: 'warning',
      explanation: `Claimed ${claim.amount.toFixed(2)} but the receipt total is ${x.total.toFixed(2)}.`,
      source: 'system',
    });
  }

  if (x.transactionDate) {
    const ageDays = (Date.now() - new Date(x.transactionDate).getTime()) / 86_400_000;
    if (ageDays < -1) {
      findings.push({
        rule: 'Receipt dated in the future',
        severity: 'warning',
        explanation: `The receipt date ${x.transactionDate} is in the future.`,
        source: 'system',
      });
    }
  }

  if (x.confidence != null && x.confidence < 0.6) {
    findings.push({
      rule: 'Low extraction confidence',
      severity: 'warning',
      explanation: 'The receipt was hard to read; please verify the extracted values manually.',
      source: 'system',
    });
  }

  return findings;
}

const SEVERITY_WEIGHT = { info: 0, warning: 15, violation: 35 };

// Combines the AI verdict with system findings so a duplicate can never be marked "compliant".
export function mergeAudit(aiAudit, sysFindings) {
  const findings = [...sysFindings, ...(aiAudit?.findings ?? [])];
  const hasViolation = findings.some((f) => f.severity === 'violation');
  const hasWarning = findings.some((f) => f.severity === 'warning');

  // Without an AI verdict a human must always look at the claim.
  let verdict = aiAudit?.verdict ?? 'needs_review';
  if (hasViolation) verdict = 'violation';
  else if (hasWarning && verdict === 'compliant') verdict = 'needs_review';

  const sysScore = sysFindings.reduce((s, f) => s + SEVERITY_WEIGHT[f.severity], 0);
  const riskScore = Math.min(100, Math.max(aiAudit?.riskScore ?? 0, sysScore, hasViolation ? 70 : 0));

  return {
    verdict,
    riskScore,
    summary: aiAudit?.summary ?? 'No AI audit available — rule-based checks only.',
    findings,
  };
}
