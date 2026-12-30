import mongoose from 'mongoose';

const policySchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    fileName: { type: String, default: '' },
    sourceType: { type: String, enum: ['pdf', 'text'], required: true },
    // Original document in GridFS, kept so the policy can be re-indexed.
    file: {
      fileId: mongoose.Schema.Types.ObjectId,
      mimeType: String,
    },
    characters: { type: Number, default: 0 },
    // Indexing happens in the policy-auditor service.
    status: { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing' },
    chunkCount: { type: Number, default: 0 },
    error: { type: String, default: '' },
    // Only one active policy per organization is used for audits.
    active: { type: Boolean, default: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Policy = mongoose.model('Policy', policySchema);
