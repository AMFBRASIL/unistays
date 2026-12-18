import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '@/config/database';
import { PaymentMethod } from '@/entities/PaymentMethod.entity';
import { PaymentIntegration } from '@/entities/PaymentIntegration.entity';
import { ActivePaymentGatewayService } from '@/services/payments/ActivePaymentGatewayService';

export class PaymentMethodController {
    private repository = AppDataSource.getRepository(PaymentMethod);

    async list(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            await ActivePaymentGatewayService.ready().catch(() => undefined);
            const { all, source } = req.query;
            const methods = await this.repository.find({
                where: all === 'true' ? {} : { isActive: true },
                order: {
                    name: 'ASC'
                }
            });

            const integrations = await AppDataSource.getRepository(PaymentIntegration).find();
            const byId = new Map(integrations.map((i) => [i.id, i]));
            const active = await ActivePaymentGatewayService.getActiveIntegration().catch(() => null);

            let enriched = methods.map((m) => {
                const integration = m.paymentIntegrationId ? byId.get(m.paymentIntegrationId) : null;
                return {
                    ...m,
                    source: m.paymentIntegrationId ? 'gateway' : 'manual',
                    integrationProvider: integration?.provider || null,
                    integrationName: integration?.name || null,
                    integrationActive: !!integration?.isActive,
                };
            });

            if (source === 'gateway') {
                enriched = enriched.filter((m) => m.source === 'gateway');
            } else if (source === 'manual') {
                enriched = enriched.filter((m) => m.source === 'manual');
            }

            res.json({
                success: true,
                data: {
                    paymentMethods: enriched,
                    activeIntegration: active
                        ? {
                            id: active.id,
                            provider: active.provider,
                            name: active.name,
                            enabledMethodTypes: active.enabledMethodTypes,
                          }
                        : null,
                },
            });
        } catch (error) {
            next(error);
        }
    }

    async create(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const method = this.repository.create(req.body);
            const result = await this.repository.save(method);
            res.status(201).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    async update(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { id } = req.params;
            const method = await this.repository.findOneBy({ id: Number(id) });

            if (!method) {
                res.status(404).json({ success: false, message: 'Forma de pagamento não encontrada' });
                return;
            }

            this.repository.merge(method, req.body);
            const result = await this.repository.save(method);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { id } = req.params;
            const result = await this.repository.delete(id);

            if (result.affected === 0) {
                res.status(404).json({ success: false, message: 'Forma de pagamento não encontrada' });
                return;
            }

            res.json({ success: true, message: 'Forma de pagamento removida com sucesso' });
        } catch (error) {
            next(error);
        }
    }

    async toggleStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { id } = req.params;
            const method = await this.repository.findOneBy({ id: Number(id) });

            if (!method) {
                res.status(404).json({ success: false, message: 'Forma de pagamento não encontrada' });
                return;
            }

            method.isActive = !method.isActive;
            await this.repository.save(method);

            res.json({ success: true, data: method });
        } catch (error) {
            next(error);
        }
    }
}
