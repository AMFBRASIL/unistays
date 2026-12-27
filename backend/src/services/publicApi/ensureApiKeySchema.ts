import { AppDataSource } from '@/config/database';

let ensured = false;

export async function ensureApiKeySchema(): Promise<void> {
  if (ensured) return;
  try {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS api_keys (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        uuid VARCHAR(36) NOT NULL,
        name VARCHAR(120) NOT NULL,
        description VARCHAR(500) NULL,
        environment ENUM('production','sandbox') NOT NULL DEFAULT 'production',
        key_prefix VARCHAR(32) NOT NULL,
        key_hash CHAR(64) NOT NULL,
        key_last4 VARCHAR(8) NOT NULL,
        permissions JSON NOT NULL,
        property_ids JSON NULL,
        allowed_ips JSON NULL,
        require_user_token TINYINT(1) NOT NULL DEFAULT 1,
        rate_limit INT UNSIGNED NOT NULL DEFAULT 120,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        expires_at DATETIME NULL,
        last_used_at DATETIME NULL,
        last_used_ip VARCHAR(64) NULL,
        total_requests BIGINT UNSIGNED NOT NULL DEFAULT 0,
        rotated_at DATETIME NULL,
        created_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        deleted_at DATETIME NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_api_keys_uuid (uuid),
        UNIQUE KEY uq_api_keys_hash (key_hash),
        KEY idx_api_keys_prefix (key_prefix),
        KEY idx_api_keys_active (is_active)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS api_request_logs (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        api_key_id INT UNSIGNED NULL,
        endpoint_id VARCHAR(60) NULL,
        method VARCHAR(10) NOT NULL,
        path VARCHAR(255) NOT NULL,
        status_code SMALLINT UNSIGNED NOT NULL,
        duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
        ip VARCHAR(64) NULL,
        user_agent VARCHAR(255) NULL,
        error VARCHAR(255) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_api_logs_key_created (api_key_id, created_at),
        KEY idx_api_logs_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS service_requests (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        uuid VARCHAR(36) NOT NULL,
        guest_id INT UNSIGNED NOT NULL,
        reservation_id INT UNSIGNED NULL,
        category ENUM('housekeeping','maintenance','roomservice','concierge','transport','other') NOT NULL DEFAULT 'other',
        description TEXT NOT NULL,
        status ENUM('pending','in_progress','completed','cancelled') NOT NULL DEFAULT 'pending',
        priority ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
        staff_notes TEXT NULL,
        created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        deleted_at DATETIME(6) NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_service_requests_uuid (uuid),
        KEY idx_service_requests_guest (guest_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const extraColumns: Array<[string, string, string]> = [
      ['api_request_logs', 'request_id', 'request_id VARCHAR(36) NULL AFTER id'],
      ['api_keys', 'secret_enc', 'secret_enc VARCHAR(255) NULL AFTER key_last4'],
      ['api_keys', 'revealed_at', 'revealed_at DATETIME NULL AFTER rotated_at'],
      ['api_keys', 'revealed_by', 'revealed_by INT UNSIGNED NULL AFTER revealed_at'],
    ];
    for (const [table, name, ddl] of extraColumns) {
      const exists = await AppDataSource.query(
        `SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        [table, name],
      );
      if (!exists?.length) {
        try {
          await AppDataSource.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
        } catch (error: any) {
          if (!String(error?.message || '').toLowerCase().includes('duplicate column')) throw error;
        }
      }
    }

    await AppDataSource.query(
      `DELETE FROM api_request_logs WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)`,
    );
    ensured = true;
  } catch (error) {
    console.error('[ensureApiKeySchema] Falha:', error);
  }
}
