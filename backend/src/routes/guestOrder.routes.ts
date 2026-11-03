import { Router } from 'express';
import { GuestOrderController } from '@/controllers/GuestOrderController';
import { authenticateGuest } from '@/middlewares/guestAuth.middleware';

const router = Router();
const controller = new GuestOrderController();

// Rotas públicas — cardápio / pedidos via QR (sem login)
router.get('/menu', (req, res, next) => controller.getMenu(req, res, next));
router.post('/', (req, res, next) => controller.createOrder(req, res, next));

// Hóspede autenticado — estadia ativa + lançamento na conta do quarto
router.get('/my-stay', authenticateGuest, (req, res, next) => controller.getMyStay(req, res, next));
router.post('/room-charge', authenticateGuest, (req, res, next) =>
  controller.createRoomCharge(req, res, next),
);

router.get('/:uuid', (req, res, next) => controller.getOrder(req, res, next));
router.post('/:uuid/confirm-paid', (req, res, next) => controller.confirmPaid(req, res, next));

export default router;
