import { AppDataSource } from '@/config/database';

/**
 * Garante a página "Bar / Piscina" no menu dinâmico e permissões
 * (preferência: mesmo grupo do POS Terminal).
 */
export async function ensurePoolBarPage(): Promise<void> {
  try {
    const existing = await AppDataSource.query(`SELECT id FROM pages WHERE route = ? LIMIT 1`, [
      '/pool-bar',
    ]);
    if (Array.isArray(existing) && existing.length > 0) {
      return;
    }

    const posPages = await AppDataSource.query(
      `SELECT group_id, order_index FROM pages WHERE route = ? LIMIT 1`,
      ['/pos-terminal'],
    );

    let groupId: number | null =
      Array.isArray(posPages) && posPages[0]?.group_id ? Number(posPages[0].group_id) : null;
    let orderIndex =
      Array.isArray(posPages) && posPages[0]?.order_index != null
        ? Number(posPages[0].order_index) + 1
        : 20;

    if (!groupId) {
      const groups = await AppDataSource.query(
        `SELECT id FROM page_groups ORDER BY order_index ASC LIMIT 1`,
      );
      if (!Array.isArray(groups) || !groups[0]?.id) {
        console.warn('[ensurePoolBarPage] Nenhum page_group — página não criada.');
        return;
      }
      groupId = Number(groups[0].id);
    }

    const insert = await AppDataSource.query(
      `
      INSERT INTO pages (group_id, title, route, icon, badge, order_index)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      [groupId, 'Bar / Piscina', '/pool-bar', 'Waves', 'Pedidos', orderIndex],
    );

    const pageId = insert?.insertId;
    if (!pageId) {
      console.warn('[ensurePoolBarPage] Insert sem insertId');
      return;
    }

    const posPageRows = await AppDataSource.query(`SELECT id FROM pages WHERE route = ? LIMIT 1`, [
      '/pos-terminal',
    ]);
    const posPageId = posPageRows?.[0]?.id;

    if (posPageId) {
      await AppDataSource.query(
        `
        INSERT INTO group_page_permissions
          (group_id, page_id, can_read, can_create, can_update, can_delete)
        SELECT
          gpp.group_id,
          ?,
          gpp.can_read,
          gpp.can_create,
          gpp.can_update,
          gpp.can_delete
        FROM group_page_permissions gpp
        WHERE gpp.page_id = ?
        ON DUPLICATE KEY UPDATE
          can_read = VALUES(can_read),
          can_create = VALUES(can_create),
          can_update = VALUES(can_update),
          can_delete = VALUES(can_delete)
      `,
        [pageId, posPageId],
      );
    } else {
      await AppDataSource.query(
        `
        INSERT INTO group_page_permissions
          (group_id, page_id, can_read, can_create, can_update, can_delete)
        SELECT ug.id, ?, 1, 1, 1, 1
        FROM user_groups ug
        ON DUPLICATE KEY UPDATE can_read = 1
      `,
        [pageId],
      );
    }

    console.log('[ensurePoolBarPage] Página "Bar / Piscina" registrada no menu.');
  } catch (error) {
    console.error('[ensurePoolBarPage] Falha ao registrar página:', error);
  }
}
