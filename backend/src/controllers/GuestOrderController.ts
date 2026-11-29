import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import QRCode from 'qrcode';
import { createStaticPix, hasError } from 'pix-utils';
import { AppDataSource } from '@/config/database';
import { AppError } from '@/middlewares/error.middleware';
import { PaymentService } from '@/services/payments/PaymentService';
import { PaymentMethod } from '@/entities/PaymentMethod.entity';
import { Transaction, TransactionStatus, TransactionType } from '@/entities/Transaction.entity';
import { Reservation, ReservationStatus } from '@/entities/Reservation.entity';
import { ensureGuestOrderSchema } from '@/services/ensureGuestOrderSchema';
import type { GuestAuthRequest } from '@/middlewares/guestAuth.middleware';

type OrderItemInput = { productId: number; quantity: number };

function slugify(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function classifyBucket(categoryName: string | null | undefined): 'bebidas' | 'alimentos' | 'outros' {
  const n = String(categoryName || '').toLowerCase();
  if (/bebid|drink|bar|cervej|vinho|refri|água|agua|suco|café|cafe|chopp|whisky|drink|coquetel/.test(n)) {
    return 'bebidas';
  }
  if (/aliment|comida|food|lanche|prato|sobremesa|snack|pizza|hamb|sandu|refei|petisco|doce|salgado/.test(n)) {
    return 'alimentos';
  }
  return 'outros';
}

export class GuestOrderController {
  private schemaReady = false;

  private async ensureSchema() {
    if (this.schemaReady) return;
    await ensureGuestOrderSchema();
    this.schemaReady = true;
  }

  private async resolveProperty(opts: { propertyId?: number; slug?: string }) {
    if (opts.propertyId && !Number.isNaN(opts.propertyId)) {
      const props = await AppDataSource.query(
        `SELECT id, name, city, logo, images, settings FROM properties WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [opts.propertyId],
      );
      if (!props?.length) throw new AppError('Propriedade não encontrada.', 404);
      return props[0];
    }

    const rawSlug = String(opts.slug || '').trim();
    // Compat: /pedir/10 ainda resolve pelo ID numérico
    if (/^\d+$/.test(rawSlug)) {
      const byId = await AppDataSource.query(
        `SELECT id, name, city, logo, images, settings FROM properties WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [Number(rawSlug)],
      );
      if (byId?.length) return byId[0];
    }

    const slug = slugify(rawSlug);
    if (!slug) throw new AppError('Informe o slug ou ID da propriedade.', 400);

    const props = await AppDataSource.query(
      `SELECT id, name, city, logo, images, settings FROM properties
       WHERE deleted_at IS NULL
         AND (
           JSON_UNQUOTE(JSON_EXTRACT(settings, '$.guestOrderSlug')) = ?
           OR LOWER(REPLACE(REPLACE(REPLACE(name, ' ', '-'), '--', '-'), '--', '-')) = ?
         )
       LIMIT 1`,
      [slug, slug],
    );
    if (!props?.length) throw new AppError('Empreendimento não encontrado para este link.', 404);
    return props[0];
  }

  private parseSettings(raw: unknown): Record<string, any> {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    }
    return typeof raw === 'object' ? (raw as Record<string, any>) : {};
  }

  /** GET /public-orders/menu?slug= | propertyId= */
  async getMenu(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const propertyIdQ = parseInt(String(req.query.propertyId || ''), 10);
      const slug = String(req.query.slug || '').trim();
      const unitNumber = String(req.query.unitNumber || '').trim();

      const property = await this.resolveProperty({
        propertyId: propertyIdQ || undefined,
        slug: slug || undefined,
      });
      const propertyId = Number(property.id);
      const settings = this.parseSettings(property.settings);
      const guestOrderEnabled = settings.guestOrderEnabled !== false;
      if (!guestOrderEnabled) {
        throw new AppError('Pedidos públicos estão desativados para este empreendimento.', 403);
      }

      const orderSlug =
        String(settings.guestOrderSlug || '').trim() || slugify(String(property.name || `prop-${propertyId}`));

      let unit: { id: number; number: string; name: string | null } | null = null;
      if (unitNumber) {
        const units = await AppDataSource.query(
          `SELECT id, number, name FROM units
           WHERE property_id = ? AND number = ? AND deleted_at IS NULL LIMIT 1`,
          [propertyId, unitNumber],
        );
        if (!units?.length) throw new AppError(`Unidade "${unitNumber}" não encontrada nesta propriedade.`, 404);
        unit = { id: Number(units[0].id), number: String(units[0].number), name: units[0].name };
      }

      const products = await AppDataSource.query(
        `
        SELECT
          p.id,
          p.sku AS code,
          p.name,
          p.description,
          p.sale_price AS salePrice,
          p.image_url AS imageUrl,
          p.category_id AS categoryId,
          c.name AS categoryName,
          COALESCE((
            SELECT SUM(ii.current_stock)
            FROM inventory_items ii
            WHERE ii.deleted_at IS NULL
              AND ii.product_id = p.id
              AND ii.property_id = ?
          ), 0) AS stockQuantity,
          IFNULL(p.track_inventory, 1) AS trackStock
        FROM products p
        LEFT JOIN product_categories c ON c.id = p.category_id
        WHERE p.status = 'active'
          AND p.sale_price IS NOT NULL
          AND p.sale_price > 0
        ORDER BY c.name ASC, p.name ASC
      `,
        [propertyId],
      );

      const menu = (products || [])
        .map((row: any) => {
          const track = Number(row.trackStock) !== 0;
          const stock = Number(row.stockQuantity) || 0;
          if (track && stock <= 0) return null;
          const categoryName = row.categoryName ? String(row.categoryName) : null;
          return {
            id: Number(row.id),
            code: row.code,
            name: String(row.name),
            description: row.description || null,
            price: Number(row.salePrice),
            image: row.imageUrl
              ? typeof row.imageUrl === 'string' && row.imageUrl.startsWith('[')
                ? (() => {
                    try {
                      const arr = JSON.parse(row.imageUrl);
                      return Array.isArray(arr) && arr[0] ? String(arr[0]) : String(row.imageUrl);
                    } catch {
                      return String(row.imageUrl);
                    }
                  })()
                : String(row.imageUrl)
              : null,
            categoryId: row.categoryId != null ? Number(row.categoryId) : null,
            categoryName,
            bucket: classifyBucket(categoryName),
            stockQuantity: stock,
          };
        })
        .filter(Boolean);

      const categoriesMap = new Map<string, { id: number | null; name: string; bucket: string; count: number }>();
      for (const p of menu) {
        const key = p.categoryId != null ? `id:${p.categoryId}` : `name:${p.categoryName || 'outros'}`;
        const existing = categoriesMap.get(key);
        if (existing) existing.count += 1;
        else {
          categoriesMap.set(key, {
            id: p.categoryId,
            name: p.categoryName || 'Outros',
            bucket: p.bucket,
            count: 1,
          });
        }
      }

      res.json({
        success: true,
        data: {
          property: {
            id: Number(property.id),
            name: String(property.name),
            city: property.city || null,
            logo: property.logo || null,
            slug: orderSlug,
            guestOrderEnabled,
          },
          unit,
          categories: [...categoriesMap.values()],
          products: menu,
          pixAvailable: PaymentService.isPixImmediateAvailable(),
          publicUrlPath: `/pedir/${orderSlug}`,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /** POST /public-orders — cria pedido + gera PIX */
  async createOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();

      const propertyId = parseInt(String(req.body?.propertyId || ''), 10);
      const unitNumber = String(req.body?.unitNumber || '').trim();
      const guestName = String(req.body?.guestName || '').trim();
      const guestPhone = String(req.body?.guestPhone || '').trim() || null;
      const notes = String(req.body?.notes || '').trim() || null;
      const rawItems = Array.isArray(req.body?.items) ? (req.body.items as OrderItemInput[]) : [];

      const slug = String(req.body?.slug || '').trim();
      if ((!propertyId || Number.isNaN(propertyId)) && !slug) {
        throw new AppError('propertyId ou slug é obrigatório.', 400);
      }
      if (!guestName || guestName.length < 2) throw new AppError('Informe seu nome.', 400);
      if (!rawItems.length) throw new AppError('Adicione pelo menos um item.', 400);

      const property = await this.resolveProperty({
        propertyId: propertyId || undefined,
        slug: slug || undefined,
      });
      const resolvedPropertyId = Number(property.id);
      const propertyName = String(property.name);
      const settings = this.parseSettings(property.settings);
      if (settings.guestOrderEnabled === false) {
        throw new AppError('Pedidos públicos estão desativados para este empreendimento.', 403);
      }

      let unitId: number | null = null;
      let resolvedUnitNumber: string | null = unitNumber || null;
      if (unitNumber) {
        const units = await AppDataSource.query(
          `SELECT id, number, name FROM units
           WHERE property_id = ? AND number = ? AND deleted_at IS NULL LIMIT 1`,
          [resolvedPropertyId, unitNumber],
        );
        if (!units?.length) throw new AppError(`Unidade "${unitNumber}" não encontrada.`, 404);
        unitId = Number(units[0].id);
        resolvedUnitNumber = String(units[0].number);
      }

      const qtyByProduct = new Map<number, number>();
      for (const it of rawItems) {
        const pid = Number(it.productId);
        const qty = Math.floor(Number(it.quantity) || 0);
        if (!pid || qty < 1) continue;
        qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
      }
      if (!qtyByProduct.size) throw new AppError('Itens inválidos.', 400);

      const ids = [...qtyByProduct.keys()];
      const placeholders = ids.map(() => '?').join(',');
      const productRows = await AppDataSource.query(
        `
        SELECT p.id, p.name, p.sale_price AS salePrice, p.image_url AS imageUrl,
          IFNULL(p.track_inventory, 1) AS trackStock,
          COALESCE((
            SELECT SUM(ii.current_stock) FROM inventory_items ii
            WHERE ii.deleted_at IS NULL AND ii.product_id = p.id AND ii.property_id = ?
          ), 0) AS stockQuantity
        FROM products p
        WHERE p.status = 'active' AND p.id IN (${placeholders})
      `,
        [resolvedPropertyId, ...ids],
      );

      if (!productRows?.length || productRows.length !== ids.length) {
        throw new AppError('Um ou mais produtos não estão disponíveis.', 400);
      }

      const items: Array<{ productId: number; name: string; price: number; quantity: number; image?: string | null }> = [];
      let total = 0;
      for (const row of productRows) {
        const pid = Number(row.id);
        const qty = qtyByProduct.get(pid) || 0;
        const price = Number(row.salePrice) || 0;
        if (price <= 0) throw new AppError(`Produto "${row.name}" sem preço.`, 400);
        const track = Number(row.trackStock) !== 0;
        const stock = Number(row.stockQuantity) || 0;
        if (track && stock < qty) {
          throw new AppError(`Estoque insuficiente para "${row.name}".`, 400);
        }
        items.push({
          productId: pid,
          name: String(row.name),
          price,
          quantity: qty,
          image: row.imageUrl ? String(row.imageUrl) : null,
        });
        total += price * qty;
      }
      total = Math.round(total * 100) / 100;

      const orderUuid = uuidv4();
      const orderNumber = `GO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const placeLabel = resolvedUnitNumber ? `Unidade ${resolvedUnitNumber}` : 'Convidado';
      const description = `Pedido ${orderNumber} · ${placeLabel} · ${guestName}`.slice(0, 140);

      let provider: 'efi' | 'static' = 'efi';
      let txid: string | undefined;
      let brCode = '';

      if (PaymentService.isPixImmediateAvailable()) {
        const charge = await PaymentService.createPixImmediateCharge({
          amount: total,
          description,
          pagador: { nome: guestName },
          infoAdicionais: [
            resolvedUnitNumber ? { nome: 'Unidade', valor: resolvedUnitNumber.slice(0, 120) } : null,
            { nome: 'Pedido', valor: orderNumber.slice(0, 120) },
            { nome: 'Propriedade', valor: propertyName.slice(0, 120) },
          ].filter(Boolean) as { nome: string; valor: string }[],
        });
        brCode = charge.brCode;
        txid = charge.txid;
      } else {
        provider = 'static';
        const pmRepo = AppDataSource.getRepository(PaymentMethod);
        const methods = await pmRepo.find({ where: { isActive: true }, order: { id: 'ASC' } });
        const pixMethod = methods.find((m) => {
          const t = (m.type || '').toLowerCase();
          const c = (m.code || '').toLowerCase();
          return t === 'pix' || c === 'pix';
        });
        const details = pixMethod?.details as Record<string, unknown> | null | undefined;
        const rawKey = details?.pixKey ?? details?.pix_key ?? details?.key;
        const pixKey = rawKey != null ? String(rawKey).trim() : '';
        if (!pixKey) {
          throw new AppError(
            'PIX indisponível: configure Efí (EFI_GN_*) ou uma chave PIX em métodos de pagamento.',
            503,
          );
        }
        const staticPix = createStaticPix({
          merchantName: propertyName.slice(0, 25) || 'UniStays',
          merchantCity: 'BRASIL',
          pixKey,
          infoAdicional: orderNumber.slice(0, 40),
          transactionAmount: total,
        });
        if (hasError(staticPix)) {
          const errs = (staticPix as { errors?: string[] }).errors;
          throw new AppError(Array.isArray(errs) && errs.length ? errs.join('; ') : 'Erro ao gerar PIX.', 400);
        }
        brCode = staticPix.toBRCode();
      }

      const qrCodeDataUrl = await QRCode.toDataURL(brCode, { width: 320, margin: 2, errorCorrectionLevel: 'M' });

      await AppDataSource.query(
        `
        INSERT INTO guest_orders (
          uuid, order_number, property_id, unit_id, unit_number,
          guest_name, guest_phone, items_json, total_amount, status, charge_type,
          pix_provider, pix_txid, pix_br_code, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', 'pix', ?, ?, ?, ?)
      `,
        [
          orderUuid,
          orderNumber,
          resolvedPropertyId,
          unitId,
          resolvedUnitNumber,
          guestName,
          guestPhone,
          JSON.stringify(items),
          total,
          provider,
          txid || null,
          brCode,
          notes,
        ],
      );

      res.status(201).json({
        success: true,
        data: {
          orderUuid,
          orderNumber,
          status: 'pending_payment',
          chargeType: 'pix',
          total,
          guestName,
          unitNumber: resolvedUnitNumber,
          propertyName,
          items,
          pix: {
            provider,
            txid: txid || null,
            brCode,
            qrCodeDataUrl,
            amount: total,
            description,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /** GET /public-orders/my-stay?slug=|propertyId= — estadia ativa do hóspede logado */
  async getMyStay(req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const propertyIdQ = parseInt(String(req.query.propertyId || ''), 10);
      const slug = String(req.query.slug || '').trim();
      const property = await this.resolveProperty({
        propertyId: propertyIdQ || undefined,
        slug: slug || undefined,
      });
      const propertyId = Number(property.id);
      const guestId = Number(req.guestId);
      if (!guestId) throw new AppError('Hóspede não autenticado.', 401);

      const stay = await this.findActiveStay(guestId, propertyId);
      if (!stay) {
        res.json({
          success: true,
          data: { stay: null, message: 'Nenhuma estadia ativa neste empreendimento.' },
        });
        return;
      }

      res.json({
        success: true,
        data: {
          stay: {
            reservationId: stay.id,
            reservationNumber: stay.reservationNumber,
            status: stay.status,
            checkIn: stay.checkIn,
            checkOut: stay.checkOut,
            unitId: stay.unitId,
            unitNumber: stay.unit?.number || null,
            unitName: stay.unit?.name || null,
            guestName: `${stay.guest?.firstName || ''} ${stay.guest?.lastName || ''}`.trim(),
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /public-orders/room-charge — hóspede logado lança consumo na conta da estadia
   */
  async createRoomCharge(req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();
      const guestId = Number(req.guestId);
      if (!guestId) throw new AppError('Hóspede não autenticado.', 401);

      const propertyId = parseInt(String(req.body?.propertyId || ''), 10);
      const slug = String(req.body?.slug || '').trim();
      const notes = String(req.body?.notes || '').trim() || null;
      const rawItems = Array.isArray(req.body?.items) ? (req.body.items as OrderItemInput[]) : [];
      if (!rawItems.length) throw new AppError('Adicione pelo menos um item.', 400);

      const property = await this.resolveProperty({
        propertyId: propertyId || undefined,
        slug: slug || undefined,
      });
      const resolvedPropertyId = Number(property.id);
      const propertyName = String(property.name);
      const settings = this.parseSettings(property.settings);
      if (settings.guestOrderEnabled === false) {
        throw new AppError('Pedidos públicos estão desativados para este empreendimento.', 403);
      }

      const stay = await this.findActiveStay(guestId, resolvedPropertyId);
      if (!stay) {
        throw new AppError(
          'Não encontramos uma hospedagem ativa sua neste empreendimento. Use o modo Convidado com PIX.',
          400,
        );
      }

      const guestName =
        `${stay.guest?.firstName || ''} ${stay.guest?.lastName || ''}`.trim() ||
        String(req.body?.guestName || 'Hóspede').trim();
      const unitId = stay.unitId || null;
      const unitNumber = stay.unit?.number ? String(stay.unit.number) : null;

      const qtyByProduct = new Map<number, number>();
      for (const it of rawItems) {
        const pid = Number(it.productId);
        const qty = Math.floor(Number(it.quantity) || 0);
        if (!pid || qty < 1) continue;
        qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
      }
      if (!qtyByProduct.size) throw new AppError('Itens inválidos.', 400);

      const ids = [...qtyByProduct.keys()];
      const placeholders = ids.map(() => '?').join(',');
      const productRows = await AppDataSource.query(
        `
        SELECT p.id, p.name, p.sale_price AS salePrice, p.image_url AS imageUrl,
          IFNULL(p.track_inventory, 1) AS trackStock,
          COALESCE((
            SELECT SUM(ii.current_stock) FROM inventory_items ii
            WHERE ii.deleted_at IS NULL AND ii.product_id = p.id AND ii.property_id = ?
          ), 0) AS stockQuantity
        FROM products p
        WHERE p.status = 'active' AND p.id IN (${placeholders})
      `,
        [resolvedPropertyId, ...ids],
      );
      if (!productRows?.length || productRows.length !== ids.length) {
        throw new AppError('Um ou mais produtos não estão disponíveis.', 400);
      }

      const items: Array<{ productId: number; name: string; price: number; quantity: number }> = [];
      let total = 0;
      for (const row of productRows) {
        const pid = Number(row.id);
        const qty = qtyByProduct.get(pid) || 0;
        const price = Number(row.salePrice) || 0;
        if (price <= 0) throw new AppError(`Produto "${row.name}" sem preço.`, 400);
        const track = Number(row.trackStock) !== 0;
        const stock = Number(row.stockQuantity) || 0;
        if (track && stock < qty) throw new AppError(`Estoque insuficiente para "${row.name}".`, 400);
        items.push({ productId: pid, name: String(row.name), price, quantity: qty });
        total += price * qty;
      }
      total = Math.round(total * 100) / 100;

      const orderUuid = uuidv4();
      const orderNumber = `GO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const itemSummary = items.map((i) => `${i.name} x${i.quantity}`).join(', ');
      const description =
        `Pedido QR ${orderNumber} | Conta do quarto ${unitNumber || '-'} | ${guestName} - ${itemSummary}`.slice(0, 255);

      const cats = await AppDataSource.query(
        `SELECT id FROM financial_categories
         WHERE deleted_at IS NULL AND type = 'income' AND is_active = 1
         ORDER BY sort_order ASC, id ASC LIMIT 1`,
      ).catch(() => []);
      const financialCategoryId = cats?.[0]?.id ? Number(cats[0].id) : null;

      let transactionId: number | null = null;
      if (financialCategoryId) {
        const txRepo = AppDataSource.getRepository(Transaction);
        const tx = txRepo.create({
          uuid: uuidv4(),
          transactionNumber: `TX-GO-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
          type: TransactionType.INCOME,
          financialCategoryId,
          description,
          amount: total,
          currency: 'BRL',
          status: TransactionStatus.PENDING,
          paymentDate: null,
          dueDate: stay.checkOut ? new Date(stay.checkOut) : new Date(),
          propertyId: resolvedPropertyId,
          reservationId: stay.id,
          notes: `Guest Order room charge | reservation ${stay.reservationNumber}`,
        });
        const saved = await txRepo.save(tx);
        transactionId = saved.id;
      }

      // Baixa estoque best-effort
      try {
        for (const item of items) {
          const inv = await AppDataSource.query(
            `SELECT id FROM inventory_items
             WHERE deleted_at IS NULL AND product_id = ? AND property_id = ?
             ORDER BY current_stock DESC LIMIT 1`,
            [item.productId, resolvedPropertyId],
          );
          if (!inv?.length) continue;
          await AppDataSource.query(
            `UPDATE inventory_items SET current_stock = GREATEST(0, current_stock - ?), updated_at = NOW() WHERE id = ?`,
            [item.quantity, inv[0].id],
          );
        }
      } catch (e) {
        console.error('[GuestOrder] room-charge stock:', e);
      }

      await AppDataSource.query(
        `
        INSERT INTO guest_orders (
          uuid, order_number, property_id, reservation_id, guest_id,
          unit_id, unit_number, guest_name, items_json, total_amount,
          status, charge_type, transaction_id, notes, paid_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'room', ?, ?, NOW())
      `,
        [
          orderUuid,
          orderNumber,
          resolvedPropertyId,
          stay.id,
          guestId,
          unitId,
          unitNumber,
          guestName,
          JSON.stringify(items),
          total,
          transactionId,
          notes,
        ],
      );

      res.status(201).json({
        success: true,
        data: {
          orderUuid,
          orderNumber,
          status: 'paid',
          chargeType: 'room',
          total,
          guestName,
          unitNumber,
          propertyName,
          reservationId: stay.id,
          reservationNumber: stay.reservationNumber,
          items,
          message: 'Consumo lançado na conta da sua hospedagem.',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  private async findActiveStay(guestId: number, propertyId: number) {
    const reservationRepository = AppDataSource.getRepository(Reservation);
    const today = new Date().toISOString().slice(0, 10);
    const stays = await reservationRepository
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.unit', 'unit')
      .leftJoinAndSelect('r.guest', 'guest')
      .where('r.guestId = :guestId', { guestId })
      .andWhere('r.propertyId = :propertyId', { propertyId })
      .andWhere('r.status IN (:...statuses)', {
        statuses: [ReservationStatus.CHECKED_IN, ReservationStatus.CONFIRMED],
      })
      .andWhere('DATE(r.checkIn) <= :today AND DATE(r.checkOut) >= :today', { today })
      .orderBy('r.checkIn', 'DESC')
      .getMany();

    // Prefer checked_in
    return stays.find((s) => s.status === ReservationStatus.CHECKED_IN) || stays[0] || null;
  }

  /** GET /public-orders/:uuid — status (+ consulta Efí se aplicável) */
  async getOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();
      const uuid = String(req.params.uuid || '').trim();
      if (!uuid) throw new AppError('Pedido inválido.', 400);

      const rows = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);
      if (!rows?.length) throw new AppError('Pedido não encontrado.', 404);
      let order = rows[0];

      if (order.status === 'pending_payment' && order.pix_provider === 'efi' && order.pix_txid) {
        try {
          const detail = await PaymentService.getPixChargeStatus(String(order.pix_txid));
          if (detail.paid) {
            await this.markAwaitingProof(order);
            const refreshed = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);
            order = refreshed[0];
          }
        } catch {
          // consulta falhou — devolve status atual
        }
      }

      res.json({
        success: true,
        data: {
          orderUuid: order.uuid,
          orderNumber: order.order_number,
          status: order.status,
          total: Number(order.total_amount),
          guestName: order.guest_name,
          unitNumber: order.unit_number,
          items: typeof order.items_json === 'string' ? JSON.parse(order.items_json) : order.items_json,
          paidAt: order.paid_at,
          pix: {
            provider: order.pix_provider,
            txid: order.pix_txid,
            brCode: order.pix_br_code,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /public-orders/:uuid/confirm-paid
   * Cliente indica que pagou → fila "aguardando comprovante" no bar.
   * Efí: só avança se a cobrança estiver CONCLUIDA.
   * Liberação financeira + estoque só após staff confirmar o comprovante.
   */
  async confirmPaid(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();
      const uuid = String(req.params.uuid || '').trim();
      const rows = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);
      if (!rows?.length) throw new AppError('Pedido não encontrado.', 404);
      const order = rows[0];

      if (order.status !== 'pending_payment') {
        res.json({
          success: true,
          data: {
            orderUuid: order.uuid,
            status: order.status,
            alreadyPaid: ['awaiting_proof', 'paid', 'preparing', 'delivered'].includes(String(order.status)),
          },
        });
        return;
      }

      if (order.pix_provider === 'efi' && order.pix_txid) {
        const detail = await PaymentService.getPixChargeStatus(String(order.pix_txid));
        if (!detail.paid) {
          throw new AppError('Pagamento ainda não identificado. Aguarde a confirmação do PIX.', 402);
        }
      }

      await this.markAwaitingProof(order);
      const refreshed = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);

      res.json({
        success: true,
        data: {
          orderUuid: refreshed[0].uuid,
          orderNumber: refreshed[0].order_number,
          status: refreshed[0].status,
          paidAt: refreshed[0].paid_at,
          message: 'Pedido enviado. Mostre o comprovante do PIX à equipe do bar.',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /** Cliente confirmou PIX → aguarda validação visual do comprovante no bar */
  private async markAwaitingProof(order: any): Promise<void> {
    if (String(order.status) !== 'pending_payment') return;
    await AppDataSource.query(
      `UPDATE guest_orders
       SET status = 'awaiting_proof', updated_at = NOW()
       WHERE id = ? AND status = 'pending_payment'`,
      [order.id],
    );
  }

  private async markPaidAndFinance(order: any): Promise<void> {
    const current = String(order.status);
    if (current !== 'pending_payment' && current !== 'awaiting_proof') return;

    // Categoria de receita (primeira income ativa)
    const cats = await AppDataSource.query(
      `SELECT id FROM financial_categories
       WHERE deleted_at IS NULL AND type = 'income' AND is_active = 1
       ORDER BY sort_order ASC, id ASC LIMIT 1`,
    ).catch(() => []);
    let financialCategoryId: number | null = cats?.[0]?.id ? Number(cats[0].id) : null;
    if (!financialCategoryId) {
      const fallback = await AppDataSource.query(
        `SELECT id FROM financial_categories WHERE deleted_at IS NULL ORDER BY id ASC LIMIT 1`,
      ).catch(() => []);
      financialCategoryId = fallback?.[0]?.id ? Number(fallback[0].id) : null;
    }

    const pmRows = await AppDataSource.query(
      `SELECT id FROM payment_methods
       WHERE is_active = 1
         AND (LOWER(type) = 'pix' OR LOWER(code) = 'pix')
       ORDER BY id ASC LIMIT 1`,
    ).catch(() => []);
    const paymentMethodId = pmRows?.[0]?.id ? Number(pmRows[0].id) : null;

    const items = typeof order.items_json === 'string' ? JSON.parse(order.items_json) : order.items_json;
    const itemSummary = Array.isArray(items)
      ? items.map((i: any) => `${i.name} x${i.quantity}`).join(', ')
      : 'pedido';
    const description =
      `Pedido QR ${order.order_number} | Unidade: ${order.unit_number} | Nome: ${order.guest_name} - ${itemSummary}`.slice(
        0,
        255,
      );

    let transactionId: number | null = order.transaction_id ? Number(order.transaction_id) : null;

    if (!transactionId && financialCategoryId) {
      try {
        const txRepo = AppDataSource.getRepository(Transaction);
        const transactionNumber = `TX-GO-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
        const tx = txRepo.create({
          uuid: uuidv4(),
          transactionNumber,
          type: TransactionType.INCOME,
          financialCategoryId,
          description,
          amount: Number(order.total_amount),
          currency: 'BRL',
          status: TransactionStatus.COMPLETED,
          paymentMethodId,
          paymentDate: new Date(),
          dueDate: new Date(),
          propertyId: Number(order.property_id),
          notes: `Guest Order PIX | provider: ${order.pix_provider || '-'} | txid: ${order.pix_txid || '-'}`,
        });
        const saved = await txRepo.save(tx);
        transactionId = saved.id;
      } catch (e) {
        console.error('[GuestOrder] Falha ao criar transação financeira:', e);
      }
    }

    // Baixa estoque (best-effort)
    try {
      if (Array.isArray(items)) {
        for (const item of items) {
          const productId = Number(item.productId);
          const qty = Number(item.quantity) || 0;
          if (!productId || qty < 1) continue;
          const inv = await AppDataSource.query(
            `SELECT id, current_stock FROM inventory_items
             WHERE deleted_at IS NULL AND product_id = ? AND property_id = ?
             ORDER BY current_stock DESC LIMIT 1`,
            [productId, order.property_id],
          );
          if (!inv?.length) continue;
          const invId = Number(inv[0].id);
          await AppDataSource.query(
            `UPDATE inventory_items SET current_stock = GREATEST(0, current_stock - ?), updated_at = NOW() WHERE id = ?`,
            [qty, invId],
          );
          try {
            await AppDataSource.query(
              `INSERT INTO inventory_movements (uuid, inventory_item_id, type, quantity, reason, created_at)
               VALUES (?, ?, 'out', ?, ?, NOW())`,
              [uuidv4(), invId, qty, `Pedido QR ${order.order_number}`],
            );
          } catch {
            // tabela/colunas podem variar — estoque já foi baixado
          }
        }
      }
    } catch (e) {
      console.error('[GuestOrder] Falha ao baixar estoque:', e);
    }

    await AppDataSource.query(
      `UPDATE guest_orders
       SET status = 'paid', paid_at = NOW(), transaction_id = COALESCE(?, transaction_id), updated_at = NOW()
       WHERE id = ? AND status IN ('pending_payment', 'awaiting_proof')`,
      [transactionId, order.id],
    );
  }

  private mapStaffOrder(row: any) {
    let items: unknown[] = [];
    try {
      items =
        typeof row.items_json === 'string' ? JSON.parse(row.items_json) : row.items_json || [];
    } catch {
      items = [];
    }
    return {
      id: Number(row.id),
      uuid: String(row.uuid),
      orderNumber: String(row.order_number),
      status: String(row.status),
      chargeType: String(row.charge_type || 'pix'),
      total: Number(row.total_amount) || 0,
      guestName: String(row.guest_name || ''),
      guestPhone: row.guest_phone ? String(row.guest_phone) : null,
      unitNumber: row.unit_number ? String(row.unit_number) : null,
      propertyId: Number(row.property_id),
      propertyName: row.property_name ? String(row.property_name) : null,
      reservationId: row.reservation_id != null ? Number(row.reservation_id) : null,
      notes: row.notes ? String(row.notes) : null,
      items,
      paidAt: row.paid_at || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /** GET /guest-orders — fila staff (Bar / Piscina) */
  async listStaffOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();
      const propertyId = parseInt(String(req.query.propertyId || ''), 10);
      const statusFilter = String(req.query.status || '').trim();
      const days = Math.min(Math.max(parseInt(String(req.query.days || '2'), 10) || 2, 1), 30);

      const params: unknown[] = [days];
      let where = `go.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
        AND go.status IN ('awaiting_proof','paid','preparing','delivered','cancelled')`;

      if (propertyId && !Number.isNaN(propertyId)) {
        where += ` AND go.property_id = ?`;
        params.push(propertyId);
      }
      if (
        statusFilter &&
        ['awaiting_proof', 'paid', 'preparing', 'delivered', 'cancelled'].includes(statusFilter)
      ) {
        where += ` AND go.status = ?`;
        params.push(statusFilter);
      }

      const rows = await AppDataSource.query(
        `
        SELECT go.*, p.name AS property_name
        FROM guest_orders go
        LEFT JOIN properties p ON p.id = go.property_id
        WHERE ${where}
        ORDER BY
          FIELD(go.status, 'awaiting_proof', 'paid', 'preparing', 'delivered', 'cancelled'),
          go.paid_at IS NULL, go.paid_at ASC, go.created_at ASC
      `,
        params,
      );

      const orders = (rows || []).map((r: any) => this.mapStaffOrder(r));
      const counts = {
        awaitingProof: orders.filter((o: { status: string }) => o.status === 'awaiting_proof').length,
        paid: orders.filter((o: { status: string }) => o.status === 'paid').length,
        preparing: orders.filter((o: { status: string }) => o.status === 'preparing').length,
        delivered: orders.filter((o: { status: string }) => o.status === 'delivered').length,
        cancelled: orders.filter((o: { status: string }) => o.status === 'cancelled').length,
      };

      res.json({ success: true, data: { orders, counts } });
    } catch (error) {
      next(error);
    }
  }

  /** PATCH /guest-orders/:uuid/status — awaiting_proof|paid|preparing|delivered|cancelled */
  async updateStaffOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();
      const uuid = String(req.params.uuid || '').trim();
      const nextStatus = String(req.body?.status || '').trim().toLowerCase();
      if (!uuid) throw new AppError('Pedido inválido.', 400);
      if (!['awaiting_proof', 'paid', 'preparing', 'delivered', 'cancelled'].includes(nextStatus)) {
        throw new AppError('Status inválido.', 400);
      }

      const rows = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);
      if (!rows?.length) throw new AppError('Pedido não encontrado.', 404);
      const order = rows[0];
      const current = String(order.status);

      if (current === 'pending_payment' && nextStatus !== 'cancelled') {
        throw new AppError('Pedido ainda aguarda pagamento.', 400);
      }

      const allowed: Record<string, string[]> = {
        awaiting_proof: ['paid', 'cancelled'],
        paid: ['preparing', 'cancelled', 'delivered'],
        preparing: ['delivered', 'cancelled', 'paid'],
        delivered: ['preparing'],
        cancelled: ['paid', 'preparing', 'awaiting_proof'],
        pending_payment: ['cancelled'],
      };
      if (!(allowed[current] || []).includes(nextStatus)) {
        throw new AppError(`Não é possível mudar de "${current}" para "${nextStatus}".`, 400);
      }

      // Staff confirmou comprovante → libera financeiro/estoque e marca pago
      if (current === 'awaiting_proof' && nextStatus === 'paid') {
        await this.markPaidAndFinance(order);
      } else {
        await AppDataSource.query(
          `UPDATE guest_orders SET status = ?, updated_at = NOW() WHERE uuid = ?`,
          [nextStatus, uuid],
        );
      }

      const refreshed = await AppDataSource.query(
        `
        SELECT go.*, p.name AS property_name
        FROM guest_orders go
        LEFT JOIN properties p ON p.id = go.property_id
        WHERE go.uuid = ? LIMIT 1
      `,
        [uuid],
      );

      res.json({
        success: true,
        data: { order: this.mapStaffOrder(refreshed[0]) },
        message:
          current === 'awaiting_proof' && nextStatus === 'paid'
            ? 'Comprovante validado. Pedido liberado para preparo.'
            : 'Status atualizado.',
      });
    } catch (error) {
      next(error);
    }
  }
}
