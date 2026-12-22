import { AppDataSource } from '@/config/database';

const ROUTE = '/guest-orders';

async function grantFromFinancial(pageId: number): Promise<void> {
  const financial = await AppDataSource.query(`SELECT id FROM pages WHERE route = ? LIMIT 1`, [
    '/financial',
  ]);
  const financialId = financial?.[0]?.id;
  if (financialId) {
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
      [pageId, financialId],
    );
    return;
  }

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

/**
 * Página admin de pedidos do cardápio, no grupo Gestão.
 */
export async function ensureGuestOrdersAdminPage(): Promise<void> {
  try {
    const gestao = await AppDataSource.query(
      `SELECT id FROM page_groups WHERE title = ? LIMIT 1`,
      ['Gestão'],
    );
    const groupId = gestao?.[0]?.id ? Number(gestao[0].id) : null;
    if (!groupId) {
      console.warn('[ensureGuestOrdersAdminPage] Grupo Gestão não encontrado.');
      return;
    }

    const existing = await AppDataSource.query(
      `SELECT id, group_id FROM pages WHERE route = ? ORDER BY id ASC`,
      [ROUTE],
    );

    if (Array.isArray(existing) && existing.length > 1) {
      const keepId = Number(existing[0].id);
      const extraIds = existing.slice(1).map((row: { id: number }) => Number(row.id));
      for (const extraId of extraIds) {
        await AppDataSource.query(`DELETE FROM group_page_permissions WHERE page_id = ?`, [extraId]);
        await AppDataSource.query(`DELETE FROM pages WHERE id = ?`, [extraId]);
      }
      existing.splice(1);
      existing[0].id = keepId;
    }

    let pageId: number | null = existing?.[0]?.id ? Number(existing[0].id) : null;

    if (pageId) {
      if (Number(existing[0].group_id) !== groupId) {
        await AppDataSource.query(`UPDATE pages SET group_id = ?, title = ?, icon = ? WHERE id = ?`, [
          groupId,
          'Pedidos',
          'ClipboardList',
          pageId,
        ]);
      }
    } else {
      const maxOrder = await AppDataSource.query(
        `SELECT COALESCE(MAX(order_index), 0) AS m FROM pages WHERE group_id = ?`,
        [groupId],
      );
      const orderIndex = Number(maxOrder?.[0]?.m || 0) + 1;
      await AppDataSource.query(
        `
        INSERT INTO pages (group_id, title, route, icon, badge, order_index)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
        [groupId, 'Pedidos', ROUTE, 'ClipboardList', 'Ao vivo', orderIndex],
      );
      const created = await AppDataSource.query(`SELECT id FROM pages WHERE route = ? LIMIT 1`, [ROUTE]);
      pageId = created?.[0]?.id ? Number(created[0].id) : null;
    }

    if (!pageId) {
      console.warn('[ensureGuestOrdersAdminPage] Página sem id.');
      return;
    }

    await grantFromFinancial(pageId);
    console.log('[ensureGuestOrdersAdminPage] Página "Pedidos" registrada em Gestão.');
  } catch (error) {
    console.error('[ensureGuestOrdersAdminPage] Falha ao registrar página:', error);
  }
}
