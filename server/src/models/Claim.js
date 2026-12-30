import mongoose from 'mongoose';

export const CLAIM_STATUSES = ['processing', 'pending_review', 'approved', 'rejected', 'needs_info'];
export const CATEGORIES = [
  'meals',
  'travel',
  'lodging',
  'ground_transport',
  'office_supplies',
  'software',
  'entertainment',
  'training',
  'other',
];

const lineItemSchema = new mongoose.Schema(
  {
    description: String,
    quantity: Number,
    unitPrice: Number,
    amount: Number,
  },
  { _id: false },
);

const extractionSchema = new mongoose.Schema(
  {
    isReceipt: Boolean,
    merchantName: String,
    merchantAddress: String,
    transactionDate: String, // ISO date (YYYY-MM-DD) as printed on the receipt
    currency: String,
    subtotal: Number,
    tax: Number,
    tip: Number,
    total: Number,
    paymentMethod: String,
    category: { type: String, enum: [...CATEGORIES, null] },
    lineItems: [lineItemSchema],
    confidence: Number,
    warnings: [String],
  },
  { _id: false },
);

const findingSchema = new mongoose.Schema(
  {
    rule: String,
    severity: { type: String, enum: ['info', 'warning', 'violation'] },
    explanation: String,
    citations: [{ section: String, text: String, _id: false }],
    source: { type: String, enum: ['ai', 'system'], default: 'ai' },
  },
  { _id: false },
);

const auditSchema = new mongoose.Schema(
  {
    verdict: { type: String, enum: ['compliant', 'needs_review', 'violation'] },
    riskScore: { type: Number, min: 0, max: 100 },
    summary: String,
    findings: [findingSchema],
    policy: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy' },
  },
  { _id: false },
);

const stageSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pending', 'running', 'done', 'failed', 'skipped'], default: 'pending' },
    error: String,
    completedAt: Date,
  },
  { _id: false },
);

const claimSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    businessPurpose: { type: String, trim: true, maxlength: 1000, default: '' },
    attendees: { type: Number, min: 1, default: 1 },

    receipt: {
      fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
      fileName: String,
      mimeType: String,
      size: Number,
    },

    // Employee-confirmed values (default to AI extraction, editable by the submitter).
    amount: { type: Number, min: 0 },
    currency: { type: String, uppercase: true },
    category: { type: String, enum: [...CATEGORIES, null] },
    expenseDate: String,

    extraction: extractionSchema,
    audit: auditSchema,
    pipeline: {
      extraction: { type: stageSchema, default: () => ({}) },
      audit: { type: stageSchema, default: () => ({}) },
    },

    status: { type: String, enum: CLAIM_STATUSES, default: 'processing', index: true },
    review: {
      reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      decision: { type: String, enum: ['approved', 'rejected', 'needs_info'] },
      note: String,
      reviewedAt: Date,
      autoApproved: { type: Boolean, default: false },
    },
    // Seeded demo data (pre-filled AI results) is labelled in the UI.
    sample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

claimSchema.index({ organization: 1, createdAt: -1 });
claimSchema.index({ organization: 1, 'extraction.merchantName': 1, 'extraction.transactionDate': 1 });

export const Claim = mongoose.model('Claim', claimSchema);
