import { AppDataSource } from '@/config/database';
import { logger } from '@/utils/logger';
import { ensurePaymentMethodGatewayLinkSchema } from './ensurePaymentMethodGatewayLinkSchema';

let schemaReady = false;

/** Garante a tabela payment_integrations (Efí, Cielo, etc.). Idempotente. */
export async function ensurePaymentIntegrationSchema(): Promise<void> {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }

  // Sempre executa CREATE IF NOT EXISTS (barato e seguro em multi-instância / serverless).
  // Não confiar só em schemaReady em memória.
  try {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS payment_integrations (
        id INT NOT NULL AUTO_INCREMENT,
        uuid VARCHAR(36) NOT NULL,
        provider VARCHAR(50) NOT NULL,
        name VARCHAR(255) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 0,
        sandbox TINYINT(1) NOT NULL DEFAULT 1,
        client_id VARCHAR(512) NULL,
        client_secret VARCHAR(512) NULL,
        pix_key VARCHAR(255) NULL,
        certificate_path VARCHAR(512) NULL,
        certificate_password VARCHAR(255) NULL,
        charge_expiration_seconds INT NOT NULL DEFAULT 3600,
        config JSON NULL,
        enabled_method_types JSON NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_payment_integrations_uuid (uuid),
        KEY idx_payment_integrations_provider (provider)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const rows = await AppDataSource.query(`SHOW TABLES LIKE 'payment_integrations'`);
    if (!rows || rows.length === 0) {
      schemaReady = false;
      throw new Error('Tabela payment_integrations não foi criada (verifique permissões CREATE no MySQL).');
    }

    // Colunas de vínculo (ALTER em bases já existentes)
    await ensurePaymentMethodGatewayLinkSchema().catch((e) => {
      logger.warn('[ensurePaymentIntegrationSchema] Link schema pending', e);
    });

    schemaReady = true;
  } catch (e) {
    schemaReady = false;
    logger.error('[ensurePaymentIntegrationSchema] Falha ao criar/verificar tabela', e);
    throw e;
  }
}

export function isPaymentIntegrationSchemaReady(): boolean {
  return schemaReady;
}
