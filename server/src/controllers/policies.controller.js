import { z } from 'zod';
import { Policy } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { aiClient } from '../services/aiClient.js';
import { deleteFile, readFile, saveFile } from '../services/storage.js';

export const createPolicySchema = z.object({
  title: z.string().trim().min(3).max(200),
  // Plain-text policies can be pasted instead of uploading a file.
  text: z.string().trim().max(200_000).optional(),
});

async function indexInBackground(policy, buffer, mimeType) {
  try {
    const result = await aiClient.indexPolicy({
      policyId: policy._id,
      orgId: policy.organization,
      title: policy.title,
      buffer,
      mimeType,
    });
    policy.status = 'ready';
    policy.chunkCount = result.chunk_count ?? 0;
    policy.characters = result.characters ?? policy.characters;
    policy.error = '';
    // The first ready policy becomes active automatically.
    const hasActive = await Policy.exists({ organization: policy.organization, active: true, _id: { $ne: policy._id } });
    if (!hasActive) policy.active = true;
  } catch (err) {
    policy.status = 'failed';
    policy.error = err.message.slice(0, 500);
  }
  await policy.save();
}

export async function listPolicies(req, res) {
  const policies = await Policy.find({ organization: req.orgId })
    .sort({ createdAt: -1 })
    .populate('uploadedBy', 'name email');
  res.json({ policies });
}

export async function createPolicy(req, res) {
  let buffer;
  let mimeType;
  let sourceType;
  let fileName = '';

  if (req.file) {
    buffer = req.file.buffer;
    mimeType = req.file.mimetype;
    sourceType = mimeType === 'application/pdf' ? 'pdf' : 'text';
    fileName = req.file.originalname;
  } else if (req.body.text) {
    buffer = Buffer.from(req.body.text, 'utf8');
    mimeType = 'text/plain';
    sourceType = 'text';
  } else {
    throw ApiError.badRequest('Upload a PDF/text file (field "file") or provide "text"');
  }

  const fileId = await saveFile({
    buffer,
    fileName: fileName || `${req.body.title}.txt`,
    mimeType,
    metadata: { organization: req.orgId.toString(), kind: 'policy' },
  });

  const policy = await Policy.create({
    organization: req.orgId,
    file: { fileId, mimeType },
    title: req.body.title,
    fileName,
    sourceType,
    characters: sourceType === 'text' ? buffer.toString('utf8').length : 0,
    uploadedBy: req.user._id,
    status: 'processing',
  });

  setImmediate(() => indexInBackground(policy, buffer, mimeType));
  res.status(201).json({ policy });
}

export async function getPolicy(req, res) {
  const policy = await Policy.findOne({ _id: req.params.id, organization: req.orgId });
  if (!policy) throw ApiError.notFound('Policy not found');
  res.json({ policy });
}

export async function reindexPolicy(req, res) {
  const policy = await Policy.findOne({ _id: req.params.id, organization: req.orgId });
  if (!policy) throw ApiError.notFound('Policy not found');
  if (!policy.file?.fileId) throw ApiError.badRequest('The original document is not available; upload it again');
  if (policy.status === 'processing') throw ApiError.conflict('This policy is already being indexed');

  const buffer = await readFile(policy.file.fileId);
  policy.status = 'processing';
  policy.error = '';
  await policy.save();
  setImmediate(() => indexInBackground(policy, buffer, policy.file.mimeType));
  res.status(202).json({ policy });
}

export async function activatePolicy(req, res) {
  const policy = await Policy.findOne({ _id: req.params.id, organization: req.orgId });
  if (!policy) throw ApiError.notFound('Policy not found');
  if (policy.status !== 'ready') throw ApiError.badRequest('Only indexed policies can be activated');

  await Policy.updateMany({ organization: req.orgId, _id: { $ne: policy._id } }, { active: false });
  policy.active = true;
  await policy.save();
  res.json({ policy });
}

export async function deletePolicy(req, res) {
  const policy = await Policy.findOne({ _id: req.params.id, organization: req.orgId });
  if (!policy) throw ApiError.notFound('Policy not found');

  try {
    await aiClient.deletePolicy({ policyId: policy._id });
  } catch (err) {
    // The service may be down or the policy never indexed; the record still goes.
    console.warn('[policies] could not delete policy chunks:', err.message);
  }
  if (policy.file?.fileId) await deleteFile(policy.file.fileId);
  await policy.deleteOne();
  res.status(204).end();
}
