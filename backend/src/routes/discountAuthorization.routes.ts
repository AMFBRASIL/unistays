import { Router } from 'express';
import { authenticate, authorize } from '@/middlewares/auth.middleware';
import { DiscountAuthorizationController } from '@/controllers/DiscountAuthorizationController';

const router = Router();
const controller = new DiscountAuthorizationController();

router.use(authenticate);

router.get('/policy', (req, res, next) => controller.policy(req, res, next));
router.post('/validate', (req, res, next) => controller.validate(req, res, next));

router.get('/settings', authorize('super_admin', 'admin', 'manager'), (req, res, next) => controller.settings(req, res, next));
router.get('/logs', authorize('super_admin', 'admin', 'manager'), (req, res, next) => controller.logs(req, res, next));
router.put('/settings', authorize('super_admin', 'admin'), (req, res, next) => controller.updateRules(req, res, next));
router.put('/password', authorize('super_admin', 'admin'), (req, res, next) => controller.setPassword(req, res, next));
router.delete('/password', authorize('super_admin', 'admin'), (req, res, next) => controller.removePassword(req, res, next));

export default router;
