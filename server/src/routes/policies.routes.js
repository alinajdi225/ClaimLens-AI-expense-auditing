import { Router } from 'express';
import * as ctrl from '../controllers/policies.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { policyUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

// Everyone can read the policy they are audited against.
router.get('/', asyncHandler(ctrl.listPolicies));
router.get('/:id', asyncHandler(ctrl.getPolicy));
router.post(
  '/',
  requireRole('admin'),
  policyUpload.single('file'),
  validate(ctrl.createPolicySchema),
  asyncHandler(ctrl.createPolicy),
);
router.post('/:id/reindex', requireRole('admin'), asyncHandler(ctrl.reindexPolicy));
router.post('/:id/activate', requireRole('admin'), asyncHandler(ctrl.activatePolicy));
router.delete('/:id', requireRole('admin'), asyncHandler(ctrl.deletePolicy));

export default router;
