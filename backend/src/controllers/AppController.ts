import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { AppDataSource } from '@/config/database';
import { env } from '@/config/env';
import { AppError } from '@/middlewares/error.middleware';
import type { AuthRequest } from '@/middlewares/auth.middleware';
import { StorageService } from '@/services/StorageService';
import { ensureAppSchema } from '@/services/app/ensureAppSchema';
import { GuestServiceCatalog } from '@/services/guestServices/GuestServiceCatalog';
import { GuestOrderController, guestCancelMode, sanitizeVisitorToken } from '@/controllers/GuestOrderController';

type Actor =
  | { kind: 'guest'; guestId: number; key: string }
  | { kind: 'visitor'; visitorToken: string; key: string };

type AppRequest = Request & { appActor?: Actor };

const DEFAULT_PROPERTY_SLUG = process.env.APP_DEFAULT_PROPERTY_SLUG || 'ibiunature-aqua-resort';
const REQUEST_STATUS = ['received', 'in_progress', 'resolved'] as const;
const LEGACY_REQUEST_STATUS = ['pending', 'in_progress', 'completed'] as const;
const LEGACY_CATEGORY: Record<string, string> = {
  housekeeping: 'Limpeza / Camareira',
  maintenance: 'Manutenção',
  roomservice: 'Room Service',
  concierge: 'Concierge',
  transport: 'Transporte',
  other: 'Outro',
};

const orders = new GuestOrderController();

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw as T;
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return fallback;
  }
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

function cleanupFiles(req: Request) {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  for (const list of Object.values(files || {})) {
    for (const file of list) {
      if (file.path && fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          /* arquivo temporário já removido */
        }
      }
    }
  }
}

function filesOf(req: Request, field: string): Express.Multer.File[] {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  return files?.[field] || [];
}

/** Etapa (0–5) que o app mostra: recebido, aceito, em preparo, pronto, saiu para entrega, entregue. */
export function orderStage(status: string, appStage: number | null): number {
  if (status === 'delivered') return 5;
  if (status === 'preparing') return Math.min(4, Math.max(2, appStage ?? 2));
  if (status === 'paid') return Math.min(1, appStage ?? 0);
  return 0;
}

function paymentLabel(chargeType: string) {
  return chargeType === 'room' ? 'Conta da hospedagem' : chargeType === 'card' ? 'Cartão' : 'PIX';
}

function mapOrder(row: any) {
  const items = parseJson<any[]>(row.items_json, []);
  const meta = parseJson<{ location?: string | null; lines?: Array<{ productId: number; preparation?: string | null; notes?: string | null; quantity: number }> }>(
    row.app_meta,
    {},
  );
  const lines = Array.isArray(meta.lines) ? meta.lines : [];
  const status = String(row.status);
  const chargeType = String(row.charge_type || 'pix');
  const detailed = lines.length
    ? lines.map((line) => {
        const item = items.find((it) => Number(it.productId) === Number(line.productId)) || {};
        return {
          productId: Number(line.productId),
          name: String(item.name || 'Item'),
          price: Number(item.price) || 0,
          image: item.image || null,
          quantity: Number(line.quantity) || 0,
          preparation: line.preparation || null,
          notes: line.notes || null,
        };
      })
    : items.map((it) => ({
        productId: Number(it.productId),
        name: String(it.name || 'Item'),
        price: Number(it.price) || 0,
        image: it.image || null,
        quantity: Number(it.quantity) || 0,
        preparation: null,
        notes: null,
      }));
  return {
    id: Number(row.id),
    uuid: String(row.uuid),
    orderNumber: String(row.order_number),
    status,
    stage: orderStage(status, row.app_stage != null ? Number(row.app_stage) : null),
    cancelled: status === 'cancelled',
    cancelledBy: row.cancelled_by ? String(row.cancelled_by) : null,
    cancelReason: row.cancel_reason ? String(row.cancel_reason) : null,
    cancelMode: guestCancelMode(row),
    chargeType,
    payment: meta && (meta as any).payment ? String((meta as any).payment) : paymentLabel(chargeType),
    paymentConfirmed: ['paid', 'preparing', 'delivered'].includes(status),
    total: Number(row.total_amount) || 0,
    guestName: String(row.guest_name || ''),
    guestId: row.guest_id != null ? Number(row.guest_id) : null,
    propertyId: Number(row.property_id),
    propertyName: row.property_name ? String(row.property_name) : null,
    reservationId: row.reservation_id != null ? Number(row.reservation_id) : null,
    unitNumber: row.unit_number ? String(row.unit_number) : null,
    location: meta.location || (row.unit_number ? `Apartamento ${row.unit_number}` : 'Retirada no balcão'),
    notes: row.notes ? String(row.notes) : null,
    visitor: !!row.app_visitor_token,
    items: detailed,
    pixBrCode: status === 'pending_payment' ? row.pix_br_code || null : null,
    createdAt: row.created_at,
    paidAt: row.paid_at || null,
    updatedAt: row.updated_at,
  };
}

function mapRequest(row: any, source: 'app' | 'portal') {
  const statusIndex =
    source === 'app'
      ? Math.max(0, REQUEST_STATUS.indexOf(row.status))
      : Math.max(0, LEGACY_REQUEST_STATUS.indexOf(row.status));
  return {
    id: Number(row.id),
    source,
    key: `${source}-${row.id}`,
    propertyId: row.property_id != null ? Number(row.property_id) : null,
    guestId: row.guest_id != null ? Number(row.guest_id) : null,
    reservationId: row.reservation_id != null ? Number(row.reservation_id) : null,
    requesterName: row.requester_name ? String(row.requester_name) : null,
    visitor: !!row.visitor_token,
    category: source === 'app' ? String(row.category) : LEGACY_CATEGORY[row.category] || 'Solicitação',
    description: String(row.description || ''),
    location: row.location ? String(row.location) : row.unit_number ? `Apartamento ${row.unit_number}` : '',
    quantity: row.quantity != null ? Number(row.quantity) : null,
    preferredTime: row.preferred_time || null,
    photoUrl: row.photo_url ? StorageService.resolvePublicUrl(String(row.photo_url)) : null,
    status: statusIndex,
    cancelled: row.status === 'cancelled',
    priority: row.priority === 'high' || row.priority === 'urgent' ? 'Alta' : 'Normal',
    responsible: row.responsible ? String(row.responsible) : null,
    staffNotes: row.staff_notes ? String(row.staff_notes) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: any) {
  return {
    id: Number(row.id),
    sender: String(row.sender) as 'guest' | 'team',
    text: String(row.body),
    authorName: row.author_name ? String(row.author_name) : null,
    createdAt: row.created_at,
  };
}

function mapTerm(row: any) {
  return {
    id: Number(row.id),
    uuid: String(row.uuid),
    propertyId: Number(row.property_id),
    propertyName: row.property_name ? String(row.property_name) : null,
    reservationId: row.reservation_id != null ? Number(row.reservation_id) : null,
    reservationNumber: row.reservation_number ? String(row.reservation_number) : null,
    type: String(row.type) as 'check-in' | 'check-out',
    origin: String(row.origin),
    guestName: String(row.guest_name),
    email: String(row.email),
    phone: String(row.phone),
    companions: parseJson<string[]>(row.companions, []),
    photos: parseJson<Array<{ name: string; url: string }>>(row.photos, []).map((photo) => ({
      name: photo.name,
      url: StorageService.resolvePublicUrl(photo.url) || photo.url,
    })),
    checklist: parseJson<Record<string, boolean>>(row.checklist, {}),
    signatureUrl: StorageService.resolvePublicUrl(String(row.signature_url)) || String(row.signature_url),
    createdAt: row.created_at,
  };
}

function mapReview(row: any) {
  return {
    id: Number(row.id),
    propertyId: Number(row.property_id),
    propertyName: row.property_name ? String(row.property_name) : null,
    reservationId: row.reservation_id != null ? Number(row.reservation_id) : null,
    guestName: String(row.guest_name),
    rating: Number(row.rating),
    category: String(row.category),
    comment: String(row.comment),
    createdAt: row.created_at,
  };
}

function stayStage(row: any): 'future' | 'active' | 'finished' {
  const status = String(row.status);
  if (status === 'checked_in') return 'active';
  if (status === 'checked_out' || status === 'cancelled' || status === 'no_show') return 'finished';
  const today = new Date().toISOString().slice(0, 10);
  const checkIn = new Date(row.check_in).toISOString().slice(0, 10);
  const checkOut = new Date(row.check_out).toISOString().slice(0, 10);
  if (checkOut < today) return 'finished';
  return checkIn <= today ? 'active' : 'future';
}

function mapStay(row: any) {
  return {
    reservationId: Number(row.id),
    reservationNumber: String(row.reservation_number),
    propertyId: Number(row.property_id),
    propertyName: row.property_name ? String(row.property_name) : null,
    unitId: row.unit_id != null ? Number(row.unit_id) : null,
    unitNumber: row.unit_number ? String(row.unit_number) : null,
    unitName: row.unit_name ? String(row.unit_name) : null,
    checkIn: row.check_in,
    checkOut: row.check_out,
    checkInTime: row.check_in_time || null,
    checkOutTime: row.check_out_time || null,
    nights: Number(row.nights) || 0,
    adults: Number(row.adults) || 0,
    children: Number(row.children) || 0,
    status: String(row.status),
    stage: stayStage(row),
    total: Number(row.total_amount) || 0,
    paid: Number(row.paid_amount) || 0,
    balance: row.balance != null ? Number(row.balance) : 0,
    wifiNetwork: row.wifi_network || null,
    wifiPassword: row.wifi_password || null,
  };
}

function isoDay(raw: unknown): string {
  const value = String(raw || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : new Date().toISOString().slice(0, 10);
}

async function occupancyFor(propertyId: number, day: string) {
  const rows = await AppDataSource.query(
    `SELECT
       (SELECT COUNT(*) FROM units WHERE property_id = ? AND deleted_at IS NULL) AS units,
       (SELECT COUNT(DISTINCT r.unit_id) FROM reservations r
         WHERE r.property_id = ? AND r.deleted_at IS NULL AND r.unit_id IS NOT NULL
           AND r.status IN ('confirmed','checked_in')
           AND DATE(r.check_in) <= ? AND DATE(r.check_out) > ?) AS occupied`,
    [propertyId, propertyId, day, day],
  );
  const units = Number(rows?.[0]?.units) || 0;
  const occupied = Math.min(units, Number(rows?.[0]?.occupied) || 0);
  return { units, occupied, occupancy: units ? Math.round((occupied / units) * 100) : 0 };
}

async function loadStays(guestId: number) {
  return AppDataSource.query(
    `SELECT r.*, p.name AS property_name, p.wifi_network, p.wifi_password, u.number AS unit_number, u.name AS unit_name
     FROM reservations r
     LEFT JOIN properties p ON p.id = r.property_id
     LEFT JOIN units u ON u.id = r.unit_id
     WHERE r.guest_id = ? AND r.deleted_at IS NULL AND r.status NOT IN ('cancelled','no_show')
     ORDER BY r.check_in DESC
     LIMIT 30`,
    [guestId],
  );
}

/** Hospedagem em foco: em andamento > próxima > última encerrada. */
async function currentStay(guestId: number) {
  const rows: any[] = await loadStays(guestId);
  if (!rows.length) return null;
  const active = rows.find((row) => stayStage(row) === 'active');
  if (active) return active;
  const future = rows
    .filter((row) => stayStage(row) === 'future')
    .sort((a, b) => new Date(a.check_in).getTime() - new Date(b.check_in).getTime())[0];
  return future || rows[0];
}

async function resolveProperty(opts: { propertyId?: number; slug?: string }) {
  if (opts.propertyId) {
    const rows = await AppDataSource.query(
      `SELECT id, name, city, state, images, settings FROM properties WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [opts.propertyId],
    );
    if (rows?.length) return rows[0];
  }
  const slug = slugify(opts.slug || DEFAULT_PROPERTY_SLUG);
  const rows = await AppDataSource.query(
    `SELECT id, name, city, state, images, settings FROM properties
     WHERE deleted_at IS NULL
       AND (JSON_UNQUOTE(JSON_EXTRACT(settings, '$.guestOrderSlug')) = ?
            OR LOWER(REPLACE(REPLACE(REPLACE(name, ' ', '-'), '--', '-'), '--', '-')) = ?)
     LIMIT 1`,
    [slug, slug],
  );
  if (rows?.length) return rows[0];
  const fallback = await AppDataSource.query(
    `SELECT id, name, city, state, images, settings FROM properties WHERE deleted_at IS NULL ORDER BY id ASC LIMIT 1`,
  );
  if (!fallback?.length) throw new AppError('Nenhum empreendimento cadastrado.', 404);
  return fallback[0];
}

function propertyPayload(row: any) {
  const settings = parseJson<Record<string, any>>(row.settings, {});
  const images = parseJson<unknown>(row.images, []);
  const firstImage = Array.isArray(images) ? images.find((img) => typeof img === 'string') : null;
  return {
    id: Number(row.id),
    name: String(row.name),
    city: row.city || null,
    state: row.state || null,
    slug: String(settings.guestOrderSlug || '').trim() || slugify(String(row.name)),
    image: firstImage ? StorageService.resolvePublicUrl(String(firstImage)) : null,
    guestOrderEnabled: settings.guestOrderEnabled !== false,
  };
}

function numberParam(value: unknown): number | undefined {
  const parsed = parseInt(String(value ?? ''), 10);
  return parsed > 0 ? parsed : undefined;
}

export class AppController {
  /** Hóspede (Bearer do portal) ou visitante (X-Visitor-Token gerado no aparelho). */
  actor = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await ensureAppSchema();
      const header = String(req.headers.authorization || '');
      if (header.startsWith('Bearer ')) {
        try {
          const decoded = jwt.verify(header.slice(7), env.JWT_SECRET) as { guestId?: number; type?: string };
          if (decoded?.type === 'guest' && Number(decoded.guestId) > 0) {
            req.appActor = { kind: 'guest', guestId: Number(decoded.guestId), key: `g:${Number(decoded.guestId)}` };
            return next();
          }
        } catch {
          throw new AppError('Sua sessão expirou. Entre novamente.', 401);
        }
        throw new AppError('Use a conta de hóspede para esta área.', 403);
      }
      const visitorToken = sanitizeVisitorToken(req.header('x-visitor-token'));
      if (visitorToken) {
        req.appActor = { kind: 'visitor', visitorToken, key: `v:${visitorToken}` };
        return next();
      }
      throw new AppError('Sessão do app não identificada.', 401);
    } catch (error) {
      next(error);
    }
  };

  ensureStaff = async (_req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      await ensureAppSchema();
      next();
    } catch (error) {
      next(error);
    }
  };

  private guestOnly(req: AppRequest): number {
    if (req.appActor?.kind !== 'guest') throw new AppError('Entre com sua conta de hóspede para continuar.', 403);
    return req.appActor.guestId;
  }

  private async actorName(actor: Actor, fallback?: string): Promise<string | null> {
    if (actor.kind === 'visitor') return text(fallback, 160) || 'Visitante';
    const rows = await AppDataSource.query(`SELECT first_name, last_name FROM guests WHERE id = ? LIMIT 1`, [actor.guestId]);
    return rows?.[0] ? `${rows[0].first_name || ''} ${rows[0].last_name || ''}`.trim() : null;
  }

  /** GET /app/context?propertyId=&slug=&unit= — empreendimento e unidade do QR. */
  context = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const property = await resolveProperty({ propertyId: numberParam(req.query.propertyId), slug: text(req.query.slug, 80) });
      const rawUnit = text(req.query.unit, 40);
      let unit: { id: number; number: string; name: string | null } | null = null;
      const digits = rawUnit.match(/\d{1,4}/)?.[0];
      if (digits) {
        const rows = await AppDataSource.query(
          `SELECT id, number, name FROM units
           WHERE property_id = ? AND deleted_at IS NULL
             AND (number = ? OR number = ? OR CAST(number AS UNSIGNED) = ?)
           ORDER BY id ASC LIMIT 1`,
          [property.id, digits, digits.padStart(2, '0'), Number(digits)],
        );
        if (rows?.length) unit = { id: Number(rows[0].id), number: String(rows[0].number), name: rows[0].name || null };
      }
      res.json({ success: true, data: { property: propertyPayload(property), unit } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/me — perfil do hóspede e a hospedagem em foco. */
  me = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      if (actor.kind === 'visitor') {
        res.json({ success: true, data: { visitor: true, guest: null, stay: null, stays: [] } });
        return;
      }
      const guests = await AppDataSource.query(
        `SELECT id, first_name, last_name, email, phone, document_number FROM guests WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [actor.guestId],
      );
      if (!guests?.length) throw new AppError('Hóspede não encontrado.', 404);
      const g = guests[0];
      const rows: any[] = await loadStays(actor.guestId);
      const focus = await currentStay(actor.guestId);
      res.json({
        success: true,
        data: {
          visitor: false,
          guest: {
            id: Number(g.id),
            firstName: g.first_name || '',
            lastName: g.last_name || '',
            email: g.email || null,
            phone: g.phone || null,
            documentNumber: g.document_number || null,
          },
          stay: focus ? mapStay(focus) : null,
          stays: rows.map(mapStay),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/orders — pedidos do hóspede (conta) ou do visitante (aparelho). */
  listOrders = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      const where = actor.kind === 'guest' ? 'go.guest_id = ?' : 'go.app_visitor_token = ?';
      const param = actor.kind === 'guest' ? actor.guestId : actor.visitorToken;
      const rows = await AppDataSource.query(
        `SELECT go.*, p.name AS property_name
         FROM guest_orders go
         LEFT JOIN properties p ON p.id = go.property_id
         WHERE ${where} AND go.created_at >= DATE_SUB(NOW(), INTERVAL 120 DAY)
         ORDER BY go.created_at DESC, go.id DESC
         LIMIT 100`,
        [param],
      );
      res.json({ success: true, data: { orders: rows.map(mapOrder) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/orders/:uuid/cancel { reason? } — o próprio hóspede desiste do pedido. */
  guestCancelOrder = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      const order = await this.loadOrder(String(req.params.uuid || ''));
      const owns =
        actor.kind === 'guest'
          ? Number(order.guest_id) === actor.guestId
          : !!order.app_visitor_token && String(order.app_visitor_token) === actor.visitorToken;
      if (!owns) throw new AppError('Pedido não encontrado.', 404);
      await orders.cancelByGuest(order, text(req.body?.reason, 200) || null);
      const refreshed = await this.loadOrder(String(order.uuid));
      res.json({ success: true, data: { order: mapOrder(refreshed) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/services?propertyId= — serviços que o hóspede pode solicitar (Cadastros → Serviços do Hóspede). */
  listServices = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const property = await resolveProperty({ propertyId: numberParam(req.query.propertyId), slug: text(req.query.slug, 80) });
      res.json({ success: true, data: { services: await GuestServiceCatalog.listForApp(Number(property.id)) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/requests */
  listRequests = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      const rows = await AppDataSource.query(
        `SELECT * FROM app_requests WHERE ${actor.kind === 'guest' ? 'guest_id' : 'visitor_token'} = ?
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [actor.kind === 'guest' ? actor.guestId : actor.visitorToken],
      );
      res.json({ success: true, data: { requests: rows.map((row: any) => mapRequest(row, 'app')) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/requests (multipart: photo opcional) */
  createRequest = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      const category = text(req.body?.category, 80);
      const description = text(req.body?.description, 2000);
      const location = text(req.body?.location, 120);
      const quantity = Math.min(99, Math.max(1, parseInt(String(req.body?.quantity || '1'), 10) || 1));
      const preferredTime = /^\d{2}:\d{2}$/.test(String(req.body?.preferredTime || '')) ? String(req.body.preferredTime) : null;
      const serviceId = numberParam(req.body?.serviceId);
      if (!serviceId && !category) throw new AppError('Escolha o serviço desejado.', 400);
      if (!serviceId && !description) throw new AppError('Conte para a gente o que você precisa.', 400);
      if (!location) throw new AppError('Informe o local do atendimento.', 400);

      let propertyId = numberParam(req.body?.propertyId);
      let reservationId: number | null = null;
      if (actor.kind === 'guest') {
        const stay = await currentStay(actor.guestId);
        if (stay) {
          reservationId = Number(stay.id);
          propertyId = propertyId || Number(stay.property_id);
        }
      }
      const property = await resolveProperty({ propertyId });

      // Sem serviceId = versão antiga do app ainda aberta no aparelho: mantém o fluxo por nome.
      const service = serviceId ? await GuestServiceCatalog.assertRequestable(serviceId, Number(property.id), actor.kind === 'guest') : null;
      if (service?.requireDescription && !description) throw new AppError('Conte para a gente o que você precisa.', 400);
      if (service?.askQuantity && quantity > service.maxQuantity) {
        throw new AppError(`Quantidade máxima para ${service.name}: ${service.maxQuantity}.`, 400);
      }

      let photoUrl: string | null = null;
      const photo = service && !service.askPhoto ? undefined : filesOf(req, 'photo')[0];
      if (photo) {
        const uploaded = await StorageService.uploadFile(photo, req, `app/requests/${property.id}`);
        photoUrl = uploaded.url;
      }

      const uuid = uuidv4();
      await AppDataSource.query(
        `INSERT INTO app_requests (
           uuid, property_id, guest_id, reservation_id, visitor_token, requester_name,
           category, description, location, quantity, preferred_time, photo_url, priority, service_id, department
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuid,
          property.id,
          actor.kind === 'guest' ? actor.guestId : null,
          reservationId,
          actor.kind === 'visitor' ? actor.visitorToken : null,
          await this.actorName(actor, req.body?.requesterName),
          service ? service.name : category,
          description || 'Sem observações',
          location,
          service && !service.askQuantity ? null : quantity,
          service && !service.askTime ? null : preferredTime,
          photoUrl,
          service ? service.priority : category === 'Manutenção' ? 'high' : 'normal',
          service?.id ?? null,
          service?.department ?? null,
        ],
      );
      const rows = await AppDataSource.query(`SELECT * FROM app_requests WHERE uuid = ? LIMIT 1`, [uuid]);
      res.status(201).json({ success: true, data: { request: mapRequest(rows[0], 'app') } });
    } catch (error) {
      next(error);
    } finally {
      cleanupFiles(req);
    }
  };

  /** GET /app/messages?propertyId= */
  listMessages = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      const property = await resolveProperty({ propertyId: numberParam(req.query.propertyId) });
      const rows = await AppDataSource.query(
        `SELECT * FROM app_messages WHERE property_id = ? AND conversation_key = ? ORDER BY id ASC LIMIT 300`,
        [property.id, actor.key],
      );
      await AppDataSource.query(
        `UPDATE app_messages SET read_by_guest_at = NOW()
         WHERE property_id = ? AND conversation_key = ? AND sender = 'team' AND read_by_guest_at IS NULL`,
        [property.id, actor.key],
      );
      res.json({ success: true, data: { messages: rows.map(mapMessage) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/messages { propertyId, text, name? } */
  sendMessage = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.appActor!;
      const body = text(req.body?.text, 2000);
      if (!body) throw new AppError('Escreva sua mensagem.', 400);
      const property = await resolveProperty({ propertyId: numberParam(req.body?.propertyId) });
      let reservationId: number | null = null;
      if (actor.kind === 'guest') {
        const stay = await currentStay(actor.guestId);
        reservationId = stay ? Number(stay.id) : null;
      }
      const result = await AppDataSource.query(
        `INSERT INTO app_messages (property_id, conversation_key, guest_id, reservation_id, visitor_token, author_name, sender, body)
         VALUES (?, ?, ?, ?, ?, ?, 'guest', ?)`,
        [
          property.id,
          actor.key,
          actor.kind === 'guest' ? actor.guestId : null,
          reservationId,
          actor.kind === 'visitor' ? actor.visitorToken : null,
          await this.actorName(actor, req.body?.name),
          body,
        ],
      );
      const rows = await AppDataSource.query(`SELECT * FROM app_messages WHERE id = ? LIMIT 1`, [result.insertId]);
      res.status(201).json({ success: true, data: { message: mapMessage(rows[0]) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/reviews/mine */
  myReviews = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const guestId = this.guestOnly(req);
      const rows = await AppDataSource.query(
        `SELECT ar.*, p.name AS property_name FROM app_reviews ar
         LEFT JOIN properties p ON p.id = ar.property_id
         WHERE ar.guest_id = ? ORDER BY ar.created_at DESC LIMIT 50`,
        [guestId],
      );
      res.json({ success: true, data: { reviews: rows.map(mapReview) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/reviews { rating, category, comment } — uma avaliação por hospedagem (reenvio atualiza). */
  createReview = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const guestId = this.guestOnly(req);
      const rating = parseInt(String(req.body?.rating || ''), 10);
      const category = text(req.body?.category, 80) || 'Experiência geral';
      const comment = text(req.body?.comment, 3000);
      if (!(rating >= 1 && rating <= 5)) throw new AppError('Escolha uma nota de 1 a 5 estrelas.', 400);
      if (!comment) throw new AppError('Escreva um comentário para concluir.', 400);
      const stay = await currentStay(guestId);
      if (!stay) throw new AppError('Não encontramos uma hospedagem sua para avaliar.', 400);
      const name = (await this.actorName(req.appActor!)) || 'Hóspede';
      const existing = await AppDataSource.query(
        `SELECT id FROM app_reviews WHERE guest_id = ? AND reservation_id = ? LIMIT 1`,
        [guestId, stay.id],
      );
      let id: number;
      if (existing?.length) {
        id = Number(existing[0].id);
        await AppDataSource.query(
          `UPDATE app_reviews SET rating = ?, category = ?, comment = ?, guest_name = ? WHERE id = ?`,
          [rating, category, comment, name, id],
        );
      } else {
        const result = await AppDataSource.query(
          `INSERT INTO app_reviews (property_id, guest_id, reservation_id, guest_name, rating, category, comment)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [stay.property_id, guestId, stay.id, name, rating, category, comment],
        );
        id = Number(result.insertId);
      }
      const rows = await AppDataSource.query(
        `SELECT ar.*, p.name AS property_name FROM app_reviews ar LEFT JOIN properties p ON p.id = ar.property_id WHERE ar.id = ?`,
        [id],
      );
      res.status(201).json({ success: true, data: { review: mapReview(rows[0]) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/terms/mine */
  myTerms = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const guestId = this.guestOnly(req);
      const rows = await AppDataSource.query(
        `SELECT t.*, p.name AS property_name, r.reservation_number FROM app_stay_terms t
         LEFT JOIN properties p ON p.id = t.property_id
         LEFT JOIN reservations r ON r.id = t.reservation_id
         WHERE t.guest_id = ? ORDER BY t.created_at DESC LIMIT 20`,
        [guestId],
      );
      res.json({ success: true, data: { terms: rows.map(mapTerm) } });
    } catch (error) {
      next(error);
    }
  };

  private async saveTerm(
    req: Request,
    opts: { origin: 'guest' | 'staff'; reservation: any; guestId: number | null; createdBy: number | null },
  ) {
    const type = req.body?.type === 'check-out' ? 'check-out' : req.body?.type === 'check-in' ? 'check-in' : null;
    if (!type) throw new AppError('Informe se o termo é de entrada ou de saída.', 400);
    const guestName = text(req.body?.guestName, 160);
    const email = text(req.body?.email, 160);
    const phone = text(req.body?.phone, 40);
    if (guestName.length < 3) throw new AppError('Informe o nome completo do responsável.', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Informe um e-mail válido.', 400);
    if (phone.replace(/\D/g, '').length < 10) throw new AppError('Informe um telefone com DDD.', 400);
    const companions = parseJson<unknown[]>(req.body?.companions, [])
      .map((item) => text(item, 160))
      .filter(Boolean)
      .slice(0, 30);
    const rawChecklist = parseJson<Record<string, unknown>>(req.body?.checklist, {});
    const checklist =
      type === 'check-out'
        ? { keys: rawChecklist.keys === true, review: rawChecklist.review === true, condition: rawChecklist.condition === true }
        : null;
    if (checklist && !Object.values(checklist).every(Boolean)) {
      throw new AppError('Confirme todos os itens do checklist de saída.', 400);
    }
    const signature = filesOf(req, 'signature')[0];
    if (!signature) throw new AppError('Assine o termo para concluir.', 400);
    const photos = filesOf(req, 'photos').slice(0, 5);

    const folder = `app/terms/${opts.reservation?.property_id || 'geral'}/${opts.reservation?.id || 'sem-reserva'}`;
    const signatureUpload = await StorageService.uploadFile(signature, req, folder);
    const photoUploads: Array<{ name: string; url: string }> = [];
    for (const photo of photos) {
      const uploaded = await StorageService.uploadFile(photo, req, folder);
      photoUploads.push({ name: photo.originalname, url: uploaded.url });
    }

    const uuid = uuidv4();
    await AppDataSource.query(
      `INSERT INTO app_stay_terms (
         uuid, property_id, reservation_id, guest_id, type, origin, guest_name, email, phone,
         companions, photos, checklist, signature_url, created_by, ip
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid,
        opts.reservation.property_id,
        opts.reservation.id,
        opts.guestId,
        type,
        opts.origin,
        guestName,
        email,
        phone,
        JSON.stringify(companions),
        JSON.stringify(photoUploads),
        checklist ? JSON.stringify(checklist) : null,
        signatureUpload.url,
        opts.createdBy,
        String(req.ip || '').slice(0, 64),
      ],
    );
    const rows = await AppDataSource.query(
      `SELECT t.*, p.name AS property_name, r.reservation_number FROM app_stay_terms t
       LEFT JOIN properties p ON p.id = t.property_id
       LEFT JOIN reservations r ON r.id = t.reservation_id
       WHERE t.uuid = ? LIMIT 1`,
      [uuid],
    );
    return mapTerm(rows[0]);
  }

  /** POST /app/terms (multipart: signature, photos[]) — termo assinado pelo próprio hóspede. */
  createTerm = async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const guestId = this.guestOnly(req);
      const stay = await currentStay(guestId);
      if (!stay) throw new AppError('Não encontramos uma hospedagem sua para registrar o termo.', 400);
      const term = await this.saveTerm(req, { origin: 'guest', reservation: stay, guestId, createdBy: null });
      res.status(201).json({ success: true, data: { term } });
    } catch (error) {
      next(error);
    } finally {
      cleanupFiles(req);
    }
  };

  // ---------------------------------------------------------------------------
  // Equipe (Manager)
  // ---------------------------------------------------------------------------

  /** GET /app/staff/properties — empreendimentos com unidades e ocupação de hoje. */
  staffProperties = async (_req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rows = await AppDataSource.query(
        `SELECT id, name, city, state, images, settings FROM properties WHERE deleted_at IS NULL ORDER BY name ASC`,
      );
      const today = isoDay(null);
      const properties = [];
      for (const row of rows) {
        properties.push({ ...propertyPayload(row), ...(await occupancyFor(Number(row.id), today)) });
      }
      res.json({ success: true, data: { properties } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/summary?propertyId=&date= — números do início e do resumo do dia. */
  staffSummary = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      if (!propertyId) throw new AppError('Escolha o empreendimento.', 400);
      const day = isoDay(req.query.date);
      const lastWeek = new Date(`${day}T12:00:00`);
      lastWeek.setDate(lastWeek.getDate() - 7);
      const [current, previous, counts] = await Promise.all([
        occupancyFor(propertyId, day),
        occupancyFor(propertyId, lastWeek.toISOString().slice(0, 10)),
        AppDataSource.query(
          `SELECT
             SUM(DATE(check_in) = ? AND status IN ('pending','confirmed','checked_in')) AS arrivals,
             SUM(DATE(check_out) = ? AND status IN ('confirmed','checked_in','checked_out')) AS departures,
             SUM(status IN ('pending','confirmed','checked_in') AND DATE(check_out) >= ?) AS active,
             SUM(CASE WHEN status IN ('confirmed','checked_in') AND DATE(check_in) <= ? AND DATE(check_out) > ?
                      THEN COALESCE(adults,0) + COALESCE(children,0) ELSE 0 END) AS guests
           FROM reservations
           WHERE property_id = ? AND deleted_at IS NULL`,
          [day, day, day, day, day, propertyId],
        ),
      ]);
      res.json({
        success: true,
        data: {
          date: day,
          ...current,
          occupancyChange: current.occupancy - previous.occupancy,
          arrivals: Number(counts?.[0]?.arrivals) || 0,
          departures: Number(counts?.[0]?.departures) || 0,
          activeReservations: Number(counts?.[0]?.active) || 0,
          guests: Number(counts?.[0]?.guests) || 0,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/finance?propertyId= — receita do mês, recebido, a receber, consumo em conta e últimos recebimentos. */
  staffFinance = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      if (!propertyId) throw new AppError('Escolha o empreendimento.', 400);
      const today = new Date();
      const monthStart = isoDay(new Date(today.getFullYear(), today.getMonth(), 1).toISOString());
      const nextMonth = isoDay(new Date(today.getFullYear(), today.getMonth() + 1, 1).toISOString());
      const prevStart = isoDay(new Date(today.getFullYear(), today.getMonth() - 1, 1).toISOString());
      const txDate = `COALESCE(t.payment_date, t.due_date, DATE(t.created_at))`;
      const totals = await AppDataSource.query(
        `SELECT
           COALESCE(SUM(CASE WHEN ${txDate} >= ? AND ${txDate} < ? THEN t.amount END), 0) AS revenue,
           COALESCE(SUM(CASE WHEN ${txDate} >= ? AND ${txDate} < ? AND t.status = 'completed' THEN t.amount END), 0) AS received,
           COALESCE(SUM(CASE WHEN ${txDate} >= ? AND ${txDate} < ? AND t.status = 'pending' THEN t.amount END), 0) AS pending,
           COALESCE(SUM(CASE WHEN ${txDate} >= ? AND ${txDate} < ? THEN t.amount END), 0) AS previous
         FROM transactions t
         WHERE t.property_id = ? AND t.type = 'income' AND t.deleted_at IS NULL AND t.status IN ('pending','completed')`,
        [monthStart, nextMonth, monthStart, nextMonth, monthStart, nextMonth, prevStart, monthStart, propertyId],
      );
      const recent = await AppDataSource.query(
        `SELECT t.id, t.description, t.amount, ${txDate} AS paid_on, pm.name AS method,
                CONCAT_WS(' ', g.first_name, g.last_name) AS guest_name
         FROM transactions t
         LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
         LEFT JOIN reservations r ON r.id = t.reservation_id
         LEFT JOIN guests g ON g.id = r.guest_id
         WHERE t.property_id = ? AND t.type = 'income' AND t.status = 'completed' AND t.deleted_at IS NULL
         ORDER BY ${txDate} DESC, t.id DESC
         LIMIT 6`,
        [propertyId],
      );
      const charges = await AppDataSource.query(
        `SELECT go.*, p.name AS property_name FROM guest_orders go
         LEFT JOIN properties p ON p.id = go.property_id
         WHERE go.property_id = ? AND go.charge_type = 'room' AND go.status <> 'cancelled'
           AND go.created_at >= ? AND go.created_at < ?
         ORDER BY go.created_at DESC LIMIT 50`,
        [propertyId, monthStart, nextMonth],
      );
      const t = totals?.[0] || {};
      const revenue = Number(t.revenue) || 0;
      const previous = Number(t.previous) || 0;
      res.json({
        success: true,
        data: {
          month: monthStart.slice(0, 7),
          revenue,
          received: Number(t.received) || 0,
          pending: Number(t.pending) || 0,
          previous,
          growth: previous > 0 ? Math.round(((revenue - previous) / previous) * 100) : null,
          recent: recent.map((row: any) => ({
            id: Number(row.id),
            name: String(row.guest_name || '').trim() || String(row.description || 'Recebimento').slice(0, 80),
            description: String(row.description || ''),
            method: row.method ? String(row.method) : null,
            amount: Number(row.amount) || 0,
            date: row.paid_on,
          })),
          charges: charges.map(mapOrder),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/reports?propertyId=&period=month|previous|7d */
  staffReports = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      if (!propertyId) throw new AppError('Escolha o empreendimento.', 400);
      const period = req.query.period === 'previous' ? 'previous' : req.query.period === '7d' ? '7d' : 'month';
      const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const now = new Date();
      now.setHours(12, 0, 0, 0);
      let from: Date;
      let to: Date;
      if (period === 'previous') {
        from = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12);
        to = new Date(now.getFullYear(), now.getMonth(), 1, 12);
      } else if (period === '7d') {
        to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
        from = new Date(to.getTime() - 7 * 86400000);
      } else {
        from = new Date(now.getFullYear(), now.getMonth(), 1, 12);
        to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
      }
      const span = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000));
      const prevFrom = new Date(from.getTime() - span * 86400000);
      const fromIso = day(from);
      const toIso = day(to);

      const unitsRow = await AppDataSource.query(`SELECT COUNT(*) AS total FROM units WHERE property_id = ? AND deleted_at IS NULL`, [propertyId]);
      const units = Number(unitsRow?.[0]?.total) || 0;
      const stays: any[] = await AppDataSource.query(
        `SELECT id, unit_id, check_in, check_out, nights, total_amount, channel, booking_source
         FROM reservations
         WHERE property_id = ? AND deleted_at IS NULL AND status IN ('confirmed','checked_in','checked_out')
           AND DATE(check_in) < ? AND DATE(check_out) > ?`,
        [propertyId, toIso, fromIso],
      );
      const daily: Array<{ date: string; occupancy: number }> = [];
      let roomNights = 0;
      let lodgingRevenue = 0;
      for (let i = 0; i < span; i++) {
        const current = day(new Date(from.getTime() + i * 86400000));
        const occupiedUnits = new Set<number>();
        for (const stay of stays) {
          const checkIn = isoDay(new Date(stay.check_in).toISOString());
          const checkOut = isoDay(new Date(stay.check_out).toISOString());
          if (checkIn <= current && checkOut > current) {
            if (stay.unit_id) occupiedUnits.add(Number(stay.unit_id));
            const nights = Number(stay.nights) || 1;
            lodgingRevenue += (Number(stay.total_amount) || 0) / nights;
          }
        }
        roomNights += occupiedUnits.size;
        daily.push({ date: current, occupancy: units ? Math.min(100, Math.round((occupiedUnits.size / units) * 100)) : 0 });
      }

      const txDate = `COALESCE(payment_date, due_date, DATE(created_at))`;
      const revenueRows = await AppDataSource.query(
        `SELECT
           COALESCE(SUM(CASE WHEN ${txDate} >= ? AND ${txDate} < ? THEN amount END), 0) AS revenue,
           COALESCE(SUM(CASE WHEN ${txDate} >= ? AND ${txDate} < ? THEN amount END), 0) AS previous
         FROM transactions
         WHERE property_id = ? AND type = 'income' AND deleted_at IS NULL AND status IN ('pending','completed')`,
        [fromIso, toIso, day(prevFrom), fromIso, propertyId],
      );
      const consumptionRows = await AppDataSource.query(
        `SELECT COALESCE(SUM(total_amount), 0) AS total FROM guest_orders
         WHERE property_id = ? AND status IN ('paid','preparing','delivered') AND created_at >= ? AND created_at < ?`,
        [propertyId, fromIso, toIso],
      );
      const channelRows: any[] = await AppDataSource.query(
        `SELECT COALESCE(NULLIF(channel, ''), NULLIF(booking_source, ''), 'direct') AS channel, COUNT(*) AS total
         FROM reservations
         WHERE property_id = ? AND deleted_at IS NULL AND status <> 'cancelled' AND DATE(check_in) >= ? AND DATE(check_in) < ?
         GROUP BY 1 ORDER BY total DESC`,
        [propertyId, fromIso, toIso],
      );
      const channelTotal = channelRows.reduce((sum, row) => sum + Number(row.total), 0);
      const revenue = Number(revenueRows?.[0]?.revenue) || 0;
      const previous = Number(revenueRows?.[0]?.previous) || 0;
      const consumption = Number(consumptionRows?.[0]?.total) || 0;
      const capacity = units * span;
      res.json({
        success: true,
        data: {
          from: fromIso,
          to: day(new Date(to.getTime() - 86400000)),
          revenue,
          growth: previous > 0 ? Math.round(((revenue - previous) / previous) * 100) : null,
          occupancy: capacity ? Math.round((roomNights / capacity) * 100) : 0,
          roomNights,
          adr: roomNights ? Math.round((lodgingRevenue / roomNights) * 100) / 100 : 0,
          revpar: capacity ? Math.round((lodgingRevenue / capacity) * 100) / 100 : 0,
          lodging: Math.round(lodgingRevenue * 100) / 100,
          consumption,
          daily,
          channels: channelRows.map((row) => ({
            channel: String(row.channel),
            percent: channelTotal ? Math.round((Number(row.total) / channelTotal) * 100) : 0,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/staff/reservations/:id/notes { text } — acrescenta observação interna com data e autor. */
  staffAddNote = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = numberParam(req.params.id);
      const note = text(req.body?.text, 1000);
      if (!id) throw new AppError('Reserva inválida.', 400);
      if (!note) throw new AppError('Escreva a observação.', 400);
      const rows = await AppDataSource.query(`SELECT id, internal_notes FROM reservations WHERE id = ? AND deleted_at IS NULL`, [id]);
      if (!rows?.length) throw new AppError('Reserva não encontrada.', 404);
      const stamp = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      const line = `[${stamp}${req.user?.name ? ` · ${req.user.name}` : ''}] ${note}`;
      const internalNotes = rows[0].internal_notes ? `${rows[0].internal_notes}\n${line}` : line;
      await AppDataSource.query(`UPDATE reservations SET internal_notes = ?, updated_at = NOW() WHERE id = ?`, [internalNotes, id]);
      res.status(201).json({ success: true, data: { internalNotes } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/orders?propertyId=&days= */
  staffOrders = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      const days = Math.min(30, Math.max(1, parseInt(String(req.query.days || '3'), 10) || 3));
      const params: unknown[] = [days];
      let where = `go.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) AND go.status <> 'pending_payment'
        AND NOT (go.status = 'cancelled' AND go.cancelled_by <=> 'guest' AND go.charge_type = 'pix')`;
      if (propertyId) {
        where += ' AND go.property_id = ?';
        params.push(propertyId);
      }
      const rows = await AppDataSource.query(
        `SELECT go.*, p.name AS property_name FROM guest_orders go
         LEFT JOIN properties p ON p.id = go.property_id
         WHERE ${where}
         ORDER BY go.created_at DESC, go.id DESC LIMIT 200`,
        params,
      );
      res.json({ success: true, data: { orders: rows.map(mapOrder) } });
    } catch (error) {
      next(error);
    }
  };

  private async loadOrder(uuid: string) {
    const rows = await AppDataSource.query(
      `SELECT go.*, p.name AS property_name FROM guest_orders go
       LEFT JOIN properties p ON p.id = go.property_id WHERE go.uuid = ? LIMIT 1`,
      [uuid],
    );
    if (!rows?.length) throw new AppError('Pedido não encontrado.', 404);
    return rows[0];
  }

  /** POST /app/staff/orders/:uuid/advance — próxima etapa (confirma cartão/comprovante na primeira). */
  advanceOrder = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await this.loadOrder(String(req.params.uuid || ''));
      const status = String(order.status);
      if (status === 'cancelled') throw new AppError('Pedido cancelado.', 400);
      if (status === 'pending_payment') throw new AppError('O PIX deste pedido ainda não foi pago.', 400);
      if (status === 'delivered') throw new AppError('Pedido já entregue.', 400);
      if (status === 'awaiting_proof') {
        await orders.markPaidAndFinance(order);
        await AppDataSource.query(`UPDATE guest_orders SET app_stage = 1 WHERE id = ?`, [order.id]);
      } else {
        const stage = orderStage(status, order.app_stage != null ? Number(order.app_stage) : null);
        const next = Math.min(5, stage + 1);
        const nextStatus = next >= 5 ? 'delivered' : next >= 2 ? 'preparing' : 'paid';
        await AppDataSource.query(
          `UPDATE guest_orders SET status = ?, app_stage = ?, updated_at = NOW() WHERE id = ?`,
          [nextStatus, next, order.id],
        );
      }
      const refreshed = await this.loadOrder(String(order.uuid));
      res.json({ success: true, data: { order: mapOrder(refreshed) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/staff/orders/:uuid/cancel — cancela e devolve o estoque. */
  cancelOrder = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const order = await this.loadOrder(String(req.params.uuid || ''));
      if (String(order.status) === 'cancelled') throw new AppError('Pedido já cancelado.', 400);
      if (String(order.status) === 'delivered') throw new AppError('Pedido entregue não pode ser cancelado.', 400);
      await AppDataSource.query(
        `UPDATE guest_orders SET status = 'cancelled', cancelled_by = 'staff', cancelled_at = NOW(), updated_at = NOW() WHERE id = ?`,
        [order.id],
      );
      order.status = 'cancelled';
      await orders.restoreStockForOrder(order);
      await orders.voidRoomCharge(order);
      const refreshed = await this.loadOrder(String(order.uuid));
      res.json({ success: true, data: { order: mapOrder(refreshed) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/requests?propertyId= — solicitações do app + as do portal do hóspede. */
  staffRequests = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      const appRows = await AppDataSource.query(
        `SELECT * FROM app_requests
         WHERE ${propertyId ? 'property_id = ? AND' : ''} (status IN ('received','in_progress') OR updated_at >= DATE_SUB(NOW(), INTERVAL 3 DAY))
         ORDER BY created_at DESC LIMIT 200`,
        propertyId ? [propertyId] : [],
      );
      const portalRows = await AppDataSource.query(
        `SELECT sr.*, r.property_id, u.number AS unit_number,
                CONCAT(COALESCE(g.first_name,''), ' ', COALESCE(g.last_name,'')) AS requester_name
         FROM service_requests sr
         LEFT JOIN reservations r ON r.id = sr.reservation_id
         LEFT JOIN units u ON u.id = r.unit_id
         LEFT JOIN guests g ON g.id = sr.guest_id
         WHERE sr.deleted_at IS NULL
           ${propertyId ? 'AND r.property_id = ?' : ''}
           AND (sr.status IN ('pending','in_progress') OR sr.updated_at >= DATE_SUB(NOW(), INTERVAL 3 DAY))
         ORDER BY sr.created_at DESC LIMIT 200`,
        propertyId ? [propertyId] : [],
      );
      const requests = [
        ...appRows.map((row: any) => mapRequest(row, 'app')),
        ...portalRows.map((row: any) => mapRequest(row, 'portal')),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      res.json({ success: true, data: { requests } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/staff/requests/:source/:id/advance — Recebido → Em atendimento → Resolvido */
  advanceRequest = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const source = req.params.source === 'portal' ? 'portal' : 'app';
      const id = numberParam(req.params.id);
      if (!id) throw new AppError('Solicitação inválida.', 400);
      const responsible = req.user?.name ? String(req.user.name).slice(0, 160) : null;
      if (source === 'app') {
        const rows = await AppDataSource.query(`SELECT * FROM app_requests WHERE id = ? LIMIT 1`, [id]);
        if (!rows?.length) throw new AppError('Solicitação não encontrada.', 404);
        const index = REQUEST_STATUS.indexOf(rows[0].status);
        if (index < 0 || index >= 2) throw new AppError('Solicitação já resolvida.', 400);
        await AppDataSource.query(
          `UPDATE app_requests SET status = ?, responsible = COALESCE(responsible, ?), handled_by = ? WHERE id = ?`,
          [REQUEST_STATUS[index + 1], responsible, req.userId || null, id],
        );
        const updated = await AppDataSource.query(`SELECT * FROM app_requests WHERE id = ?`, [id]);
        res.json({ success: true, data: { request: mapRequest(updated[0], 'app') } });
        return;
      }
      const rows = await AppDataSource.query(`SELECT * FROM service_requests WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!rows?.length) throw new AppError('Solicitação não encontrada.', 404);
      const index = LEGACY_REQUEST_STATUS.indexOf(rows[0].status);
      if (index < 0 || index >= 2) throw new AppError('Solicitação já resolvida.', 400);
      await AppDataSource.query(`UPDATE service_requests SET status = ?, updated_at = NOW() WHERE id = ?`, [
        LEGACY_REQUEST_STATUS[index + 1],
        id,
      ]);
      const updated = await AppDataSource.query(
        `SELECT sr.*, r.property_id, u.number AS unit_number FROM service_requests sr
         LEFT JOIN reservations r ON r.id = sr.reservation_id LEFT JOIN units u ON u.id = r.unit_id WHERE sr.id = ?`,
        [id],
      );
      res.json({ success: true, data: { request: mapRequest(updated[0], 'portal') } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/conversations?propertyId= */
  staffConversations = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const property = await resolveProperty({ propertyId: numberParam(req.query.propertyId) });
      const rows = await AppDataSource.query(
        `SELECT m.conversation_key,
                MAX(m.id) AS last_id,
                MAX(m.guest_id) AS guest_id,
                MAX(m.reservation_id) AS reservation_id,
                SUM(m.sender = 'guest' AND m.read_by_team_at IS NULL) AS unread
         FROM app_messages m
         WHERE m.property_id = ?
         GROUP BY m.conversation_key
         ORDER BY last_id DESC
         LIMIT 60`,
        [property.id],
      );
      const conversations = [];
      for (const row of rows) {
        const last = await AppDataSource.query(`SELECT * FROM app_messages WHERE id = ?`, [row.last_id]);
        const firstGuest = await AppDataSource.query(
          `SELECT author_name FROM app_messages WHERE property_id = ? AND conversation_key = ? AND sender = 'guest' AND author_name IS NOT NULL ORDER BY id DESC LIMIT 1`,
          [property.id, row.conversation_key],
        );
        let detail = 'Exploração pública · sem reserva';
        let reservationId: number | null = null;
        if (row.reservation_id) {
          const reservation = await AppDataSource.query(
            `SELECT r.id, r.reservation_number, u.number AS unit_number FROM reservations r
             LEFT JOIN units u ON u.id = r.unit_id WHERE r.id = ? LIMIT 1`,
            [row.reservation_id],
          );
          if (reservation?.length) {
            reservationId = Number(reservation[0].id);
            detail = `${reservation[0].unit_number ? `Apartamento ${reservation[0].unit_number} · ` : ''}Reserva #${reservation[0].reservation_number}`;
          }
        } else if (row.guest_id) {
          detail = 'Hóspede · sem hospedagem ativa';
        }
        conversations.push({
          key: String(row.conversation_key),
          name: firstGuest?.[0]?.author_name || (row.guest_id ? 'Hóspede' : 'Visitante'),
          detail,
          visitor: String(row.conversation_key).startsWith('v:'),
          guestId: row.guest_id != null ? Number(row.guest_id) : null,
          reservationId,
          unread: Number(row.unread) || 0,
          lastMessage: last?.[0] ? mapMessage(last[0]) : null,
        });
      }
      res.json({ success: true, data: { conversations } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/messages?propertyId=&key= */
  staffMessages = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const property = await resolveProperty({ propertyId: numberParam(req.query.propertyId) });
      const key = text(req.query.key, 80);
      if (!/^(g|v):[a-z0-9]+$/.test(key)) throw new AppError('Conversa inválida.', 400);
      const rows = await AppDataSource.query(
        `SELECT * FROM app_messages WHERE property_id = ? AND conversation_key = ? ORDER BY id ASC LIMIT 300`,
        [property.id, key],
      );
      await AppDataSource.query(
        `UPDATE app_messages SET read_by_team_at = NOW()
         WHERE property_id = ? AND conversation_key = ? AND sender = 'guest' AND read_by_team_at IS NULL`,
        [property.id, key],
      );
      res.json({ success: true, data: { messages: rows.map(mapMessage) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/staff/messages { propertyId, key, text } */
  staffReply = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const property = await resolveProperty({ propertyId: numberParam(req.body?.propertyId) });
      const key = text(req.body?.key, 80);
      const body = text(req.body?.text, 2000);
      if (!/^(g|v):[a-z0-9]+$/.test(key)) throw new AppError('Conversa inválida.', 400);
      if (!body) throw new AppError('Escreva a resposta.', 400);
      const existing = await AppDataSource.query(
        `SELECT guest_id, reservation_id, visitor_token FROM app_messages
         WHERE property_id = ? AND conversation_key = ? ORDER BY id DESC LIMIT 1`,
        [property.id, key],
      );
      if (!existing?.length) throw new AppError('Conversa não encontrada.', 404);
      const result = await AppDataSource.query(
        `INSERT INTO app_messages (property_id, conversation_key, guest_id, reservation_id, visitor_token, author_name, sender, user_id, body)
         VALUES (?, ?, ?, ?, ?, ?, 'team', ?, ?)`,
        [
          property.id,
          key,
          existing[0].guest_id,
          existing[0].reservation_id,
          existing[0].visitor_token,
          req.user?.name || 'Equipe',
          req.userId || null,
          body,
        ],
      );
      const rows = await AppDataSource.query(`SELECT * FROM app_messages WHERE id = ?`, [result.insertId]);
      res.status(201).json({ success: true, data: { message: mapMessage(rows[0]) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/reviews?propertyId= */
  staffReviews = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      const rows = await AppDataSource.query(
        `SELECT ar.*, p.name AS property_name FROM app_reviews ar
         LEFT JOIN properties p ON p.id = ar.property_id
         ${propertyId ? 'WHERE ar.property_id = ?' : ''}
         ORDER BY ar.created_at DESC LIMIT 200`,
        propertyId ? [propertyId] : [],
      );
      res.json({ success: true, data: { reviews: rows.map(mapReview) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /app/staff/terms?propertyId= */
  staffTerms = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const propertyId = numberParam(req.query.propertyId);
      const rows = await AppDataSource.query(
        `SELECT t.*, p.name AS property_name, r.reservation_number FROM app_stay_terms t
         LEFT JOIN properties p ON p.id = t.property_id
         LEFT JOIN reservations r ON r.id = t.reservation_id
         ${propertyId ? 'WHERE t.property_id = ?' : ''}
         ORDER BY t.created_at DESC LIMIT 200`,
        propertyId ? [propertyId] : [],
      );
      res.json({ success: true, data: { terms: rows.map(mapTerm) } });
    } catch (error) {
      next(error);
    }
  };

  /** POST /app/staff/terms (multipart, reservationId) — termo assinado no aparelho da recepção. */
  staffCreateTerm = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reservationId = numberParam(req.body?.reservationId);
      if (!reservationId) throw new AppError('Escolha a reserva do termo.', 400);
      const rows = await AppDataSource.query(
        `SELECT * FROM reservations WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [reservationId],
      );
      if (!rows?.length) throw new AppError('Reserva não encontrada.', 404);
      const term = await this.saveTerm(req, {
        origin: 'staff',
        reservation: rows[0],
        guestId: Number(rows[0].guest_id) || null,
        createdBy: req.userId || null,
      });
      res.status(201).json({ success: true, data: { term } });
    } catch (error) {
      next(error);
    } finally {
      cleanupFiles(req);
    }
  };
}
