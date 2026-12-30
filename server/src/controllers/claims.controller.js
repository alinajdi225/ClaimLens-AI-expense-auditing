import { z } from 'zod';
import { Claim, CATEGORIES, CLAIM_STATUSES } from '../models/index.js';
import { isReviewer } from '../middleware/auth.js';
import { ApiError } from '../utils/ApiError.js';
import { deleteFile, findFile, openDownloadStream, saveFile } from '../services/storage.js';
import { processClaimInBackground, reauditClaim } from '../services/claimPipeline.js';

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  z.number().min(0).max(1_000_000).optional(),
);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .optional()
  .or(z.literal('').transform(() => undefined));

export const createClaimSchema = z.object({
  title: z.string().trim().min(3).max(160),
  businessPurpose: z.string().trim().max(1000).optional().default(''),
  attendees: z.coerce.number().int().min(1).max(200).optional().default(1),
  amount: optionalNumber,
  currency: z
    .string()
    .trim()
    .length(3)
    .toUpperCase()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  category: z
    .enum(CATEGORIES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  expenseDate: isoDate,
});

export const updateClaimSchema = createClaimSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'needs_info']),
  note: z.string().trim().max(1000).optional().default(''),
});

export const listQuerySchema = z.object({
  status: z.enum(CLAIM_STATUSES).optional(),
  verdict: z.enum(['compliant', 'needs_review', 'violation']).optional(),
  scope: z.enum(['mine', 'all']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(['newest', 'oldest', 'amount', 'risk']).default('newest'),
});

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  amount: { amount: -1 },
  risk: { 'audit.riskScore': -1, createdAt: -1 },
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function loadClaim(req, { populate = false } = {}) {
  let query = Claim.findOne({ _id: req.params.id, organization: req.orgId });
  if (populate) {
    query = query.populate('submittedBy', 'name email department role').populate('review.reviewer', 'name email');
  }
  const claim = await query;
  if (!claim) throw ApiError.notFound('Claim not found');

  const ownerId = claim.submittedBy._id ?? claim.submittedBy;
  const isOwner = ownerId.equals(req.user._id);
  if (!isOwner && !isReviewer(req.user)) throw ApiError.notFound('Claim not found');
  return { claim, isOwner };
}

export async function createClaim(req, res) {
  if (!req.file) throw ApiError.badRequest('A receipt file is required (field name "receipt")');

  const fileId = await saveFile({
    buffer: req.file.buffer,
    fileName: req.file.originalname,
    mimeType: req.file.mimetype,
    metadata: { organization: req.orgId.toString(), uploadedBy: req.user._id.toString() },
  });

  const claim = await Claim.create({
    ...req.body,
    organization: req.orgId,
    submittedBy: req.user._id,
    receipt: {
      fileId,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
    },
    status: 'processing',
  });

  processClaimInBackground(claim._id);
  res.status(201).json({ claim });
}

export async function listClaims(req, res) {
  const { status, verdict, scope, q, page, limit, sort } = req.validatedQuery;
  const filter = { organization: req.orgId };

  // Employees only ever see their own claims; reviewers can switch scope.
  if (!isReviewer(req.user) || scope === 'mine') filter.submittedBy = req.user._id;
  if (status) filter.status = status;
  if (verdict) filter['audit.verdict'] = verdict;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: rx }, { 'extraction.merchantName': rx }, { businessPurpose: rx }];
  }

  const [claims, total] = await Promise.all([
    Claim.find(filter)
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('submittedBy', 'name email department')
      .select('-extraction.lineItems -audit.findings'),
    Claim.countDocuments(filter),
  ]);

  res.json({ claims, page, limit, total, pages: Math.ceil(total / limit) });
}

export async function getClaim(req, res) {
  const { claim } = await loadClaim(req, { populate: true });
  res.json({ claim });
}

export async function updateClaim(req, res) {
  const { claim, isOwner } = await loadClaim(req);
  if (!isOwner) throw ApiError.forbidden('Only the submitter can edit a claim');
  if (!['pending_review', 'needs_info'].includes(claim.status)) {
    throw ApiError.badRequest(`Claims that are ${claim.status.replace('_', ' ')} cannot be edited`);
  }

  Object.assign(claim, req.body);
  if (claim.status === 'needs_info') claim.status = 'pending_review';
  await claim.save();

  // Changed facts may change the policy verdict.
  const updated = await reauditClaim(claim._id);
  res.json({ claim: updated });
}

export async function reviewClaim(req, res) {
  const { claim, isOwner } = await loadClaim(req);
  if (!isReviewer(req.user)) throw ApiError.forbidden();
  if (isOwner) throw ApiError.forbidden('You cannot review your own claim');
  if (!['pending_review', 'needs_info'].includes(claim.status)) {
    throw ApiError.badRequest('This claim is not awaiting review');
  }

  const { decision, note } = req.body;
  if (decision !== 'approved' && !note) {
    throw ApiError.badRequest('Please add a note explaining the decision');
  }

  claim.status = decision;
  claim.review = { reviewer: req.user._id, decision, note, reviewedAt: new Date(), autoApproved: false };
  await claim.save();
  await claim.populate([
    { path: 'submittedBy', select: 'name email department role' },
    { path: 'review.reviewer', select: 'name email' },
  ]);
  res.json({ claim });
}

export async function reprocessClaim(req, res) {
  const { claim, isOwner } = await loadClaim(req);
  if (!isOwner && !isReviewer(req.user)) throw ApiError.forbidden();
  if (['approved', 'rejected'].includes(claim.status)) {
    throw ApiError.badRequest('Closed claims cannot be reprocessed');
  }
  if (claim.status === 'processing') throw ApiError.conflict('This claim is already being processed');

  claim.status = 'processing';
  claim.pipeline = { extraction: { status: 'pending' }, audit: { status: 'pending' } };
  await claim.save();
  processClaimInBackground(claim._id);
  res.status(202).json({ claim });
}

export async function deleteClaim(req, res) {
  const { claim, isOwner } = await loadClaim(req);
  if (!isOwner) throw ApiError.forbidden('Only the submitter can delete a claim');
  if (claim.status === 'approved') throw ApiError.badRequest('Approved claims cannot be deleted');

  await deleteFile(claim.receipt.fileId);
  await claim.deleteOne();
  res.status(204).end();
}

export async function downloadReceipt(req, res) {
  const { claim } = await loadClaim(req);
  const file = await findFile(claim.receipt.fileId);
  if (!file) throw ApiError.notFound('Receipt file not found');

  res.setHeader('Content-Type', claim.receipt.mimeType);
  res.setHeader('Content-Length', file.length);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  // Files are user-supplied: never let one run script in the API's origin.
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(claim.receipt.fileName)}"`);
  openDownloadStream(claim.receipt.fileId).pipe(res);
}
