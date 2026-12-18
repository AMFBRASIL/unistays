import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '@/config/database';
import { PaymentIntegration } from '@/entities/PaymentIntegration.entity';
import { AppError } from '@/middlewares/error.middleware';
import { ensurePaymentIntegrationSchema } from '@/services/payments/ensurePaymentIntegrationSchema';
import { EfiPaymentService } from '@/services/payments/EfiPaymentService';
import {
  ActivePaymentGatewayService,
  PROVIDER_CAPABILITIES,
} from '@/services/payments/ActivePaymentGatewayService';

const SECRET_MASK = '***';

function maskIntegration(row: PaymentIntegration) {
  const provider = String(row.provider || '').toLowerCase();
  return {
    ...row,
    clientSecret: row.clientSecret ? SECRET_MASK : null,
    certificatePassword: row.certificatePassword ? SECRET_MASK : null,
    hasCertificate: !!row.certificatePath,
    availableMethodTypes: PROVIDER_CAPABILITIES[provider] || PROVIDER_CAPABILITIES.other,
    enabledMethodTypes: row.enabledMethodTypes || PROVIDER_CAPABILITIES[provider] || ['pix'],
  };
}

async function afterSaveSync(row: PaymentIntegration) {
  if (row.isActive) {
    await ActivePaymentGatewayService.deactivateOtherIntegrations(row.id);
  }
  const methods = await ActivePaymentGatewayService.syncMethodsForIntegration(row);
  return methods;
}

export class PaymentIntegrationController {
  private get repository() {
    return AppDataSource.getRepository(PaymentIntegration);
  }

  private async ready() {
    await ensurePaymentIntegrationSchema();
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const { all, provider } = req.query;
      const where: Record<string, unknown> = {};
      if (all !== 'true') where.isActive = true;
      if (typeof provider === 'string' && provider.trim()) where.provider = provider.trim();

      const integrations = await this.repository.find({
        where,
        order: { name: 'ASC' },
      });

      res.json({
        success: true,
        data: { paymentIntegrations: integrations.map(maskIntegration) },
      });
    } catch (error) {
      next(error);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const id = Number(req.params.id);
      const row = await this.repository.findOneBy({ id });
      if (!row) {
        res.status(404).json({ success: false, message: 'Integração não encontrada' });
        return;
      }
      res.json({ success: true, data: maskIntegration(row) });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const body = req.body || {};
      const provider = String(body.provider || '').trim().toLowerCase();
      if (!provider) throw new AppError('provider é obrigatório', 400);
      if (!body.name?.trim()) throw new AppError('name é obrigatório', 400);

      const caps = ActivePaymentGatewayService.capabilitiesFor(provider);
      const enabledMethodTypes = Array.isArray(body.enabledMethodTypes)
        ? body.enabledMethodTypes.map((t: unknown) => String(t).toLowerCase()).filter((t: string) => caps.includes(t))
        : caps.slice();

      const payload: Partial<PaymentIntegration> = {
        provider,
        name: String(body.name).trim(),
        isActive: body.isActive !== false && body.isActive !== 'false',
        sandbox: body.sandbox !== false && body.sandbox !== 'false',
        clientId: body.clientId?.trim() || null,
        clientSecret: body.clientSecret?.trim() || null,
        pixKey: body.pixKey?.trim() || null,
        certificatePath: body.certificatePath?.trim() || null,
        certificatePassword: body.certificatePassword?.trim() || null,
        chargeExpirationSeconds: Math.min(
          86400,
          Math.max(60, parseInt(String(body.chargeExpirationSeconds || 3600), 10) || 3600)
        ),
        config: body.config && typeof body.config === 'object' ? body.config : null,
        enabledMethodTypes: enabledMethodTypes.length ? enabledMethodTypes : caps.slice(0, 1),
      };

      const created = this.repository.create(payload);
      const result = await this.repository.save(created);
      const syncedMethods = await afterSaveSync(result);
      res.status(201).json({
        success: true,
        data: { ...maskIntegration(result), syncedMethods },
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const id = Number(req.params.id);
      const row = await this.repository.findOneBy({ id });
      if (!row) {
        res.status(404).json({ success: false, message: 'Integração não encontrada' });
        return;
      }

      const body = req.body || {};

      if (body.name !== undefined) row.name = String(body.name).trim() || row.name;
      if (body.provider !== undefined) row.provider = String(body.provider).trim().toLowerCase();
      if (body.isActive !== undefined) row.isActive = body.isActive === true || body.isActive === 'true';
      if (body.sandbox !== undefined) row.sandbox = body.sandbox === true || body.sandbox === 'true';
      if (body.clientId !== undefined) row.clientId = body.clientId?.trim() || null;
      if (body.clientSecret !== undefined && body.clientSecret !== SECRET_MASK && String(body.clientSecret).trim()) {
        row.clientSecret = String(body.clientSecret).trim();
      }
      if (body.pixKey !== undefined) row.pixKey = body.pixKey?.trim() || null;
      if (body.certificatePath !== undefined) row.certificatePath = body.certificatePath?.trim() || null;
      if (
        body.certificatePassword !== undefined &&
        body.certificatePassword !== SECRET_MASK &&
        String(body.certificatePassword).trim()
      ) {
        row.certificatePassword = String(body.certificatePassword).trim();
      }
      if (body.chargeExpirationSeconds !== undefined) {
        row.chargeExpirationSeconds = Math.min(
          86400,
          Math.max(60, parseInt(String(body.chargeExpirationSeconds), 10) || 3600)
        );
      }
      if (body.config !== undefined) {
        row.config = body.config && typeof body.config === 'object' ? body.config : null;
      }
      if (body.enabledMethodTypes !== undefined) {
        const caps = ActivePaymentGatewayService.capabilitiesFor(row.provider);
        const list = Array.isArray(body.enabledMethodTypes)
          ? body.enabledMethodTypes.map((t: unknown) => String(t).toLowerCase()).filter((t: string) => caps.includes(t))
          : caps.slice();
        row.enabledMethodTypes = list.length ? list : caps.slice(0, 1);
      }

      const result = await this.repository.save(row);
      const syncedMethods = await afterSaveSync(result);
      res.json({
        success: true,
        data: { ...maskIntegration(result), syncedMethods },
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const id = Number(req.params.id);
      const result = await this.repository.delete(id);
      if (result.affected === 0) {
        res.status(404).json({ success: false, message: 'Integração não encontrada' });
        return;
      }
      res.json({ success: true, message: 'Integração removida com sucesso' });
    } catch (error) {
      next(error);
    }
  }

  async toggleStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const id = Number(req.params.id);
      const row = await this.repository.findOneBy({ id });
      if (!row) {
        res.status(404).json({ success: false, message: 'Integração não encontrada' });
        return;
      }
      row.isActive = !row.isActive;
      const result = await this.repository.save(row);
      const syncedMethods = await afterSaveSync(result);
      res.json({
        success: true,
        data: { ...maskIntegration(result), syncedMethods },
      });
    } catch (error) {
      next(error);
    }
  }

  /** GET /capabilities — tipos disponíveis por provedor + opções públicas unificadas */
  async capabilities(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const options = await ActivePaymentGatewayService.getPublicPaymentOptions();
      res.json({
        success: true,
        data: {
          providers: PROVIDER_CAPABILITIES,
          active: options,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /:id/test — valida credenciais + certificado Efí (cobrança R$ 0,01).
   */
  async test(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ready();
      const id = Number(req.params.id);
      const row = await this.repository.findOneBy({ id });
      if (!row) {
        res.status(404).json({ success: false, message: 'Integração não encontrada' });
        return;
      }

      if (row.provider !== 'efi') {
        res.json({
          success: true,
          data: {
            ok: false,
            message: `Teste automático disponível apenas para Efí (provedor atual: ${row.provider}).`,
          },
        });
        return;
      }

      const cfg = EfiPaymentService.configFromIntegrationRow(row);
      if (!cfg) {
        res.json({
          success: true,
          data: {
            ok: false,
            message:
              'Configuração incompleta ou certificado .p12 ausente no servidor. Reenvie o arquivo e confira Client ID/Secret/chave PIX.',
          },
        });
        return;
      }

      const result = await EfiPaymentService.testConnection(cfg);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
}
