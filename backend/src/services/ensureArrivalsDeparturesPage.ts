import { AppDataSource } from '@/config/database';

/**
 * Garante a página "Chegadas e Saídas" no menu dinâmico (tabela pages)
 * e libera permissão básica para grupos que já acessam Reservas.
 */
export async function ensureArrivalsDeparturesPage(): Promise<void> {
  try {
    const existing = await AppDataSource.query(
      `SELECT id FROM pages WHERE route = ? LIMIT 1`,
      ['/arrivals-departures']
    );
    if (Array.isArray(existing) && existing.length > 0) {
      return;
    }

    // Preferir o mesmo grupo do menu de Reservas
    const reservationPages = await AppDataSource.query(
      `SELECT group_id, order_index FROM pages WHERE route = ? LIMIT 1`,
      ['/reservations']
    );

    let groupId: number | null =
      Array.isArray(reservationPages) && reservationPages[0]?.group_id
        ? Number(reservationPages[0].group_id)
        : null;
    let orderIndex =
      Array.isArray(reservationPages) && reservationPages[0]?.order_index != null
        ? Number(reservationPages[0].order_index) + 1
        : 10;

    if (!groupId) {
      const groups = await AppDataSource.query(
        `SELECT id FROM page_groups ORDER BY order_index ASC LIMIT 1`
      );
      if (!Array.isArray(groups) || !groups[0]?.id) {
        console.warn(
          '[ensureArrivalsDeparturesPage] Nenhum page_group encontrado — página não criada.'
        );
        return;
      }
      groupId = Number(groups[0].id);
    }

    const insert = await AppDataSource.query(
      `
      INSERT INTO pages (group_id, title, route, icon, badge, order_index)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      [groupId, 'Chegadas e Saídas', '/arrivals-departures', 'PlaneLanding', null, orderIndex]
    );

    const pageId = insert?.insertId;
    if (!pageId) {
      console.warn('[ensureArrivalsDeparturesPage] Insert sem insertId');
      return;
    }

    // Liberar para grupos que já têm acesso a /reservations
    const reservationPageRows = await AppDataSource.query(
      `SELECT id FROM pages WHERE route = ? LIMIT 1`,
      ['/reservations']
    );
    const reservationPageId = reservationPageRows?.[0]?.id;

    if (reservationPageId) {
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
        [pageId, reservationPageId]
      );
    } else {
      // Fallback: liberar leitura para todos os grupos
      await AppDataSource.query(
        `
        INSERT INTO group_page_permissions
          (group_id, page_id, can_read, can_create, can_update, can_delete)
        SELECT ug.id, ?, 1, 1, 1, 1
        FROM user_groups ug
        ON DUPLICATE KEY UPDATE can_read = 1
      `,
        [pageId]
      );
    }

    console.log(
      '[ensureArrivalsDeparturesPage] Página "Chegadas e Saídas" registrada no menu.'
    );
  } catch (error) {
    console.error('[ensureArrivalsDeparturesPage] Falha ao registrar página:', error);
  }
}
