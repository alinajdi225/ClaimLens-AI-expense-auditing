import mongoose from 'mongoose';

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    currency: { type: String, default: 'USD', uppercase: true, minlength: 3, maxlength: 3 },
    // Claims at or below this amount with a "compliant" AI verdict can be auto-approved.
    autoApproveLimit: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

export const Organization = mongoose.model('Organization', organizationSchema);
