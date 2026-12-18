import { Router } from 'express';
import { PaymentIntegrationController } from '@/controllers/PaymentIntegrationController';

const router = Router();
const controller = new PaymentIntegrationController();

router.get('/', (req, res, next) => controller.list(req, res, next));
router.post('/', (req, res, next) => controller.create(req, res, next));

// Rotas estáticas / compostas ANTES de /:id
router.get('/capabilities', (req, res, next) => controller.capabilities(req, res, next));
router.post('/:id/test', (req, res, next) => controller.test(req, res, next));
router.patch('/:id/toggle-status', (req, res, next) => controller.toggleStatus(req, res, next));

router.get('/:id', (req, res, next) => controller.getById(req, res, next));
router.put('/:id', (req, res, next) => controller.update(req, res, next));
router.delete('/:id', (req, res, next) => controller.delete(req, res, next));

export default router;
