import { Router } from 'express';
import { ReportController } from '@/controllers/ReportController';
import { authenticate } from '@/middlewares/auth.middleware';

const router = Router();
const reportController = new ReportController();

router.use(authenticate);

router.get('/overview', (req, res, next) => reportController.getOverview(req, res, next));
router.get('/:type', (req, res, next) => reportController.generate(req, res, next));

export default router;
