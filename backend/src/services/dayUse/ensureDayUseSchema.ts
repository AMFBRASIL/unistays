import { AppDataSource } from '@/config/database';
import { ensureGuestPortalRegistrationSchema } from '@/services/guestPortal/ensureGuestPortalRegistrationSchema';

let ensured = false;

async function hasColumn(table: string, column: string): Promise<boolean> {
  const rows = await AppDataSource.query(
    `SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
}

export async function ensureDayUseSchema(): Promise<void> {
  if (ensured) return;
  try {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS day_use_settings (
        property_id INT UNSIGNED NOT NULL,
        enabled TINYINT(1) NOT NULL DEFAULT 0,
        open_time CHAR(5) NOT NULL DEFAULT '09:00',
        close_time CHAR(5) NOT NULL DEFAULT '18:00',
        available_days VARCHAR(20) NOT NULL DEFAULT '0,1,2,3,4,5,6',
        daily_capacity INT UNSIGNED NOT NULL DEFAULT 0,
        max_guests_per_booking INT UNSIGNED NOT NULL DEFAULT 10,
        min_advance_hours INT UNSIGNED NOT NULL DEFAULT 0,
        max_advance_days INT UNSIGNED NOT NULL DEFAULT 90,
        allow_same_day TINYINT(1) NOT NULL DEFAULT 1,
        same_day_cutoff CHAR(5) NULL,
        child_age_min TINYINT UNSIGNED NOT NULL DEFAULT 3,
        child_age_max TINYINT UNSIGNED NOT NULL DEFAULT 11,
        payment_mode ENUM('pix_on_signup','on_arrival') NOT NULL DEFAULT 'pix_on_signup',
        cancellation_policy ENUM('free','flexible','moderate','strict') NOT NULL DEFAULT 'flexible',
        cancellation_hours INT UNSIGNED NOT NULL DEFAULT 24,
        refund_percentage TINYINT UNSIGNED NOT NULL DEFAULT 100,
        rules_text TEXT NULL,
        updated_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (property_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS day_use_packages (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        property_id INT UNSIGNED NOT NULL,
        name VARCHAR(120) NOT NULL,
        description VARCHAR(600) NULL,
        includes_json TEXT NULL,
        pricing_type ENUM('per_person','per_group') NOT NULL DEFAULT 'per_person',
        price_adult DECIMAL(10,2) NOT NULL DEFAULT 0,
        price_child DECIMAL(10,2) NOT NULL DEFAULT 0,
        weekend_price_adult DECIMAL(10,2) NULL,
        weekend_price_child DECIMAL(10,2) NULL,
        group_size INT UNSIGNED NULL,
        min_people INT UNSIGNED NOT NULL DEFAULT 1,
        max_people INT UNSIGNED NULL,
        start_time CHAR(5) NULL,
        end_time CHAR(5) NULL,
        highlight TINYINT(1) NOT NULL DEFAULT 0,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_day_use_packages_property (property_id, is_active, sort_order)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS day_use_fees (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        property_id INT UNSIGNED NOT NULL,
        name VARCHAR(120) NOT NULL,
        description VARCHAR(300) NULL,
        charge_type ENUM('per_person','per_booking','percent') NOT NULL DEFAULT 'per_person',
        amount DECIMAL(10,2) NOT NULL DEFAULT 0,
        applies_to ENUM('all','adults') NOT NULL DEFAULT 'all',
        is_required TINYINT(1) NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_day_use_fees_property (property_id, is_active, sort_order)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS day_use_bookings (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        uuid CHAR(36) NOT NULL,
        booking_number VARCHAR(30) NOT NULL,
        property_id INT UNSIGNED NOT NULL,
        guest_id INT UNSIGNED NOT NULL,
        package_id INT UNSIGNED NULL,
        package_name VARCHAR(120) NOT NULL,
        visit_date DATE NOT NULL,
        adults INT UNSIGNED NOT NULL DEFAULT 1,
        children INT UNSIGNED NOT NULL DEFAULT 0,
        breakdown_json TEXT NULL,
        subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
        fees_total DECIMAL(10,2) NOT NULL DEFAULT 0,
        total_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
        status ENUM('pending_payment','paid','pay_on_arrival','cancelled') NOT NULL DEFAULT 'pending_payment',
        payment_mode VARCHAR(20) NOT NULL DEFAULT 'pix_on_signup',
        pix_provider VARCHAR(20) NULL,
        pix_txid VARCHAR(64) NULL,
        pix_br_code TEXT NULL,
        pix_created_at DATETIME NULL,
        transaction_id INT UNSIGNED NULL,
        paid_at DATETIME NULL,
        confirmed_by INT UNSIGNED NULL,
        cancelled_at DATETIME NULL,
        source VARCHAR(30) NOT NULL DEFAULT 'portal_signup',
        notes VARCHAR(500) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_day_use_bookings_uuid (uuid),
        KEY idx_day_use_bookings_date (property_id, visit_date, status),
        KEY idx_day_use_bookings_guest (guest_id, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await ensureGuestPortalRegistrationSchema();
    if (!(await hasColumn('guest_portal_registrations', 'stay_type'))) {
      await AppDataSource.query(
        `ALTER TABLE guest_portal_registrations ADD COLUMN stay_type VARCHAR(20) NULL AFTER travel_purpose`,
      );
    }

    ensured = true;
  } catch (error) {
    console.error('[ensureDayUseSchema] Falha:', error);
  }
}
