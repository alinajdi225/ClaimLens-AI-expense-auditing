import mongoose from 'mongoose';

// One document per call to an AI microservice: powers the cost / latency / reliability panel.
const aiUsageSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    claim: { type: mongoose.Schema.Types.ObjectId, ref: 'Claim' },
    policy: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy' },
    service: { type: String, enum: ['receipt-extractor', 'policy-auditor'], required: true },
    operation: { type: String, required: true },
    success: { type: Boolean, required: true },
    model: String,
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },
    error: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

aiUsageSchema.index({ organization: 1, createdAt: -1 });

export const AiUsage = mongoose.model('AiUsage', aiUsageSchema);
