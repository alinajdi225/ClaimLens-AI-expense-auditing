import { Claim, Organization, Policy, User } from '../models/index.js';
import { aiClient } from './aiClient.js';
import { claimForAudit, mapAudit, mapExtraction } from './mappers.js';
import { mergeAudit, systemFindings } from './rules.js';
import { readFile } from './storage.js';

const now = () => new Date();

async function runExtraction(claim) {
  claim.pipeline.extraction = { status: 'running' };
  await claim.save();

  const buffer = await readFile(claim.receipt.fileId);
  const result = await aiClient.extractReceipt({
    buffer,
    mimeType: claim.receipt.mimeType,
    orgId: claim.organization,
    claimId: claim._id,
  });

  claim.extraction = mapExtraction(result.receipt);
  // Pre-fill the claim with what the receipt says, unless the employee already entered it.
  claim.amount ??= claim.extraction.total ?? undefined;
  claim.currency ??= claim.extraction.currency ?? undefined;
  claim.category ??= claim.extraction.category ?? undefined;
  claim.expenseDate ??= claim.extraction.transactionDate ?? undefined;
  claim.pipeline.extraction = { status: 'done', completedAt: now() };
  await claim.save();
}

async function runAudit(claim) {
  const policy = await Policy.findOne({ organization: claim.organization, active: true, status: 'ready' });
  const sysFindings = await systemFindings(claim);

  if (!policy) {
    claim.audit = { ...mergeAudit(null, sysFindings), summary: 'No active expense policy — rule-based checks only.' };
    claim.pipeline.audit = { status: 'skipped', error: 'No active policy', completedAt: now() };
    await claim.save();
    return;
  }

  claim.pipeline.audit = { status: 'running' };
  await claim.save();

  let aiAudit = null;
  try {
    const submitter = await User.findById(claim.submittedBy);
    const result = await aiClient.auditClaim({
      policyId: policy._id,
      orgId: claim.organization,
      claimId: claim._id,
      claim: claimForAudit(claim, submitter),
    });
    aiAudit = mapAudit(result);
    claim.pipeline.audit = { status: 'done', completedAt: now() };
  } catch (err) {
    claim.pipeline.audit = { status: 'failed', error: err.message, completedAt: now() };
  }

  claim.audit = { ...mergeAudit(aiAudit, sysFindings), policy: policy._id };
  await claim.save();
}

async function maybeAutoApprove(claim) {
  const org = await Organization.findById(claim.organization);
  const limit = org?.autoApproveLimit ?? 0;
  if (
    limit > 0 &&
    claim.pipeline.audit.status === 'done' &&
    claim.audit?.verdict === 'compliant' &&
    claim.amount != null &&
    claim.amount <= limit
  ) {
    claim.status = 'approved';
    claim.review = {
      decision: 'approved',
      note: `Auto-approved: compliant and at or below the ${limit} auto-approval limit.`,
      reviewedAt: now(),
      autoApproved: true,
    };
  }
}

/**
 * Full AI pipeline for a claim: extract receipt -> audit against policy -> route to review.
 * Never throws: any AI failure degrades gracefully to manual review.
 */
export async function processClaim(claimId) {
  const claim = await Claim.findById(claimId);
  if (!claim) return null;

  try {
    await runExtraction(claim);
  } catch (err) {
    claim.pipeline.extraction = { status: 'failed', error: err.message, completedAt: now() };
    claim.pipeline.audit = { status: 'skipped', error: 'Extraction failed', completedAt: now() };
    claim.status = 'pending_review';
    await claim.save();
    return claim;
  }

  await runAudit(claim);

  claim.status = 'pending_review';
  await maybeAutoApprove(claim);
  await claim.save();
  return claim;
}

// Background execution: the HTTP request returns immediately, the client polls the claim.
export function processClaimInBackground(claimId) {
  setImmediate(() => {
    processClaim(claimId).catch((err) => console.error('[pipeline] unexpected failure', err));
  });
}

// Re-runs only the policy audit (e.g. after the employee corrects the amount or a new policy is activated).
export async function reauditClaim(claimId) {
  const claim = await Claim.findById(claimId);
  if (!claim) return null;
  await runAudit(claim);
  return claim;
}

// Claims left in "processing" by a crash or redeploy are picked up again on startup.
export async function resumeStuckClaims() {
  const cutoff = new Date(Date.now() - 2 * 60 * 1000);
  const stuck = await Claim.find({ status: 'processing', updatedAt: { $lt: cutoff } }).select('_id');
  for (const { _id } of stuck) processClaimInBackground(_id);
  return stuck.length;
}
