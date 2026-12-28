import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AppController } from '@/controllers/AppController';
import { appUpload } from '@/controllers/UploadController';
import { authenticate } from '@/middlewares/auth.middleware';

/**
 * App mobile (app.unistays.com.br).
 * Prefixo: /api/v1/app
 * - Hóspede: Bearer do portal · Visitante: X-Visitor-Token gerado no aparelho
 * - /staff: equipe autenticada (Manager)
 */
const router = Router();
const controller = new AppController();

const writeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Muitos envios em pouco tempo. Aguarde alguns minutos.' } },
});

router.get('/context', controller.context);
router.get('/services', controller.listServices);

router.use('/staff', authenticate, controller.ensureStaff);
router.get('/staff/properties', controller.staffProperties);
router.get('/staff/summary', controller.staffSummary);
router.get('/staff/finance', controller.staffFinance);
router.get('/staff/reports', controller.staffReports);
router.post('/staff/reservations/:id/notes', controller.staffAddNote);
router.get('/staff/orders', controller.staffOrders);
router.post('/staff/orders/:uuid/advance', controller.advanceOrder);
router.post('/staff/orders/:uuid/cancel', controller.cancelOrder);
router.get('/staff/requests', controller.staffRequests);
router.post('/staff/requests/:source/:id/advance', controller.advanceRequest);
router.get('/staff/conversations', controller.staffConversations);
router.get('/staff/messages', controller.staffMessages);
router.post('/staff/messages', controller.staffReply);
router.get('/staff/reviews', controller.staffReviews);
router.get('/staff/terms', controller.staffTerms);
router.post('/staff/terms', appUpload, controller.staffCreateTerm);

router.get('/me', controller.actor, controller.me);
router.get('/orders', controller.actor, controller.listOrders);
router.post('/orders/:uuid/cancel', writeLimiter, controller.actor, controller.guestCancelOrder);
router.get('/requests', controller.actor, controller.listRequests);
router.post('/requests', writeLimiter, controller.actor, appUpload, controller.createRequest);
router.get('/messages', controller.actor, controller.listMessages);
router.post('/messages', writeLimiter, controller.actor, controller.sendMessage);
router.get('/reviews/mine', controller.actor, controller.myReviews);
router.post('/reviews', writeLimiter, controller.actor, controller.createReview);
router.get('/terms/mine', controller.actor, controller.myTerms);
router.post('/terms', writeLimiter, controller.actor, appUpload, controller.createTerm);

export default router;
