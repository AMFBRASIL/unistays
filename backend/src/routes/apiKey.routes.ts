import { Router } from 'express';
import { authenticate, authorize } from '@/middlewares/auth.middleware';
import { ApiKeyController } from '@/controllers/ApiKeyController';

const router = Router();
const controller = new ApiKeyController();

router.use(authenticate);
router.use(authorize('super_admin', 'admin', 'manager'));

router.get('/catalog', (req, res, next) => controller.catalog(req, res, next));
router.get('/stats', (req, res, next) => controller.stats(req, res, next));
router.get('/logs', (req, res, next) => controller.logs(req, res, next));
router.get('/domain-check', (req, res, next) => controller.domainCheck(req, res, next));
router.get('/', (req, res, next) => controller.list(req, res, next));
router.post('/', (req, res, next) => controller.create(req, res, next));
router.put('/:id', (req, res, next) => controller.update(req, res, next));
router.patch('/:id/status', (req, res, next) => controller.setStatus(req, res, next));
router.post('/:id/rotate', (req, res, next) => controller.rotate(req, res, next));
router.post('/:id/reveal', authorize('super_admin', 'admin'), (req, res, next) => controller.reveal(req, res, next));
router.delete('/:id', (req, res, next) => controller.remove(req, res, next));

export default router;
