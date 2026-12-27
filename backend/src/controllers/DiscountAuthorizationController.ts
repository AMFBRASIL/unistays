import { Response, NextFunction } from 'express';
import type { AuthRequest } from '@/middlewares/auth.middleware';
import { DiscountAuthorizationService } from '@/services/discountAuthorization/DiscountAuthorizationService';

const actorOf = (req: AuthRequest) => ({
  userId: req.userId ?? null,
  ip: (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.ip || null,
  userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
});

export class DiscountAuthorizationController {
  async policy(_req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ success: true, data: await DiscountAuthorizationService.getPolicy() });
    } catch (error) {
      next(error);
    }
  }

  async settings(_req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ success: true, data: await DiscountAuthorizationService.getSettings() });
    } catch (error) {
      next(error);
    }
  }

  async updateRules(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ success: true, data: await DiscountAuthorizationService.updateRules(req.body ?? {}, actorOf(req)) });
    } catch (error) {
      next(error);
    }
  }

  async setPassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { password } = (req.body ?? {}) as { password?: string };
      res.json({ success: true, data: await DiscountAuthorizationService.setPassword(password ?? '', actorOf(req)) });
    } catch (error) {
      next(error);
    }
  }

  async removePassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ success: true, data: await DiscountAuthorizationService.removePassword(actorOf(req)) });
    } catch (error) {
      next(error);
    }
  }

  async logs(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await DiscountAuthorizationService.listLogs({
        event: typeof req.query.event === 'string' ? req.query.event : undefined,
        limit: Number(req.query.limit) || undefined,
      });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async validate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));
      const data = await DiscountAuthorizationService.validate(
        {
          password: typeof body.password === 'string' ? body.password : undefined,
          discountPercent: num(body.discountPercent),
          discountAmount: num(body.discountAmount),
          grossTotal: num(body.grossTotal),
          reason: typeof body.reason === 'string' ? body.reason : undefined,
          context: typeof body.context === 'string' ? body.context : 'reservation',
        },
        actorOf(req),
      );
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}
