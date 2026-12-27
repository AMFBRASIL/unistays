import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { GuestController } from '@/controllers/GuestController';
import { GuestPortalRegistrationController } from '@/controllers/GuestPortalRegistrationController';
import { guestRegistrationUpload } from '@/controllers/UploadController';
import { DayUseController } from '@/controllers/DayUseController';

/**
 * Rotas públicas do portal do hóspede — sem authenticate (staff) nem token.
 * Prefixo: /api/v1/guests/public
 * Evita conflito com router.use(authenticate) em guest.routes.ts
 */
const router = Router();
const guestController = new GuestController();
const registrationController = new GuestPortalRegistrationController();
const dayUseController = new DayUseController();

const quoteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Muitas tentativas de cadastro a partir desta rede. Tente novamente em 1 hora.' },
  },
});

router.post('/request-password-email', guestController.requestGuestPasswordResetEmail);
router.post('/reset-password-with-token', guestController.resetGuestPasswordWithToken);
router.post('/register', registerLimiter, guestRegistrationUpload, registrationController.register);
router.get('/registration-contract', registrationController.publicContract);
router.get('/day-use/offer', dayUseController.publicOffer);
router.post('/day-use/quote', quoteLimiter, dayUseController.publicQuote);

export default router;
