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
  } catch (error) {
    logger.error('[ensureProductSchema] Falha ao garantir deleted_at em products', error);
  }
}
