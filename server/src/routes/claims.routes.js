import { Router } from 'express';
import * as ctrl from '../controllers/claims.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { receiptUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.get('/', validate(ctrl.listQuerySchema, 'query'), asyncHandler(ctrl.listClaims));
router.post('/', receiptUpload.single('receipt'), validate(ctrl.createClaimSchema), asyncHandler(ctrl.createClaim));
router.get('/:id', asyncHandler(ctrl.getClaim));
router.patch('/:id', validate(ctrl.updateClaimSchema), asyncHandler(ctrl.updateClaim));
router.delete('/:id', asyncHandler(ctrl.deleteClaim));
router.post('/:id/review', validate(ctrl.reviewSchema), asyncHandler(ctrl.reviewClaim));
router.post('/:id/reprocess', asyncHandler(ctrl.reprocessClaim));
router.get('/:id/receipt', asyncHandler(ctrl.downloadReceipt));

export default router;
