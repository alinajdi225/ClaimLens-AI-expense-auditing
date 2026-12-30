import { Router } from 'express';
import * as ctrl from '../controllers/users.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.get('/', requireRole('manager', 'admin'), asyncHandler(ctrl.listUsers));
router.post('/', requireRole('admin'), validate(ctrl.createUserSchema), asyncHandler(ctrl.createUser));
router.patch('/:id', requireRole('admin'), validate(ctrl.updateUserSchema), asyncHandler(ctrl.updateUser));

export const orgRouter = Router();
orgRouter.patch(
  '/',
  requireAuth,
  requireRole('admin'),
  validate(ctrl.updateOrgSchema),
  asyncHandler(ctrl.updateOrganization),
);

export default router;
