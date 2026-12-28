import { AppDataSource } from '@/config/database';

async function addColumnIfMissing(table: string, column: string, ddl: string): Promise<void> {
  const rows = await AppDataSource.query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (Number(rows?.[0]?.c || 0) === 0) {
    await AppDataSource.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

export async function ensureGuestOrderSchema(): Promise<void> {
  try {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guest_orders (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        uuid VARCHAR(36) NOT NULL,
        order_number VARCHAR(40) NOT NULL,
        property_id INT UNSIGNED NOT NULL,
        unit_id INT UNSIGNED NULL,
        unit_number VARCHAR(50) NULL,
        guest_name VARCHAR(255) NOT NULL,
        guest_phone VARCHAR(40) NULL,
        items_json JSON NOT NULL,
        total_amount DECIMAL(12,2) NOT NULL,
        status ENUM('pending_payment','awaiting_proof','paid','preparing','delivered','cancelled')
          NOT NULL DEFAULT 'pending_payment',
        pix_provider VARCHAR(20) NULL,
        pix_txid VARCHAR(100) NULL,
        pix_br_code TEXT NULL,
        transaction_id INT UNSIGNED NULL,
        notes TEXT NULL,
        paid_at DATETIME NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_guest_orders_uuid (uuid),
        UNIQUE KEY uq_guest_orders_number (order_number),
        KEY idx_guest_orders_property (property_id),
        KEY idx_guest_orders_status (status),
        KEY idx_guest_orders_txid (pix_txid)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await addColumnIfMissing(
      'guest_orders',
      'reservation_id',
      'reservation_id INT UNSIGNED NULL AFTER property_id',
    );
    await addColumnIfMissing(
      'guest_orders',
      'guest_id',
      'guest_id INT UNSIGNED NULL AFTER reservation_id',
    );
    await addColumnIfMissing(
      'guest_orders',
      'charge_type',
      `charge_type ENUM('pix','room') NOT NULL DEFAULT 'pix' AFTER status`,
    );

    // Status para fila: cliente confirmou PIX e aguarda validação do comprovante no bar
    try {
      await AppDataSource.query(`
        ALTER TABLE guest_orders
        MODIFY COLUMN status
          ENUM('pending_payment','awaiting_proof','paid','preparing','delivered','cancelled')
          NOT NULL DEFAULT 'pending_payment'
      `);
    } catch (e) {
      console.warn('[ensureGuestOrderSchema] ALTER status enum:', e);
    }

    await addColumnIfMissing(
      'guest_orders',
      'proof_url',
      'proof_url TEXT NULL AFTER notes',
    );
    await addColumnIfMissing(
      'guest_orders',
      'proof_ai_status',
      `proof_ai_status ENUM('none','matched','mismatch','inconclusive','error') NOT NULL DEFAULT 'none' AFTER proof_url`,
    );
    await addColumnIfMissing(
      'guest_orders',
      'proof_ai_json',
      'proof_ai_json JSON NULL AFTER proof_ai_status',
    );
    // 1 = estoque já baixado (ao entrar em awaiting_proof / room charge); cancelar devolve
    await addColumnIfMissing(
      'guest_orders',
      'stock_reserved',
      'stock_reserved TINYINT(1) NOT NULL DEFAULT 0 AFTER proof_ai_json',
    );

    // App mobile (app.unistays.com.br): cartão na entrega, etapas finas do pedido e local de entrega
    try {
      await AppDataSource.query(`
        ALTER TABLE guest_orders
        MODIFY COLUMN charge_type ENUM('pix','room','card') NOT NULL DEFAULT 'pix'
      `);
    } catch (e) {
      console.warn('[ensureGuestOrderSchema] ALTER charge_type enum:', e);
    }
    await addColumnIfMissing('guest_orders', 'app_stage', 'app_stage TINYINT UNSIGNED NULL AFTER stock_reserved');
    await addColumnIfMissing('guest_orders', 'app_meta', 'app_meta JSON NULL AFTER app_stage');
    await addColumnIfMissing(
      'guest_orders',
      'app_visitor_token',
      'app_visitor_token VARCHAR(64) NULL AFTER app_meta, ADD KEY idx_guest_orders_visitor (app_visitor_token)',
    );
    // Cancelamento: quem cancelou (guest | staff), motivo e quando
    await addColumnIfMissing('guest_orders', 'cancelled_by', 'cancelled_by VARCHAR(20) NULL AFTER app_visitor_token');
    await addColumnIfMissing('guest_orders', 'cancel_reason', 'cancel_reason VARCHAR(200) NULL AFTER cancelled_by');
    await addColumnIfMissing('guest_orders', 'cancelled_at', 'cancelled_at DATETIME NULL AFTER cancel_reason');
  } catch (error) {
    console.error('[ensureGuestOrderSchema] Falha:', error);
  }
}
