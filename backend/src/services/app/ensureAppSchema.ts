import { AppDataSource } from '@/config/database';
import { ensureGuestOrderSchema } from '@/services/ensureGuestOrderSchema';
import { createGuestServiceTables } from '@/services/guestServices/guestServiceSchema';

let ensured: Promise<void> | null = null;

/** Tabelas do app mobile (app.unistays.com.br): solicitações, conversas, avaliações e termos de entrada/saída. */
export function ensureAppSchema(): Promise<void> {
  if (!ensured) {
    ensured = createTables().catch((error) => {
      ensured = null;
      throw error;
    });
  }
  return ensured;
}

async function createTables(): Promise<void> {
  await ensureGuestOrderSchema();

  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS app_requests (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      uuid VARCHAR(36) NOT NULL,
      property_id INT UNSIGNED NOT NULL,
      guest_id INT UNSIGNED NULL,
      reservation_id INT UNSIGNED NULL,
      visitor_token VARCHAR(64) NULL,
      requester_name VARCHAR(160) NULL,
      category VARCHAR(80) NOT NULL,
      description TEXT NOT NULL,
      location VARCHAR(120) NULL,
      quantity INT UNSIGNED NULL,
      preferred_time VARCHAR(10) NULL,
      photo_url TEXT NULL,
      status ENUM('received','in_progress','resolved','cancelled') NOT NULL DEFAULT 'received',
      priority ENUM('normal','high') NOT NULL DEFAULT 'normal',
      responsible VARCHAR(160) NULL,
      handled_by INT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_app_requests_uuid (uuid),
      KEY idx_app_requests_property (property_id, status),
      KEY idx_app_requests_guest (guest_id),
      KEY idx_app_requests_visitor (visitor_token)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS app_messages (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      property_id INT UNSIGNED NOT NULL,
      conversation_key VARCHAR(80) NOT NULL,
      guest_id INT UNSIGNED NULL,
      reservation_id INT UNSIGNED NULL,
      visitor_token VARCHAR(64) NULL,
      author_name VARCHAR(160) NULL,
      sender ENUM('guest','team') NOT NULL,
      user_id INT UNSIGNED NULL,
      body TEXT NOT NULL,
      read_by_team_at DATETIME NULL,
      read_by_guest_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_app_messages_conversation (property_id, conversation_key, id),
      KEY idx_app_messages_guest (guest_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS app_reviews (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      property_id INT UNSIGNED NOT NULL,
      guest_id INT UNSIGNED NOT NULL,
      reservation_id INT UNSIGNED NULL,
      guest_name VARCHAR(160) NOT NULL,
      rating TINYINT UNSIGNED NOT NULL,
      category VARCHAR(80) NOT NULL,
      comment TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_app_reviews_property (property_id, created_at),
      KEY idx_app_reviews_guest (guest_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS app_stay_terms (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      uuid VARCHAR(36) NOT NULL,
      property_id INT UNSIGNED NOT NULL,
      reservation_id INT UNSIGNED NULL,
      guest_id INT UNSIGNED NULL,
      type ENUM('check-in','check-out') NOT NULL,
      origin ENUM('guest','staff') NOT NULL,
      guest_name VARCHAR(160) NOT NULL,
      email VARCHAR(160) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      companions JSON NULL,
      photos JSON NULL,
      checklist JSON NULL,
      signature_url TEXT NOT NULL,
      created_by INT UNSIGNED NULL,
      ip VARCHAR(64) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_app_stay_terms_uuid (uuid),
      KEY idx_app_stay_terms_property (property_id, created_at),
      KEY idx_app_stay_terms_reservation (reservation_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await createGuestServiceTables();
}
