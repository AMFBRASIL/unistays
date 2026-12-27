import { Router } from 'express';
import { PublicApiController as c } from '@/controllers/PublicApiController';
import {
  publicApiErrorHandler,
  publicApiGuard,
  publicApiLogger,
  sendPublicError,
} from '@/middlewares/publicApi.middleware';

const router = Router();

router.get('/', c.info);

router.use(publicApiLogger);
router.use(publicApiGuard);

router.get('/me', c.me);
router.post('/auth/login', c.login);
router.post('/auth/refresh', c.refresh);
router.get('/manager/dashboard', c.dashboard);
router.get('/properties', c.properties);
router.get('/reservations', c.reservations);
router.get('/calendar', c.calendar);
router.post('/reservations/:id/checkin', c.checkin);
router.post('/reservations/:id/checkout', c.checkout);
router.get('/housekeeping', c.housekeeping);
router.get('/guest/stay', c.guestStay);
router.get('/guest/menu', c.guestMenu);
router.post('/guest/orders', c.guestOrdersCreate);
router.get('/guest/orders', c.guestOrdersList);
router.post('/guest/requests', c.guestRequestsCreate);
router.delete('/guest/requests/:id', c.guestRequestsCancel);
router.get('/guest/consumption', c.guestConsumption);

router.use((req, res) => {
  sendPublicError(res, 404, 'endpoint_not_found', `Endpoint ${req.method} ${req.path} não existe nesta versão da API.`);
});
router.use(publicApiErrorHandler);

export default router;
