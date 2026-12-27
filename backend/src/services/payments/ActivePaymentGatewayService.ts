import { AppDataSource } from '@/config/database';
import { PaymentIntegration } from '@/entities/PaymentIntegration.entity';
import { PaymentMethod } from '@/entities/PaymentMethod.entity';
import { ensurePaymentIntegrationSchema } from './ensurePaymentIntegrationSchema';
import { ensurePaymentMethodGatewayLinkSchema } from './ensurePaymentMethodGatewayLinkSchema';
import { logger } from '@/utils/logger';

/** Métodos que cada provedor consegue operar via API (ou configuração manual). */
export const PROVIDER_CAPABILITIES: Record<string, string[]> = {
  efi: ['pix', 'boleto'],
  cielo: ['credit', 'debit', 'pix', 'boleto'],
  mercadopago: ['pix', 'credit', 'debit'],
  stripe: ['credit', 'debit'],
  /** Sem gateway: hotel escolhe meios e preenche dados manuais. */
  custom: ['pix', 'credit', 'debit', 'boleto', 'cash', 'transfer', 'check', 'invoice', 'voucher'],
  other: ['pix', 'credit', 'debit', 'boleto'],
};

const METHOD_LABELS: Record<string, { name: string; code: string }> = {
  pix: { name: 'PIX', code: 'pix' },
  credit: { name: 'Cartão de Crédito', code: 'credit' },
  debit: { name: 'Cartão de Débito', code: 'debit' },
  boleto: { name: 'Boleto', code: 'boleto' },
  cash: { name: 'Dinheiro', code: 'cash' },
  transfer: { name: 'Transferência', code: 'transfer' },
  check: { name: 'Cheque', code: 'check' },
  invoice: { name: 'Faturado', code: 'invoice' },
  voucher: { name: 'Voucher', code: 'voucher' },
};

/** Métodos locais do hotel (não dependem de gateway). */
const MANUAL_METHODS: Array<{ type: string; name: string; code: string }> = [
  { type: 'cash', name: 'Dinheiro', code: 'cash' },
  { type: 'transfer', name: 'Transferência', code: 'transfer' },
];

function guessPixKeyType(key: string): string {
  const value = key.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return 'random';
  if (value.includes('@')) return 'email';
  const digits = value.replace(/\D/g, '');
  if (value.startsWith('+')) return 'phone';
  if (digits.length === 14) return 'cnpj';
  if (digits.length === 11) return 'cpf';
  return 'random';
}

function pixKeyFromDetails(details: unknown): string {
  const d = (details && typeof details === 'object' ? details : {}) as Record<string, unknown>;
  const raw = d.pixKey ?? d.pix_key ?? d.key;
  return raw != null ? String(raw).trim() : '';
}

function normalizeTypes(input: unknown, provider: string): string[] {
  const caps = PROVIDER_CAPABILITIES[provider] || PROVIDER_CAPABILITIES.other;
  const raw = Array.isArray(input)
    ? input.map((x) => String(x).toLowerCase().trim())
    : caps.slice();
  const filtered = raw.filter((t) => caps.includes(t));
  return filtered.length ? [...new Set(filtered)] : caps.slice(0, 1);
}

/**
 * Fonte única: 1 integração ativa define quais formas de gateway existem no sistema.
 * Formas manuais (cash, transfer, etc.) continuam em payment_methods sem FK.
 */
export class ActivePaymentGatewayService {
  static async ready(): Promise<void> {
    await ensurePaymentIntegrationSchema();
    await ensurePaymentMethodGatewayLinkSchema();
  }

  static capabilitiesFor(provider: string): string[] {
    return PROVIDER_CAPABILITIES[String(provider || '').toLowerCase()] || PROVIDER_CAPABILITIES.other;
  }

  /** Integração gateway ativa (no máximo uma). */
  static async getActiveIntegration(): Promise<PaymentIntegration | null> {
    await this.ready();
    const repo = AppDataSource.getRepository(PaymentIntegration);
    const [row] = await repo.find({
      where: { isActive: true },
      order: { updatedAt: 'DESC' },
      take: 1,
    });
    return row || null;
  }

  /** Garante exclusividade: só `exceptId` fica ativa. */
  static async deactivateOtherIntegrations(exceptId: number): Promise<void> {
    await this.ready();
    await AppDataSource.getRepository(PaymentIntegration)
      .createQueryBuilder()
      .update(PaymentIntegration)
      .set({ isActive: false })
      .where('id != :id', { id: exceptId })
      .andWhere('is_active = 1')
      .execute();
  }

  /**
   * Sincroniza payment_methods a partir da integração:
   * - cria/atualiza linhas dos tipos habilitados (com FK)
   * - desativa tipos do gateway que saíram da lista
   * - se integração inativa: desativa todos os métodos vinculados a ela
   */
  static async syncMethodsForIntegration(integration: PaymentIntegration): Promise<PaymentMethod[]> {
    await this.ready();
    await this.ensureManualHotelMethods();
    const methodRepo = AppDataSource.getRepository(PaymentMethod);
    const provider = String(integration.provider || '').toLowerCase();
    const enabled = normalizeTypes(integration.enabledMethodTypes, provider);

    // Persistir lista normalizada no registro
    integration.enabledMethodTypes = enabled;
    await AppDataSource.getRepository(PaymentIntegration).save(integration);

    const synced: PaymentMethod[] = [];

    if (!integration.isActive) {
      const linked = await methodRepo.find({ where: { paymentIntegrationId: integration.id } });
      for (const m of linked) {
        m.isActive = false;
        await methodRepo.save(m);
      }
      return linked;
    }

    // Desativa outras integrações e métodos delas
    await this.deactivateOtherIntegrations(integration.id);
    const otherLinked = await methodRepo
      .createQueryBuilder('m')
      .where('m.payment_integration_id IS NOT NULL')
      .andWhere('m.payment_integration_id != :id', { id: integration.id })
      .getMany();
    for (const m of otherLinked) {
      m.isActive = false;
      await methodRepo.save(m);
    }

    const methodDetailsMap =
      integration.config && typeof integration.config === 'object'
        ? ((integration.config as Record<string, unknown>).methodDetails as
            | Record<string, Record<string, unknown>>
            | undefined)
        : undefined;

    for (const type of enabled) {
      const meta = METHOD_LABELS[type] || { name: type.toUpperCase(), code: type };
      // Personalizada: codes próprios para não sobrescrever dinheiro/transferência locais do hotel
      const methodCode = provider === 'custom' ? `custom_${type}` : meta.code;
      let method = await methodRepo.findOne({
        where: { paymentIntegrationId: integration.id, type },
      });
      if (!method && provider !== 'custom') {
        method = await methodRepo.findOne({ where: { code: methodCode } });
      }
      if (!method && provider === 'custom') {
        method = await methodRepo.findOne({ where: { code: methodCode } });
      }

      const customDetails =
        methodDetailsMap && typeof methodDetailsMap[type] === 'object' && methodDetailsMap[type]
          ? methodDetailsMap[type]
          : {};

      const details: Record<string, unknown> = {
        ...(method?.details && typeof method.details === 'object' ? method.details : {}),
        ...customDetails,
        gateway: provider,
        paymentIntegrationId: integration.id,
        source: provider === 'custom' ? 'custom_integration' : 'payment_integration',
      };
      if (type === 'pix' && integration.pixKey && (provider !== 'custom' || !details.pixKey)) {
        if (details.pixKey !== integration.pixKey) details.pixKeyType = guessPixKeyType(integration.pixKey);
        details.pixKey = integration.pixKey;
      }

      const customName =
        typeof customDetails.label === 'string' && customDetails.label.trim()
          ? customDetails.label.trim()
          : typeof customDetails.name === 'string' && customDetails.name.trim()
            ? customDetails.name.trim()
            : null;
      const displayName = customName || `${meta.name} (${integration.name})`;

      if (!method) {
        method = methodRepo.create({
          name: displayName,
          code: methodCode,
          type,
          description:
            typeof customDetails.instructions === 'string' && customDetails.instructions.trim()
              ? String(customDetails.instructions).trim()
              : `Sincronizado automaticamente pela integração ${integration.name}`,
          fee: 0,
          feeType: 'percent',
          maxInstallments: type === 'credit' ? 12 : 1,
          daysToReceive: type === 'pix' || type === 'cash' ? 0 : 30,
          isActive: true,
          paymentIntegrationId: integration.id,
          details,
        });
      } else {
        method.paymentIntegrationId = integration.id;
        method.type = type;
        method.isActive = true;
        method.details = details;
        method.name = displayName;
        if (typeof customDetails.instructions === 'string' && customDetails.instructions.trim()) {
          method.description = String(customDetails.instructions).trim();
        }
        if (!method.code) method.code = methodCode;
      }

      synced.push(await methodRepo.save(method));
    }

    // Desativa métodos desta integração cujo tipo não está mais habilitado
    const allLinked = await methodRepo.find({ where: { paymentIntegrationId: integration.id } });
    for (const m of allLinked) {
      if (!enabled.includes(m.type) && m.isActive) {
        m.isActive = false;
        await methodRepo.save(m);
      }
    }

    logger.info('[ActivePaymentGatewayService] Métodos sincronizados', {
      integrationId: integration.id,
      provider,
      enabled,
      count: synced.length,
    });

    return synced;
  }

  /** Garante dinheiro/transferência para PDV e reservas (sem tela separada). */
  static async ensureManualHotelMethods(): Promise<void> {
    await this.ready();
    const methodRepo = AppDataSource.getRepository(PaymentMethod);
    for (const meta of MANUAL_METHODS) {
      const existing = await methodRepo
        .createQueryBuilder('m')
        .where('(m.code = :code OR m.type = :type)', { code: meta.code, type: meta.type })
        .andWhere('m.payment_integration_id IS NULL')
        .getOne();
      if (!existing) {
        await methodRepo.save(
          methodRepo.create({
            name: meta.name,
            code: meta.code,
            type: meta.type,
            description: 'Método local do hotel (sempre disponível)',
            fee: 0,
            feeType: 'percent',
            maxInstallments: 1,
            daysToReceive: 0,
            isActive: true,
            paymentIntegrationId: null,
            details: { source: 'hotel_manual' },
          })
        );
      }
    }
  }

  /**
   * Chave do PIX estático (QR fixo) seguindo a Integração de Pagamentos ativa:
   * gateway (Efí etc.) → "Chave PIX (recebedor)" da integração; Personalizada → chave do método PIX dela.
   * Sem integração ativa, usa o primeiro método PIX ativo (cadastros antigos).
   */
  static async resolveStaticPixKey(): Promise<string> {
    await this.ready();
    const methodRepo = AppDataSource.getRepository(PaymentMethod);
    const active = await this.getActiveIntegration();
    const isPix = (m: PaymentMethod) =>
      String(m.type || '').toLowerCase() === 'pix' || ['pix', 'custom_pix'].includes(String(m.code || '').toLowerCase());

    if (active) {
      const integrationKey = String(active.pixKey || '').trim();
      if (active.provider !== 'custom' && integrationKey) return integrationKey;
      const methods = await methodRepo.find({ where: { paymentIntegrationId: active.id, isActive: true }, order: { id: 'ASC' } });
      return pixKeyFromDetails(methods.find(isPix)?.details) || integrationKey;
    }

    const methods = await methodRepo.find({ where: { isActive: true }, order: { id: 'ASC' } });
    return pixKeyFromDetails(methods.find(isPix)?.details);
  }

  /** Opções públicas unificadas (menu /pedir, booking, webcheckin, etc.). */
  static async getPublicPaymentOptions(): Promise<{
    provider: string | null;
    integrationId: number | null;
    integrationName: string | null;
    pixAvailable: boolean;
    /** immediate = API (Efí); static = chave cadastrada na integração */
    pixMode: 'immediate' | 'static' | null;
    guestCheckoutAvailable: boolean;
    /** Métodos aceitos no checkout remoto (/pedir convidado) */
    guestCheckoutMethods: Array<{
      id: number;
      name: string;
      code: string | null;
      type: string;
      mode?: 'immediate' | 'static' | 'manual';
    }>;
    enabledMethodTypes: string[];
    methods: Array<{ id: number; name: string; code: string | null; type: string }>;
  }> {
    await this.ready();
    const empty = {
      provider: null as string | null,
      integrationId: null as number | null,
      integrationName: null as string | null,
      pixAvailable: false,
      pixMode: null as 'immediate' | 'static' | null,
      guestCheckoutAvailable: false,
      guestCheckoutMethods: [] as Array<{
        id: number;
        name: string;
        code: string | null;
        type: string;
        mode?: 'immediate' | 'static' | 'manual';
      }>,
      enabledMethodTypes: [] as string[],
      methods: [] as Array<{ id: number; name: string; code: string | null; type: string }>,
    };

    const active = await this.getActiveIntegration();
    if (!active) return empty;

    const enabled = normalizeTypes(active.enabledMethodTypes, active.provider);
    const methods = await AppDataSource.getRepository(PaymentMethod).find({
      where: { paymentIntegrationId: active.id, isActive: true },
      order: { name: 'ASC' },
    });

    const pixEnabled = enabled.includes('pix');
    let pixAvailable = false;
    let pixMode: 'immediate' | 'static' | null = null;

    if (pixEnabled && active.provider === 'efi') {
      const { EfiPaymentService } = await import('./EfiPaymentService');
      if (await EfiPaymentService.isConfigured()) {
        pixAvailable = true;
        pixMode = 'immediate';
      }
    }

    if (pixEnabled && !pixAvailable) {
      if (await this.resolveStaticPixKey()) {
        pixAvailable = true;
        pixMode = 'static';
      }
    }

    const guestCheckoutMethods: Array<{
      id: number;
      name: string;
      code: string | null;
      type: string;
      mode?: 'immediate' | 'static' | 'manual';
    }> = [];

    if (pixAvailable) {
      const pixMethod = methods.find((m) => String(m.type).toLowerCase() === 'pix');
      guestCheckoutMethods.push({
        id: pixMethod?.id || 0,
        name: pixMethod?.name || 'PIX',
        code: pixMethod?.code || 'pix',
        type: 'pix',
        mode: pixMode || 'static',
      });
    }

    return {
      provider: active.provider,
      integrationId: active.id,
      integrationName: active.name,
      pixAvailable,
      pixMode,
      guestCheckoutAvailable: guestCheckoutMethods.length > 0,
      guestCheckoutMethods,
      enabledMethodTypes: enabled,
      methods: methods.map((m) => ({
        id: m.id,
        name: m.name,
        code: m.code,
        type: m.type,
      })),
    };
  }
}
