import { Request, Response, NextFunction } from 'express';
import { AppError } from '@/middlewares/error.middleware';
import { AuthRequest } from '@/middlewares/auth.middleware';
import { GuestAuthRequest } from '@/middlewares/guestAuth.middleware';
import { DayUseService } from '@/services/dayUse/DayUseService';
import { PaymentService } from '@/services/payments/PaymentService';

function propertyIdFrom(req: Request): number {
  const id = Number(req.query.propertyId ?? req.body?.propertyId);
  if (!id) throw new AppError('Selecione a propriedade', 400);
  return id;
}

function quoteInput(body: Record<string, unknown>) {
  return {
    packageId: Number(body.packageId),
    visitDate: String(body.visitDate ?? ''),
    adults: Number(body.adults),
    children: Number(body.children ?? 0),
    feeIds: Array.isArray(body.feeIds) ? body.feeIds.map(Number) : [],
  };
}

export class DayUseController {
  // ─────────────── Staff (/day-use) ───────────────

  /** GET /day-use/config?propertyId= — tudo que a tela de parametrização precisa */
  getConfig = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = propertyIdFrom(req);
      const [settings, packages, fees, stats, pixAutoConfirm] = await Promise.all([
        DayUseService.getSettings(propertyId),
        DayUseService.listPackages(propertyId),
        DayUseService.listFees(propertyId),
        DayUseService.getStats(propertyId),
        PaymentService.isPixImmediateAvailable().catch(() => false),
      ]);
      res.json({
        success: true,
        data: { settings, packages, fees, stats, window: DayUseService.bookingWindow(settings), pixAutoConfirm },
      });
    } catch (error) {
      next(error);
    }
  };

  saveSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const settings = await DayUseService.saveSettings(propertyIdFrom(req), req.body || {}, req.userId ?? null);
      res.json({ success: true, data: { settings }, message: 'Parâmetros de Day Use salvos' });
    } catch (error) {
      next(error);
    }
  };

  savePackage = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id ? Number(req.params.id) : undefined;
      const pkg = await DayUseService.savePackage(propertyIdFrom(req), req.body || {}, id);
      res.status(id ? 200 : 201).json({ success: true, data: { package: pkg } });
    } catch (error) {
      next(error);
    }
  };

  deletePackage = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await DayUseService.deletePackage(propertyIdFrom(req), Number(req.params.id));
      res.json({
        success: true,
        data: result,
        message: result.archived ? 'Pacote com reservas: foi desativado para manter o histórico' : 'Pacote removido',
      });
    } catch (error) {
      next(error);
    }
  };

  saveFee = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id ? Number(req.params.id) : undefined;
      const fee = await DayUseService.saveFee(propertyIdFrom(req), req.body || {}, id);
      res.status(id ? 200 : 201).json({ success: true, data: { fee } });
    } catch (error) {
      next(error);
    }
  };

  deleteFee = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await DayUseService.deleteFee(propertyIdFrom(req), Number(req.params.id));
      res.json({ success: true, message: 'Taxa removida' });
    } catch (error) {
      next(error);
    }
  };

  /** POST /day-use/quote (staff) — simulador da tela de parametrização */
  staffQuote = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const quote = await DayUseService.quote(propertyIdFrom(req), quoteInput(req.body || {}));
      res.json({ success: true, data: { quote } });
    } catch (error) {
      next(error);
    }
  };

  listBookings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const bookings = await DayUseService.listBookings({
        propertyId: Number(req.query.propertyId) || null,
        guestId: Number(req.query.guestId) || null,
        status: req.query.status ? String(req.query.status) : null,
        from: req.query.from ? String(req.query.from) : null,
        limit: Number(req.query.limit) || 50,
      });
      res.json({ success: true, data: { bookings } });
    } catch (error) {
      next(error);
    }
  };

  markBookingPaid = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const booking = await DayUseService.markPaidById(Number(req.params.id), req.userId ?? null);
      res.json({ success: true, data: { booking }, message: 'Pagamento do Day Use confirmado' });
    } catch (error) {
      next(error);
    }
  };

  cancelBooking = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const booking = await DayUseService.cancelById(Number(req.params.id), req.userId ?? null, req.body?.reason ?? null);
      res.json({ success: true, data: { booking }, message: 'Day Use cancelado' });
    } catch (error) {
      next(error);
    }
  };

  // ─────────────── Público (/guests/public/day-use) ───────────────

  publicOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.json({ success: true, data: await DayUseService.getPublicOffer(propertyIdFrom(req)) });
    } catch (error) {
      next(error);
    }
  };

  publicQuote = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const quote = await DayUseService.quote(propertyIdFrom(req), quoteInput(req.body || {}));
      res.json({ success: true, data: { quote } });
    } catch (error) {
      next(error);
    }
  };

  // ─────────────── Hóspede logado (/guests/me/day-use) ───────────────

  myBookings = async (req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.guestId) throw new AppError('Não autenticado', 401);
      const list = await DayUseService.listBookings({ guestId: req.guestId, limit: 20 });
      const bookings = await Promise.all(
        list.map(async (b) => (b.status === 'pending_payment' ? (await DayUseService.refreshPayment(b.uuid)) ?? b : b)),
      );
      res.json({ success: true, data: { bookings } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /guests/me/day-use/:uuid/payment — status atualizado + PIX para pagar */
  myBookingPayment = async (req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.guestId) throw new AppError('Não autenticado', 401);
      const current = await DayUseService.getBookingByUuid(String(req.params.uuid));
      if (!current || current.guestId !== req.guestId) throw new AppError('Reserva de Day Use não encontrada', 404);
      const booking = (await DayUseService.refreshPayment(current.uuid)) ?? current;
      const pix = booking.status === 'pending_payment' ? await DayUseService.getOrCreatePix(booking.uuid) : null;
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data: { booking, pix } });
    } catch (error) {
      next(error);
    }
  };
}
