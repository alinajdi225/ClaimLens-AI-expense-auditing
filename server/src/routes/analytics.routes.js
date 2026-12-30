import { Router } from 'express';
import * as ctrl from '../controllers/analytics.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);
router.get('/summary', validate(ctrl.rangeSchema, 'query'), asyncHandler(ctrl.claimsSummary));
router.get('/ai-usage', requireRole('admin'), validate(ctrl.rangeSchema, 'query'), asyncHandler(ctrl.aiUsageSummary));

export default router;
