import { AppDataSource } from '@/config/database';

/** Catálogo de serviços que o hóspede pode solicitar pelo app (Cadastros → Serviços do Hóspede). */

interface SeedService {
  key: string;
  name: string;
  description: string;
  icon: string;
  department: string;
  priority: 'normal' | 'high';
  askQuantity: boolean;
  maxQuantity: number;
  askTime: boolean;
  askPhoto: boolean;
  requireDescription: boolean;
  placeholder: string;
  etaMinutes: number | null;
  active: boolean;
}

/** Os 7 primeiros já existiam fixos no app; os demais entram inativos, como exemplos para revisar. */
const SEED: SeedService[] = [
  { key: 'ice', name: 'Gelo', description: 'Um refresco para os seus bons momentos', icon: 'ice', department: 'food', priority: 'normal', askQuantity: true, maxQuantity: 5, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Ex.: balde de gelo para bebidas', etaMinutes: 15, active: true },
  { key: 'towels', name: 'Toalhas', description: 'Toalhas limpas, entregues no apartamento', icon: 'bath', department: 'housekeeping', priority: 'normal', askQuantity: true, maxQuantity: 10, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Ex.: 2 de banho e 1 de rosto', etaMinutes: 20, active: true },
  { key: 'hygiene', name: 'Itens de higiene', description: 'Shampoo, sabonete e papel higiênico', icon: 'hygiene', department: 'housekeeping', priority: 'normal', askQuantity: true, maxQuantity: 10, askTime: true, askPhoto: false, requireDescription: true, placeholder: 'Quais itens você precisa?', etaMinutes: 20, active: true },
  { key: 'extra-cleaning', name: 'Limpeza extra', description: 'Mais conforto para o seu apartamento', icon: 'cleaning', department: 'housekeeping', priority: 'normal', askQuantity: false, maxQuantity: 1, askTime: true, askPhoto: true, requireDescription: false, placeholder: 'Alguma área precisa de mais atenção?', etaMinutes: 60, active: true },
  { key: 'bed-linen', name: 'Roupas de cama', description: 'Lençóis e roupas de cama fresquinhos', icon: 'bed', department: 'housekeeping', priority: 'normal', askQuantity: true, maxQuantity: 6, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Ex.: troca de lençol da cama de casal', etaMinutes: 30, active: true },
  { key: 'maintenance', name: 'Manutenção', description: 'Estamos aqui para resolver qualquer imprevisto', icon: 'maintenance', department: 'maintenance', priority: 'high', askQuantity: false, maxQuantity: 1, askTime: true, askPhoto: true, requireDescription: true, placeholder: 'O que está acontecendo? Uma foto ajuda bastante.', etaMinutes: 45, active: true },
  { key: 'other', name: 'Outras solicitações', description: 'Dúvidas, pedidos ou algo especial', icon: 'message', department: 'reception', priority: 'normal', askQuantity: false, maxQuantity: 1, askTime: true, askPhoto: true, requireDescription: true, placeholder: 'Como podemos ajudar?', etaMinutes: null, active: true },
  { key: 'pillow', name: 'Travesseiro extra', description: 'Para uma noite ainda mais confortável', icon: 'cloud', department: 'housekeeping', priority: 'normal', askQuantity: true, maxQuantity: 4, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Prefere mais alto ou mais baixo?', etaMinutes: 20, active: false },
  { key: 'crib', name: 'Berço', description: 'Um cantinho seguro para o seu bebê', icon: 'baby', department: 'housekeeping', priority: 'normal', askQuantity: false, maxQuantity: 1, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Qual a idade do bebê?', etaMinutes: 40, active: false },
  { key: 'luggage', name: 'Ajuda com bagagem', description: 'A equipe leva suas malas até o destino', icon: 'luggage', department: 'reception', priority: 'normal', askQuantity: true, maxQuantity: 10, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Quantas malas e para onde?', etaMinutes: 15, active: false },
  { key: 'late-checkout', name: 'Late check-out', description: 'Consulte a saída após o horário padrão', icon: 'clock', department: 'reception', priority: 'normal', askQuantity: false, maxQuantity: 1, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Até que horas gostaria de ficar?', etaMinutes: null, active: false },
  { key: 'wake-up', name: 'Despertar', description: 'Chamamos você no horário combinado', icon: 'alarm', department: 'reception', priority: 'normal', askQuantity: false, maxQuantity: 1, askTime: true, askPhoto: false, requireDescription: false, placeholder: 'Alguma observação?', etaMinutes: null, active: false },
];

async function addColumnIfMissing(table: string, column: string, definition: string): Promise<void> {
  const rows = await AppDataSource.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column],
  );
  if (rows?.length) return;
  try {
    await AppDataSource.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  } catch (error) {
    // Outra instância pode ter criado a coluna ao mesmo tempo.
    if ((error as { code?: string })?.code !== 'ER_DUP_FIELDNAME') throw error;
  }
}

/** Chamado por ensureAppSchema, depois que app_requests existe. */
export async function createGuestServiceTables(): Promise<void> {
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS guest_services (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      seed_key VARCHAR(40) NULL,
      name VARCHAR(80) NOT NULL,
      description VARCHAR(160) NOT NULL DEFAULT '',
      icon VARCHAR(40) NOT NULL DEFAULT 'bell',
      department VARCHAR(40) NOT NULL DEFAULT 'reception',
      priority ENUM('normal','high') NOT NULL DEFAULT 'normal',
      property_ids JSON NULL,
      audience ENUM('all','guest') NOT NULL DEFAULT 'all',
      ask_quantity TINYINT(1) NOT NULL DEFAULT 0,
      max_quantity INT UNSIGNED NOT NULL DEFAULT 10,
      ask_time TINYINT(1) NOT NULL DEFAULT 1,
      ask_photo TINYINT(1) NOT NULL DEFAULT 0,
      require_description TINYINT(1) NOT NULL DEFAULT 0,
      description_placeholder VARCHAR(160) NULL,
      eta_minutes INT UNSIGNED NULL,
      available_days JSON NULL,
      available_from VARCHAR(5) NULL,
      available_to VARCHAR(5) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_by INT UNSIGNED NULL,
      updated_by INT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      deleted_at DATETIME NULL,
      PRIMARY KEY (id),
      UNIQUE KEY uq_guest_services_seed (seed_key),
      KEY idx_guest_services_list (deleted_at, is_active, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await addColumnIfMissing('app_requests', 'service_id', 'INT UNSIGNED NULL');
  await addColumnIfMissing('app_requests', 'department', 'VARCHAR(40) NULL');

  // Conta também os excluídos: se a equipe apagar tudo, os exemplos não voltam.
  const count = await AppDataSource.query(`SELECT COUNT(*) AS total FROM guest_services`);
  if (Number(count?.[0]?.total) > 0) return;

  const values = SEED.map((s, index) => [
    s.key, s.name, s.description, s.icon, s.department, s.priority, s.askQuantity ? 1 : 0, s.maxQuantity, s.askTime ? 1 : 0,
    s.askPhoto ? 1 : 0, s.requireDescription ? 1 : 0, s.placeholder, s.etaMinutes, s.active ? 1 : 0, (index + 1) * 10,
  ]);
  await AppDataSource.query(
    `INSERT IGNORE INTO guest_services
       (seed_key, name, description, icon, department, priority, ask_quantity, max_quantity, ask_time,
        ask_photo, require_description, description_placeholder, eta_minutes, is_active, sort_order)
     VALUES ${values.map((row) => `(${row.map(() => '?').join(', ')})`).join(', ')}`,
    values.flat(),
  );
}
