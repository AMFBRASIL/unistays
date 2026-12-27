import { Router } from 'express';
import { DayUseController } from '@/controllers/DayUseController';
import { authenticate, authorize } from '@/middlewares/auth.middleware';

const router = Router();
const controller = new DayUseController();
const managers = authorize('super_admin', 'admin', 'manager');

router.use(authenticate);

router.get('/config', controller.getConfig);
router.put('/settings', managers, controller.saveSettings);
router.post('/packages', managers, controller.savePackage);
router.put('/packages/:id', managers, controller.savePackage);
router.delete('/packages/:id', managers, controller.deletePackage);
router.post('/fees', managers, controller.saveFee);
router.put('/fees/:id', managers, controller.saveFee);
router.delete('/fees/:id', managers, controller.deleteFee);
router.post('/quote', controller.staffQuote);
router.get('/bookings', controller.listBookings);
router.post('/bookings/:id/mark-paid', controller.markBookingPaid);
router.post('/bookings/:id/cancel', managers, controller.cancelBooking);

export default router;
