import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const MB = 1024 * 1024;

const makeUpload = (allowed, maxMb) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * MB, files: 1 },
    fileFilter(req, file, cb) {
      if (!allowed.includes(file.mimetype)) {
        return cb(ApiError.badRequest(`Unsupported file type: ${file.mimetype}`));
      }
      cb(null, true);
    },
  });

export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
export const POLICY_TYPES = ['application/pdf', 'text/plain', 'text/markdown'];

export const receiptUpload = makeUpload(RECEIPT_TYPES, 5);
export const policyUpload = makeUpload(POLICY_TYPES, 10);
