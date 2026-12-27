import { AppDataSource } from '@/config/database';

let ensured = false;

/** Contrato assinado no cadastro: snapshot do texto aceito (com hash) + traço da assinatura + status dos e-mails. */
const CONTRACT_COLUMNS: [string, string][] = [
  ['contract_version', 'VARCHAR(40) NULL'],
  ['contract_signed_at', 'DATETIME NULL'],
  ['contract_signer_name', 'VARCHAR(255) NULL'],
  ['contract_signature_url', 'VARCHAR(500) NULL'],
  ['contract_snapshot', 'MEDIUMTEXT NULL'],
  ['contract_hash', 'CHAR(64) NULL'],
  ['emails_sent_at', 'DATETIME NULL'],
  ['email_error', 'VARCHAR(500) NULL'],
];

export async function ensureGuestPortalRegistrationSchema(): Promise<void> {
  if (ensured) return;
  try {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guest_portal_registrations (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        guest_id INT UNSIGNED NOT NULL,
        property_id INT UNSIGNED NULL,
        rg_number VARCHAR(30) NULL,
        rg_issuer VARCHAR(30) NULL,
        rg_state VARCHAR(2) NULL,
        document_front_url VARCHAR(500) NULL,
        document_back_url VARCHAR(500) NULL,
        selfie_url VARCHAR(500) NULL,
        travel_purpose VARCHAR(40) NULL,
        status ENUM('pending_review','approved','rejected') NOT NULL DEFAULT 'pending_review',
        review_notes VARCHAR(500) NULL,
        reviewed_by INT UNSIGNED NULL,
        reviewed_at DATETIME NULL,
        consent_at DATETIME NOT NULL,
        ip VARCHAR(64) NULL,
        user_agent VARCHAR(255) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_guest_portal_reg_guest (guest_id),
        KEY idx_guest_portal_reg_status (status, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    const existing = await AppDataSource.query(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'guest_portal_registrations'`,
    );
    const have = new Set((existing as { name: string }[]).map((c) => c.name));
    for (const [name, ddl] of CONTRACT_COLUMNS) {
      if (!have.has(name)) {
        await AppDataSource.query(`ALTER TABLE guest_portal_registrations ADD COLUMN ${name} ${ddl}`);
      }
    }
    ensured = true;
  } catch (error) {
    console.error('[ensureGuestPortalRegistrationSchema] Falha:', error);
  }
}
