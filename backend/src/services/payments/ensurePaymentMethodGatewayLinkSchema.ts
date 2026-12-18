import { AppDataSource } from '@/config/database';
import { logger } from '@/utils/logger';

let ready = false;

async function columnExists(table: string, column: string): Promise<boolean> {
  const rows = await AppDataSource.query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows?.[0]?.c || 0) > 0;
}

/** Colunas de vínculo integração ↔ formas de pagamento. Idempotente. */
export async function ensurePaymentMethodGatewayLinkSchema(): Promise<void> {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }

  try {
    if (!(await columnExists('payment_integrations', 'enabled_method_types'))) {
      await AppDataSource.query(
        `ALTER TABLE payment_integrations ADD COLUMN enabled_method_types JSON NULL AFTER config`
      );
      logger.info('[ensurePaymentMethodGatewayLinkSchema] Coluna enabled_method_types criada');
    }

    if (!(await columnExists('payment_methods', 'payment_integration_id'))) {
      await AppDataSource.query(
        `ALTER TABLE payment_methods ADD COLUMN payment_integration_id INT NULL AFTER details`
      );
      await AppDataSource.query(
        `ALTER TABLE payment_methods ADD KEY idx_payment_methods_integration (payment_integration_id)`
      );
      logger.info('[ensurePaymentMethodGatewayLinkSchema] Coluna payment_integration_id criada');
    }

    ready = true;
  } catch (e) {
    ready = false;
    logger.error('[ensurePaymentMethodGatewayLinkSchema] Falha', e);
    throw e;
  }
}

export function isPaymentMethodGatewayLinkSchemaReady(): boolean {
  return ready;
}
