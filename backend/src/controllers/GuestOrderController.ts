import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import QRCode from 'qrcode';
import { createStaticPix, hasError } from 'pix-utils';
import { AppDataSource } from '@/config/database';
import { AppError } from '@/middlewares/error.middleware';
import { PaymentService } from '@/services/payments/PaymentService';
import { ActivePaymentGatewayService } from '@/services/payments/ActivePaymentGatewayService';
import { Transaction, TransactionStatus, TransactionType } from '@/entities/Transaction.entity';
import { Reservation, ReservationStatus } from '@/entities/Reservation.entity';
import { ensureGuestOrderSchema } from '@/services/ensureGuestOrderSchema';
import { IAService } from '@/services/IAService';
import { StorageService } from '@/services/StorageService';
import {
  canRedirectToOriginal,
  renderGuestOrderImage,
  warmGuestOrderThumbs,
  type GuestOrderImageSize,
} from '@/services/guestOrderImage';
import type { GuestAuthRequest } from '@/middlewares/guestAuth.middleware';
import jwt from 'jsonwebtoken';
import { env } from '@/config/env';

type OrderItemInput = { productId: number; quantity: number };

/** Detalhes extras enviados pelo app mobile: local de entrega, forma de pagamento e preparo por item. */
export function sanitizeAppMeta(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const lines = (Array.isArray(src.lines) ? src.lines.slice(0, 60) : [])
    .map((line: any) => ({
      productId: Number(line?.productId) || 0,
      quantity: Math.max(0, Math.floor(Number(line?.quantity) || 0)),
      preparation: text(line?.preparation, 60) || null,
      notes: text(line?.notes, 300) || null,
    }))
    .filter((line) => line.productId > 0 && line.quantity > 0);
  return JSON.stringify({
    location: text(src.location, 120) || null,
    payment: text(src.payment, 40) || null,
    lines,
  });
}

/** Hóspede logado (opcional) em rotas públicas: liga o pedido PIX/cartão à conta dele. */
function optionalGuestId(req: Request): number | null {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(header.slice(7), env.JWT_SECRET) as { guestId?: number; type?: string };
    return decoded?.type === 'guest' && Number(decoded.guestId) > 0 ? Number(decoded.guestId) : null;
  } catch {
    return null;
  }
}

export function sanitizeVisitorToken(raw: unknown): string | null {
  const value = String(raw || '').trim().toLowerCase();
  return /^[a-f0-9]{32}$/.test(value) ? value : null;
}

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

function firstImageUrl(raw: unknown): string | null {
  if (raw == null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (value.startsWith('[')) {
    try {
      const arr = JSON.parse(value);
      if (Array.isArray(arr) && arr[0]) {
        const first = String(arr[0]).trim();
        return first || null;
      }
    } catch {
      /* keep the raw value */
    }
  }
  return value;
}

/** Absolute URL so the guest phone can load the photo outside the admin origin. */
function resolvePublicImageUrl(raw: unknown, req: Request): string | null {
  const value = firstImageUrl(raw);
  if (!value) return null;
  if (/^data:/i.test(value)) return value;

  const proto = String(req.get('x-forwarded-proto') || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim();
  const origin = host ? `${proto}://${host}` : '';

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if ((parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') && origin) {
        return `${origin}${parsed.pathname}${parsed.search}`;
      }
    } catch {
      return value;
    }
    return value;
  }

  if (!origin) return value.startsWith('/') ? value : `/${value}`;
  return value.startsWith('/') ? `${origin}${value}` : `${origin}/${value.replace(/^\/+/, '')}`;
}

/**
 * Como o hóspede pode cancelar o pedido:
 * - self: direto no app, sem estorno (PIX não pago, cartão não confirmado, conta do quarto antes do preparo)
 * - contact: já houve pagamento ou preparo; só com a recepção
 */
export function guestCancelMode(order: { status: unknown; charge_type?: unknown }): 'self' | 'contact' | null {
  const status = String(order.status);
  const charge = String(order.charge_type || 'pix');
  if (status === 'cancelled' || status === 'delivered') return null;
  if (status === 'pending_payment') return 'self';
  if (status === 'awaiting_proof' && charge === 'card') return 'self';
  if (status === 'paid' && charge === 'room') return 'self';
  return 'contact';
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

  /** GET /public-orders/image?src=&size=thumb|preview — miniatura do cardápio */
  async getImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    const src = String(req.query.src || '').trim();
    try {
      const size: GuestOrderImageSize = String(req.query.size || '') === 'preview' ? 'preview' : 'thumb';
      const image = await renderGuestOrderImage(src, size, req);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.send(image);
    } catch (error) {
      // Se o resize falhar, ainda tenta servir a original para o <img> não ficar vazio
      try {
        const redirectTo = await canRedirectToOriginal(src);
        if (redirectTo) {
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.redirect(302, redirectTo);
          return;
        }
      } catch {
        /* fall through */
      }
      next(error);
    }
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
          IFNULL(p.track_inventory, 1) AS trackStock,
          IFNULL(p.is_featured, 0) AS isFeatured,
          IFNULL(p.is_promotion, 0) AS isPromotion
        FROM products p
        LEFT JOIN product_categories c ON c.id = p.category_id
        WHERE p.status = 'active'
          AND p.deleted_at IS NULL
          AND p.sale_price IS NOT NULL
          AND p.sale_price > 0
        ORDER BY IFNULL(p.is_featured, 0) DESC, IFNULL(p.is_promotion, 0) DESC, c.name ASC, p.name ASC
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
            image: resolvePublicImageUrl(row.imageUrl, req),
            categoryId: row.categoryId != null ? Number(row.categoryId) : null,
            categoryName,
            isFeatured: Number(row.isFeatured) === 1 || row.isFeatured === true,
            isPromotion: Number(row.isPromotion) === 1 || row.isPromotion === true,
            bucket: classifyBucket(categoryName),
            stockQuantity: stock,
            trackInventory: track,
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

      const paymentOptions = await PaymentService.getSystemCheckoutOptions();

      // Pré-aquece thumbs enquanto o app monta a tela (não atrasa o JSON)
      warmGuestOrderThumbs(
        menu.map((p: { image?: string | null }) => p.image),
        req,
      );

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
          pixAvailable: paymentOptions.pixAvailable,
          guestCheckoutAvailable: paymentOptions.guestCheckoutAvailable,
          paymentOptions,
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
      const payByCard = String(req.body?.paymentMethod || '').trim().toLowerCase() === 'card';
      const appMeta = sanitizeAppMeta(req.body?.appMeta);
      const visitorToken = sanitizeVisitorToken(req.header('x-visitor-token') || req.body?.visitorToken);
      const guestId = optionalGuestId(req);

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
      const [units, productRows, checkout] = await Promise.all([
        unitNumber
          ? AppDataSource.query(
              `SELECT id, number, name FROM units
               WHERE property_id = ? AND number = ? AND deleted_at IS NULL LIMIT 1`,
              [resolvedPropertyId, unitNumber],
            )
          : Promise.resolve(null),
        AppDataSource.query(
        `
        SELECT p.id, p.name, p.sale_price AS salePrice, p.image_url AS imageUrl,
          IFNULL(p.track_inventory, 1) AS trackStock,
          COALESCE((
            SELECT SUM(ii.current_stock) FROM inventory_items ii
            WHERE ii.deleted_at IS NULL AND ii.product_id = p.id AND ii.property_id = ?
          ), 0) AS stockQuantity
        FROM products p
        WHERE p.status = 'active' AND p.deleted_at IS NULL AND p.id IN (${placeholders})
      `,
          [resolvedPropertyId, ...ids],
        ),
        payByCard ? Promise.resolve(null) : PaymentService.getSystemCheckoutOptions(),
      ]);

      let unitId: number | null = null;
      let resolvedUnitNumber: string | null = unitNumber || null;
      if (unitNumber) {
        if (!units?.length) throw new AppError(`Unidade "${unitNumber}" não encontrada.`, 404);
        unitId = Number(units[0].id);
        resolvedUnitNumber = String(units[0].number);
      }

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

      // Cartão na entrega (app): entra na fila aguardando a equipe confirmar o pagamento na maquininha
      if (payByCard) {
        await AppDataSource.query(
          `
          INSERT INTO guest_orders (
            uuid, order_number, property_id, unit_id, unit_number,
            guest_name, guest_phone, items_json, total_amount, status, charge_type,
            notes, app_meta, app_visitor_token, guest_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_proof', 'card', ?, ?, ?, ?)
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
            notes,
            appMeta,
            visitorToken,
            guestId,
          ],
        );
        const created = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [orderUuid]);
        if (created?.[0]) await this.reserveStockForOrder(created[0]);
        res.status(201).json({
          success: true,
          data: {
            orderUuid,
            orderNumber,
            status: 'awaiting_proof',
            chargeType: 'card',
            total,
            guestName,
            unitNumber: resolvedUnitNumber,
            propertyName,
            items,
            pix: null,
          },
        });
        return;
      }

      if (!checkout?.pixAvailable || !checkout.enabledMethodTypes.includes('pix')) {
        throw new AppError(
          'PIX indisponível neste empreendimento. Ative uma Integração de Pagamentos em Cadastros, habilite PIX e configure a chave ou a Efí.',
          503,
        );
      }

      let provider: 'efi' | 'static' = 'efi';
      let txid: string | undefined;
      let brCode = '';

      if (checkout.pixMode === 'immediate') {
        const charge = await PaymentService.createPixImmediateCharge({
          amount: total,
          description,
          // Sem CPF/CNPJ: não enviar `devedor` (Efí retorna json_invalido com só nome)
          infoAdicionais: [
            { nome: 'Convidado', valor: guestName.slice(0, 120) },
            resolvedUnitNumber ? { nome: 'Unidade', valor: resolvedUnitNumber.slice(0, 120) } : null,
            { nome: 'Pedido', valor: orderNumber.slice(0, 120) },
            { nome: 'Propriedade', valor: propertyName.slice(0, 120) },
          ].filter(Boolean) as { nome: string; valor: string }[],
        });
        brCode = charge.brCode;
        txid = charge.txid;
        provider = 'efi';
      } else {
        provider = 'static';
        const pixKey = await ActivePaymentGatewayService.resolveStaticPixKey();
        if (!pixKey) {
          const isEfi = (checkout.provider || '').toLowerCase() === 'efi';
          throw new AppError(
            isEfi
              ? 'Efí ativa, mas o PIX dinâmico não subiu (credenciais/certificado .p12 no servidor) e não há chave PIX para fallback. Confira Client ID/Secret, chave PIX e se o .p12 existe no backend — Sandbox/Produção não bloqueia sozinho.'
              : 'PIX indisponível: cadastre a chave PIX na Integração de Pagamentos ativa (ou configure a Efí).',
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
          pix_provider, pix_txid, pix_br_code, notes, app_meta, app_visitor_token, guest_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', 'pix', ?, ?, ?, ?, ?, ?, ?)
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
          appMeta,
          visitorToken,
          guestId,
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
      const appMeta = sanitizeAppMeta(req.body?.appMeta);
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
        WHERE p.status = 'active' AND p.deleted_at IS NULL AND p.id IN (${placeholders})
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

      await AppDataSource.query(
        `
        INSERT INTO guest_orders (
          uuid, order_number, property_id, reservation_id, guest_id,
          unit_id, unit_number, guest_name, items_json, total_amount,
          status, charge_type, transaction_id, notes, paid_at, stock_reserved, app_meta
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'room', ?, ?, NOW(), 0, ?)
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
          appMeta,
        ],
      );

      // Reserva estoque na criação (já entra liberado na fila do bar)
      const inserted = await AppDataSource.query(
        `SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`,
        [orderUuid],
      );
      if (inserted?.[0]) {
        await this.reserveStockForOrder(inserted[0]);
      }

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

      // Poll do /pedir: se a Efí confirmou (CONCLUIDA), libera o pedido automaticamente
      if (order.status === 'pending_payment' && order.pix_provider === 'efi' && order.pix_txid) {
        try {
          const detail = await PaymentService.getPixChargeStatus(String(order.pix_txid));
          if (detail.paid) {
            await this.markPaidAndFinance(order);
            const refreshed = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);
            order = refreshed[0] || order;
          }
        } catch {
          // consulta falhou — devolve status atual
        }
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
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
          paymentConfirmed: ['paid', 'preparing', 'delivered'].includes(String(order.status)),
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
          throw new AppError('Pagamento ainda não identificado. Aguarde a confirmação automática do PIX.', 402);
        }
        // Efí confirmou → libera direto (sem comprovante)
        await this.markPaidAndFinance(order);
      } else {
        // PIX estático: aguarda comprovante / validação no bar
        await this.markAwaitingProof(order);
      }
      const refreshed = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);

      res.json({
        success: true,
        data: {
          orderUuid: refreshed[0].uuid,
          orderNumber: refreshed[0].order_number,
          status: refreshed[0].status,
          paidAt: refreshed[0].paid_at,
          message:
            refreshed[0].status === 'paid'
              ? 'Pagamento confirmado pela Efí. Pedido liberado!'
              : 'Pedido enviado. Mostre o comprovante do PIX à equipe do bar.',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  private parseOrderItems(order: any): Array<{ productId: number; name?: string; quantity: number }> {
    try {
      const raw = typeof order.items_json === 'string' ? JSON.parse(order.items_json) : order.items_json;
      if (!Array.isArray(raw)) return [];
      return raw
        .map((i: any) => ({
          productId: Number(i.productId),
          name: i.name != null ? String(i.name) : undefined,
          quantity: Math.floor(Number(i.quantity) || 0),
        }))
        .filter((i) => i.productId > 0 && i.quantity > 0);
    } catch {
      return [];
    }
  }

  private async logStockMovement(opts: {
    invId: number;
    productId: number;
    type: 'out' | 'in';
    quantity: number;
    reason: string;
  }): Promise<void> {
    const qty = Math.abs(opts.quantity);
    if (qty < 1) return;
    try {
      await AppDataSource.query(
        `INSERT INTO inventory_movements (item_id, product_id, type, quantity, reason, user_id)
         VALUES (?, ?, ?, ?, ?, NULL)`,
        [opts.invId, opts.productId, opts.type, opts.type === 'in' ? qty : -qty, opts.reason],
      );
      return;
    } catch {
      /* schema alternativo abaixo */
    }
    try {
      await AppDataSource.query(
        `INSERT INTO inventory_movements (uuid, inventory_item_id, type, quantity, reason, created_at)
         VALUES (?, ?, ?, ?, ?, NOW())`,
        [uuidv4(), opts.invId, opts.type, qty, opts.reason],
      );
    } catch {
      /* best-effort */
    }
  }

  /**
   * Baixa estoque quando o pedido entra na fila do bar (awaiting_proof / paid).
   * Idempotente via guest_orders.stock_reserved.
   */
  private async reserveStockForOrder(order: any): Promise<void> {
    if (Number(order.stock_reserved) === 1) return;
    const items = this.parseOrderItems(order);
    if (!items.length) {
      await AppDataSource.query(
        `UPDATE guest_orders SET stock_reserved = 1, updated_at = NOW() WHERE id = ? AND stock_reserved = 0`,
        [order.id],
      );
      order.stock_reserved = 1;
      return;
    }

    try {
      for (const item of items) {
        const inv = await AppDataSource.query(
          `SELECT id FROM inventory_items
           WHERE deleted_at IS NULL AND product_id = ? AND property_id = ?
           ORDER BY current_stock DESC LIMIT 1`,
          [item.productId, order.property_id],
        );
        if (!inv?.length) continue;
        const invId = Number(inv[0].id);
        await AppDataSource.query(
          `UPDATE inventory_items
           SET current_stock = GREATEST(0, current_stock - ?), updated_at = NOW()
           WHERE id = ?`,
          [item.quantity, invId],
        );
        await this.logStockMovement({
          invId,
          productId: item.productId,
          type: 'out',
          quantity: item.quantity,
          reason: `Pedido QR ${order.order_number} (reserva)`,
        });
      }
    } catch (e) {
      console.error('[GuestOrder] Falha ao reservar estoque:', e);
    }

    await AppDataSource.query(
      `UPDATE guest_orders SET stock_reserved = 1, updated_at = NOW() WHERE id = ? AND stock_reserved = 0`,
      [order.id],
    );
    order.stock_reserved = 1;
  }

  /** Devolve estoque ao cancelar (somente se havia reserva). */
  async restoreStockForOrder(order: any): Promise<void> {
    if (Number(order.stock_reserved) !== 1) return;
    const items = this.parseOrderItems(order);

    try {
      for (const item of items) {
        const inv = await AppDataSource.query(
          `SELECT id FROM inventory_items
           WHERE deleted_at IS NULL AND product_id = ? AND property_id = ?
           ORDER BY id ASC LIMIT 1`,
          [item.productId, order.property_id],
        );
        if (!inv?.length) continue;
        const invId = Number(inv[0].id);
        await AppDataSource.query(
          `UPDATE inventory_items
           SET current_stock = current_stock + ?, updated_at = NOW()
           WHERE id = ?`,
          [item.quantity, invId],
        );
        await this.logStockMovement({
          invId,
          productId: item.productId,
          type: 'in',
          quantity: item.quantity,
          reason: `Cancelamento pedido QR ${order.order_number}`,
        });
      }
    } catch (e) {
      console.error('[GuestOrder] Falha ao devolver estoque:', e);
    }

    await AppDataSource.query(
      `UPDATE guest_orders SET stock_reserved = 0, updated_at = NOW() WHERE id = ? AND stock_reserved = 1`,
      [order.id],
    );
    order.stock_reserved = 0;
  }

  /** Cancelou um consumo da conta do quarto → o lançamento pendente sai da hospedagem. */
  async voidRoomCharge(order: any): Promise<void> {
    if (String(order.charge_type) !== 'room' || !order.transaction_id) return;
    await AppDataSource.query(
      `UPDATE transactions SET status = 'cancelled', updated_at = NOW() WHERE id = ? AND status = 'pending'`,
      [order.transaction_id],
    );
  }

  /** Equipe reabriu o pedido → o consumo volta para a conta do quarto. */
  private async reopenRoomCharge(order: any): Promise<void> {
    if (String(order.charge_type) !== 'room' || !order.transaction_id) return;
    await AppDataSource.query(
      `UPDATE transactions SET status = 'pending', updated_at = NOW() WHERE id = ? AND status = 'cancelled'`,
      [order.transaction_id],
    );
  }

  /** Cancelamento feito pelo próprio hóspede. Quem chama já conferiu que o pedido é dele. */
  async cancelByGuest(order: any, reason: string | null): Promise<void> {
    const status = String(order.status);
    if (status === 'cancelled') throw new AppError('Este pedido já foi cancelado.', 409);
    if (status === 'delivered') throw new AppError('Este pedido já foi entregue.', 409);
    if (guestCancelMode(order) !== 'self') {
      throw new AppError('Este pedido já foi pago ou está em preparo. Fale com a recepção para cancelar.', 409);
    }

    if (status === 'pending_payment' && order.pix_provider === 'efi' && order.pix_txid) {
      await this.releasePixBeforeCancel(order);
    }
    if (String(order.charge_type) === 'room' && order.transaction_id) {
      const tx = await AppDataSource.query(`SELECT status FROM transactions WHERE id = ? LIMIT 1`, [order.transaction_id]);
      if (String(tx?.[0]?.status) === 'completed') {
        throw new AppError('Este consumo já foi pago na sua conta. Fale com a recepção para cancelar.', 409);
      }
    }

    // Condicionado ao status lido: se a equipe avançou ou o PIX caiu neste instante, não cancela.
    const result = await AppDataSource.query(
      `UPDATE guest_orders
       SET status = 'cancelled', cancelled_by = 'guest', cancel_reason = ?, cancelled_at = NOW(), updated_at = NOW()
       WHERE id = ? AND status = ?`,
      [reason, order.id, status],
    );
    if (!Number(result?.affectedRows)) {
      throw new AppError('O pedido acabou de ser atualizado. Confira o andamento antes de cancelar.', 409);
    }
    order.status = 'cancelled';
    await this.restoreStockForOrder(order);
    await this.voidRoomCharge(order);
  }

  /** Confirma com o banco que o PIX não foi pago e invalida o código. */
  private async releasePixBeforeCancel(order: any): Promise<void> {
    const txid = String(order.pix_txid);
    const assertUnpaid = async () => {
      let paid: boolean;
      try {
        paid = (await PaymentService.getPixChargeStatus(txid)).paid;
      } catch {
        throw new AppError('Não conseguimos confirmar com o banco se este PIX foi pago. Tente novamente em instantes.', 503);
      }
      if (paid) {
        await this.markPaidAndFinance(order);
        throw new AppError('Seu PIX já foi confirmado e o pedido foi liberado. Fale com a recepção para cancelar.', 409);
      }
    };
    await assertUnpaid();
    try {
      await PaymentService.cancelPixCharge(txid);
    } catch {
      // A cobrança pode ter vencido ou sido paga entre a consulta e o cancelamento.
      await assertUnpaid();
    }
  }

  /** Cliente confirmou PIX → aguarda validação visual do comprovante no bar (+ reserva estoque) */
  private async markAwaitingProof(order: any): Promise<void> {
    if (String(order.status) !== 'pending_payment') return;
    await AppDataSource.query(
      `UPDATE guest_orders
       SET status = 'awaiting_proof', updated_at = NOW()
       WHERE id = ? AND status = 'pending_payment'`,
      [order.id],
    );
    order.status = 'awaiting_proof';
    await this.reserveStockForOrder(order);
  }

  async markPaidAndFinance(order: any): Promise<void> {
    const current = String(order.status);
    if (current !== 'pending_payment' && current !== 'awaiting_proof') return;

    // Garante baixa de estoque (caso venha direto de pending → paid sem awaiting)
    await this.reserveStockForOrder(order);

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

    const isCard = String(order.charge_type) === 'card';
    const pmRows = await AppDataSource.query(
      isCard
        ? `SELECT id FROM payment_methods
           WHERE is_active = 1
             AND (LOWER(type) IN ('credit_card','debit_card','card') OR LOWER(code) LIKE '%cart%' OR LOWER(code) LIKE '%card%')
           ORDER BY id ASC LIMIT 1`
        : `SELECT id FROM payment_methods
           WHERE is_active = 1
             AND (LOWER(type) = 'pix' OR LOWER(code) = 'pix')
           ORDER BY id ASC LIMIT 1`,
    ).catch(() => []);
    const paymentMethodId = pmRows?.[0]?.id ? Number(pmRows[0].id) : null;

    const items = this.parseOrderItems(order);
    const itemSummary = items.length
      ? items.map((i) => `${i.name || 'item'} x${i.quantity}`).join(', ')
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
          notes: isCard
            ? 'Guest Order cartão na entrega (app)'
            : `Guest Order PIX | provider: ${order.pix_provider || '-'} | txid: ${order.pix_txid || '-'}`,
        });
        const saved = await txRepo.save(tx);
        transactionId = saved.id;
      } catch (e) {
        console.error('[GuestOrder] Falha ao criar transação financeira:', e);
      }
    }

    await AppDataSource.query(
      `UPDATE guest_orders
       SET status = 'paid', paid_at = NOW(), transaction_id = COALESCE(?, transaction_id), updated_at = NOW()
       WHERE id = ? AND status IN ('pending_payment', 'awaiting_proof')`,
      [transactionId, order.id],
    );
  }

  /**
   * POST /public-orders/:uuid/proof — upload do comprovante + análise IA
   * - IA confere valor/data/PIX → libera (paid)
   * - Se IA falhar ou não bater → awaiting_proof (staff valida manualmente)
   */
  async submitProof(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.ensureSchema();
      const uuid = String(req.params.uuid || '').trim();
      if (!uuid) throw new AppError('Pedido inválido.', 400);
      if (!req.file) throw new AppError('Envie o comprovante em imagem (JPG/PNG/WEBP) ou PDF.', 400);

      const rows = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [uuid]);
      if (!rows?.length) throw new AppError('Pedido não encontrado.', 404);
      let order = rows[0];

      if (['paid', 'preparing', 'delivered'].includes(String(order.status))) {
        res.json({
          success: true,
          data: {
            orderUuid: order.uuid,
            status: order.status,
            aiStatus: order.proof_ai_status || 'matched',
            alreadyPaid: true,
            message: 'Pedido já liberado.',
          },
        });
        return;
      }

      if (String(order.status) === 'cancelled') {
        throw new AppError('Pedido cancelado.', 400);
      }

      // Efí: só aceita comprovante se a cobrança estiver paga no gateway
      if (
        String(order.status) === 'pending_payment' &&
        order.pix_provider === 'efi' &&
        order.pix_txid
      ) {
        const detail = await PaymentService.getPixChargeStatus(String(order.pix_txid));
        if (!detail.paid) {
          throw new AppError(
            'Pagamento ainda não identificado no PIX. Conclua a transferência e tente novamente.',
            402,
          );
        }
      }

      if (String(order.status) === 'pending_payment') {
        await this.markAwaitingProof(order);
        const refreshed = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [
          uuid,
        ]);
        order = refreshed[0];
      }

      const mime = String(req.file.mimetype || '');
      const isImage = /^image\/(jpeg|jpg|png|webp)$/i.test(mime);
      const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(req.file.originalname || '');

      if (!isImage && !isPdf) {
        throw new AppError('Formato inválido. Use JPG, PNG, WEBP ou PDF.', 400);
      }

      const folder = `guest-orders/${order.property_id}/${order.uuid}`;
      const uploaded = await StorageService.uploadFile(req.file, req, folder);
      const proofUrl = uploaded.fullUrl || uploaded.url;

      let aiStatus: 'none' | 'matched' | 'mismatch' | 'inconclusive' | 'error' = 'none';
      let aiPayload: Record<string, unknown> = {};
      let autoLiberate = false;

      const expectedAmount = Number(order.total_amount) || 0;
      const todaySp = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      if (isImage) {
        try {
          const filePath = req.file.path;
          const buf = fs.readFileSync(filePath);
          const base64 = buf.toString('base64');
          const vision = await IAService.sendVisionPrompt(
            `Analise este comprovante de pagamento PIX brasileiro por completo.
Pedido esperado:
- número: ${order.order_number}
- valor: R$ ${expectedAmount.toFixed(2)}
- data de referência (hoje America/Sao_Paulo): ${todaySp}
- nome do pagador informado: ${order.guest_name || '-'}

Extraia TODOS os dados visíveis e responda APENAS um JSON válido (sem markdown) no formato:
{
  "isPixReceipt": true/false,
  "amount": number|null,
  "currency": "BRL",
  "date": "YYYY-MM-DD"|null,
  "time": "HH:MM"|null,
  "payerName": string|null,
  "receiverName": string|null,
  "pixKey": string|null,
  "txid": string|null,
  "institution": string|null,
  "statusText": string|null,
  "confidence": 0.0-1.0,
  "summary": "resumo curto em português",
  "mismatchReasons": ["..."]
}`,
            { base64, mimeType: mime },
            {
              temperature: 0.1,
              maxTokens: 1200,
              systemPrompt:
                'Você é auditor de comprovantes PIX. Seja rigoroso com valor e data. Responda só JSON.',
            },
            Number(order.property_id) || undefined,
          );

          const raw = vision.content.replace(/```json|```/g, '').trim();
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          aiPayload = { ...parsed, model: vision.model || null };

          const amount = Number(parsed.amount);
          const dateStr = parsed.date != null ? String(parsed.date).slice(0, 10) : '';
          const confidence = Number(parsed.confidence) || 0;
          const isPix = Boolean(parsed.isPixReceipt);
          const amountOk =
            Number.isFinite(amount) && Math.abs(amount - expectedAmount) <= 0.05;
          const dateOk =
            !dateStr ||
            dateStr === todaySp ||
            (() => {
              const d = new Date(`${dateStr}T12:00:00`);
              const t = new Date(`${todaySp}T12:00:00`);
              const diff = Math.abs(t.getTime() - d.getTime()) / 86400000;
              return diff <= 1;
            })();

          if (isPix && amountOk && dateOk && confidence >= 0.7) {
            aiStatus = 'matched';
            autoLiberate = true;
          } else if (isPix && Number.isFinite(amount) && !amountOk) {
            aiStatus = 'mismatch';
          } else {
            aiStatus = 'inconclusive';
          }
          aiPayload.match = { amountOk, dateOk, confidence, expectedAmount, todaySp };
        } catch (e: any) {
          console.error('[GuestOrder] AI proof:', e);
          aiStatus = 'error';
          aiPayload = { error: e?.message || 'Falha na análise da IA' };
        }
      } else {
        // PDF: armazena e deixa para aprovação manual (visão de imagem)
        aiStatus = 'inconclusive';
        aiPayload = {
          summary:
            'Comprovante em PDF recebido. A análise automática por imagem não se aplica — aguarde validação do funcionário no bar.',
          pdf: true,
        };
      }

      await AppDataSource.query(
        `UPDATE guest_orders
         SET proof_url = ?, proof_ai_status = ?, proof_ai_json = ?, updated_at = NOW()
         WHERE uuid = ?`,
        [proofUrl, aiStatus, JSON.stringify(aiPayload), uuid],
      );

      if (autoLiberate) {
        const fresh = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [
          uuid,
        ]);
        await this.markPaidAndFinance(fresh[0]);
      }

      const finalRows = await AppDataSource.query(`SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`, [
        uuid,
      ]);
      const final = finalRows[0];

      // limpar temp do multer se ainda existir
      try {
        if (req.file.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      } catch {
        /* ignore */
      }

      res.json({
        success: true,
        data: {
          orderUuid: final.uuid,
          orderNumber: final.order_number,
          status: final.status,
          aiStatus,
          proofUrl,
          autoLiberated: autoLiberate,
          summary:
            (aiPayload.summary as string) ||
            (autoLiberate
              ? 'Comprovante validado pela IA. Pedido liberado.'
              : 'Comprovante enviado. Aguarde o funcionário do bar validar e liberar o preparo.'),
          ai: aiPayload,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  private mapStaffOrder(row: any) {
    let items: unknown[] = [];
    let proofAi: unknown = null;
    try {
      items =
        typeof row.items_json === 'string' ? JSON.parse(row.items_json) : row.items_json || [];
    } catch {
      items = [];
    }
    try {
      proofAi =
        typeof row.proof_ai_json === 'string'
          ? JSON.parse(row.proof_ai_json)
          : row.proof_ai_json || null;
    } catch {
      proofAi = null;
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
      guestId: row.guest_id != null ? Number(row.guest_id) : null,
      unitId: row.unit_id != null ? Number(row.unit_id) : null,
      unitNumber: row.unit_number ? String(row.unit_number) : null,
      propertyId: Number(row.property_id),
      propertyName: row.property_name ? String(row.property_name) : null,
      reservationId: row.reservation_id != null ? Number(row.reservation_id) : null,
      notes: row.notes ? String(row.notes) : null,
      items,
      pixProvider: row.pix_provider ? String(row.pix_provider) : null,
      pixTxid: row.pix_txid ? String(row.pix_txid) : null,
      pixBrCode: row.pix_br_code ? String(row.pix_br_code) : null,
      transactionId: row.transaction_id != null ? Number(row.transaction_id) : null,
      stockReserved: Number(row.stock_reserved) === 1,
      proofUrl: row.proof_url ? String(row.proof_url) : null,
      proofAiStatus: row.proof_ai_status ? String(row.proof_ai_status) : 'none',
      proofAi,
      cancelledBy: row.cancelled_by ? String(row.cancelled_by) : null,
      cancelReason: row.cancel_reason ? String(row.cancel_reason) : null,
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
      const scope = String(req.query.scope || '').trim().toLowerCase();
      const isAdmin = scope === 'admin';
      const defaultDays = isAdmin ? 7 : 2;
      const days = Math.min(Math.max(parseInt(String(req.query.days || String(defaultDays)), 10) || defaultDays, 1), 30);

      const params: unknown[] = [days];
      const statuses = isAdmin
        ? `'pending_payment','awaiting_proof','paid','preparing','delivered','cancelled'`
        : `'awaiting_proof','paid','preparing','delivered','cancelled'`;
      let where = `go.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
        AND go.status IN (${statuses})`;
      // PIX cancelado pelo hóspede antes de pagar nunca chegou à fila do bar
      if (!isAdmin) where += ` AND NOT (go.status = 'cancelled' AND go.cancelled_by <=> 'guest' AND go.charge_type = 'pix')`;

      if (propertyId && !Number.isNaN(propertyId)) {
        where += ` AND go.property_id = ?`;
        params.push(propertyId);
      }
      if (
        statusFilter &&
        ['pending_payment', 'awaiting_proof', 'paid', 'preparing', 'delivered', 'cancelled'].includes(
          statusFilter,
        )
      ) {
        where += ` AND go.status = ?`;
        params.push(statusFilter);
      }

      const orderBy = isAdmin
        ? `go.created_at DESC, go.id DESC`
        : `FIELD(go.status, 'awaiting_proof', 'paid', 'preparing', 'delivered', 'cancelled'),
          go.paid_at IS NULL, go.paid_at ASC, go.created_at ASC`;

      const rows = await AppDataSource.query(
        `
        SELECT go.*, p.name AS property_name
        FROM guest_orders go
        LEFT JOIN properties p ON p.id = go.property_id
        WHERE ${where}
        ORDER BY ${orderBy}
      `,
        params,
      );

      const orders = (rows || []).map((r: any) => this.mapStaffOrder(r));
      const counts = {
        pendingPayment: orders.filter((o: { status: string }) => o.status === 'pending_payment').length,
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

      // Staff confirmou comprovante → libera financeiro (estoque já reservado em awaiting)
      if (current === 'awaiting_proof' && nextStatus === 'paid') {
        await this.markPaidAndFinance(order);
      } else if (nextStatus === 'cancelled') {
        await AppDataSource.query(
          `UPDATE guest_orders SET status = 'cancelled', cancelled_by = 'staff', cancelled_at = NOW(), updated_at = NOW() WHERE uuid = ?`,
          [uuid],
        );
        order.status = 'cancelled';
        await this.restoreStockForOrder(order);
        await this.voidRoomCharge(order);
      } else {
        await AppDataSource.query(
          `UPDATE guest_orders SET status = ?, updated_at = NOW() WHERE uuid = ?`,
          [nextStatus, uuid],
        );
        // Reabriu pedido cancelado → reserva estoque de novo
        if (current === 'cancelled' && ['awaiting_proof', 'paid', 'preparing'].includes(nextStatus)) {
          const refreshedOrder = await AppDataSource.query(
            `SELECT * FROM guest_orders WHERE uuid = ? LIMIT 1`,
            [uuid],
          );
          if (refreshedOrder?.[0]) {
            await this.reserveStockForOrder(refreshedOrder[0]);
            await this.reopenRoomCharge(refreshedOrder[0]);
          }
          await AppDataSource.query(
            `UPDATE guest_orders SET cancelled_by = NULL, cancel_reason = NULL, cancelled_at = NULL WHERE uuid = ?`,
            [uuid],
          );
        }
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
          nextStatus === 'cancelled'
            ? 'Pedido cancelado. Estoque devolvido.'
            : current === 'awaiting_proof' && nextStatus === 'paid'
              ? 'Comprovante validado. Pedido liberado para preparo.'
              : 'Status atualizado.',
      });
    } catch (error) {
      next(error);
    }
  }
}
