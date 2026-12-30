import { Router } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes, { orgRouter } from './users.routes.js';
import claimRoutes from './claims.routes.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({ name: 'ClaimLens API', version: '1.0.0' });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/organization', orgRouter);
router.use('/claims', claimRoutes);

export default router;
