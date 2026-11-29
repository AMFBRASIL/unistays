import { Router } from 'express';
import { GuestOrderController } from '@/controllers/GuestOrderController';
import { authenticate } from '@/middlewares/auth.middleware';

const router = Router();
const controller = new GuestOrderController();

router.use(authenticate);

router.get('/', (req, res, next) => controller.listStaffOrders(req, res, next));
router.patch('/:uuid/status', (req, res, next) => controller.updateStaffOrderStatus(req, res, next));

export default router;
