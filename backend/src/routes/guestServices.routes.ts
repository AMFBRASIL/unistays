import { Router, Response, NextFunction } from 'express';
import { authenticate, authorize, type AuthRequest } from '@/middlewares/auth.middleware';
import { AppError } from '@/middlewares/error.middleware';
import { GuestServiceCatalog } from '@/services/guestServices/GuestServiceCatalog';

/** Cadastros → Serviços do Hóspede. Prefixo: /api/v1/guest-services */
const router = Router();

const handle =
  (action: (req: AuthRequest) => Promise<unknown>, status = 200) =>
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(status).json({ success: true, data: await action(req) });
    } catch (error) {
      next(error);
    }
  };

const idOf = (req: AuthRequest): number => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Serviço inválido.', 400);
  return id;
};
const userOf = (req: AuthRequest): number | null => req.userId ?? null;

router.use(authenticate, authorize('super_admin', 'admin', 'manager'));

router.get('/', handle(async () => ({ services: await GuestServiceCatalog.list() })));
router.post('/', handle(async (req) => ({ service: await GuestServiceCatalog.create(req.body ?? {}, userOf(req)) }), 201));
router.put('/reorder', handle(async (req) => {
  await GuestServiceCatalog.reorder(req.body?.ids);
  return { reordered: true };
}));
router.put('/:id', handle(async (req) => ({ service: await GuestServiceCatalog.update(idOf(req), req.body ?? {}, userOf(req)) })));
router.patch('/:id/active', handle(async (req) => {
  if (typeof req.body?.active !== 'boolean') throw new AppError('Informe se o serviço fica ativo.', 400);
  return { service: await GuestServiceCatalog.setActive(idOf(req), req.body.active, userOf(req)) };
}));
router.delete('/:id', handle(async (req) => {
  await GuestServiceCatalog.remove(idOf(req), userOf(req));
  return { removed: true };
}));

export default router;
