import { AppDataSource } from '@/config/database';
import { logger } from '@/utils/logger';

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

export async function ensureProductSchema(): Promise<void> {
  try {
    await addColumnIfMissing(
      'products',
      'deleted_at',
      'deleted_at DATETIME NULL DEFAULT NULL AFTER updated_at',
    );
    await addColumnIfMissing(
      'products',
      'is_featured',
      'is_featured TINYINT(1) NOT NULL DEFAULT 0 AFTER status',
    );
    await addColumnIfMissing(
      'products',
      'is_promotion',
      'is_promotion TINYINT(1) NOT NULL DEFAULT 0 AFTER is_featured',
    );
    await addColumnIfMissing(
      'products',
      'property_id',
      'property_id INT NULL DEFAULT NULL AFTER category_id',
    );
  } catch (error) {
    logger.error('[ensureProductSchema] Falha ao garantir schema de products', error);
  }
}
