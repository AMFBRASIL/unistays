import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { AppDataSource } from '@/config/database';
import { Reservation, ReservationStatus } from '@/entities/Reservation.entity';
import { GuestOrderController } from '@/controllers/GuestOrderController';
import { PublicApiError, type PublicApiRequest } from '@/middlewares/publicApi.middleware';
import {
  clearLoginFailures,
  issuePublicTokens,
  loginLockout,
  normalizeIp,
  registerLoginFailure,
  verifyPublicToken,
} from '@/services/publicApi/apiKeyService';
import {
  PUBLIC_API_ENDPOINTS,
  PUBLIC_API_MODULES,
  PUBLIC_API_VERSION,
  publicApiBaseUrl,
} from '@/services/publicApi/catalog';

type Handler = (req: PublicApiRequest, res: Response, next: NextFunction) => Promise<void>;

const SERVICE_CATEGORIES = ['housekeeping', 'maintenance', 'roomservice', 'concierge', 'transport', 'other'];
const SERVICE_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const RESERVATION_STATUSES = Object.values(ReservationStatus) as string[];
const HOUSEKEEPING_STATUSES = ['pending', 'in_progress', 'completed', 'blocked'];

const guestOrders = new GuestOrderController();

function ymd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmd(value: unknown, field: string): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(new Date(`${raw}T00:00:00`).getTime())) {
    throw new PublicApiError(400, 'invalid_date', `Parâmetro ${field} deve estar no formato YYYY-MM-DD.`);
  }
  return raw;
}

function addDays(base: string, days: number): string {
  const date = new Date(`${base}T00:00:00`);
  date.setDate(date.getDate() + days);
  return ymd(date);
}

function money(value: unknown): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function dateOnly(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return ymd(value);
  return String(value).slice(0, 10);
}

function parseItems(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function wrap(handler: Handler): Handler {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

function propertyScope(req: PublicApiRequest, requested?: unknown): number[] | null {
  const allowed = req.apiKey?.propertyIds ?? null;
  const raw = String(requested ?? '').trim();
  if (raw) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new PublicApiError(400, 'invalid_property', 'propertyId inválido.');
    }
    if (allowed && !allowed.includes(id)) {
      throw new PublicApiError(403, 'property_not_allowed', 'Esta chave não tem acesso a esta propriedade.');
    }
    return [id];
  }
  return allowed;
}

function scopeSql(column: string, ids: number[] | null): { sql: string; params: number[] } {
  if (!ids) return { sql: '', params: [] };
  return { sql: ` AND ${column} IN (${ids.map(() => '?').join(',')})`, params: ids };
}

async function safeQuery<T = any>(sql: string, params: unknown[], fallback: T[] = []): Promise<T[]> {
  try {
    return await AppDataSource.query(sql, params);
  } catch (error) {
    console.error('[publicApi] Consulta falhou:', error);
    return fallback;
  }
}

async function findGuestStay(guestId: number, scope: number[] | null) {
  const today = ymd(new Date());
  const filter = scopeSql('r.property_id', scope);
  const rows = await AppDataSource.query(
    `SELECT r.id, r.uuid, r.reservation_number AS reservationNumber, r.confirmation_code AS confirmationCode,
            r.status, r.check_in AS checkIn, r.check_out AS checkOut, r.check_in_time AS checkInTime,
            r.check_out_time AS checkOutTime, r.nights, r.adults, r.children,
            r.total_amount AS totalAmount, r.paid_amount AS paidAmount, r.balance,
            r.property_id AS propertyId, p.name AS propertyName, p.phone AS propertyPhone,
            p.wifi_network AS wifiNetwork, p.wifi_password AS wifiPassword,
            r.unit_id AS unitId, u.number AS unitNumber, u.name AS unitName,
            g.first_name AS firstName, g.last_name AS lastName
       FROM reservations r
       LEFT JOIN properties p ON p.id = r.property_id
       LEFT JOIN units u ON u.id = r.unit_id
       LEFT JOIN guests g ON g.id = r.guest_id
      WHERE r.guest_id = ? AND r.deleted_at IS NULL
        AND r.status IN ('checked_in','confirmed')
        AND DATE(r.check_in) <= ? AND DATE(r.check_out) >= ?${filter.sql}
      ORDER BY (r.status = 'checked_in') DESC, r.check_in DESC
      LIMIT 1`,
    [guestId, today, today, ...filter.params],
  );
  return rows?.[0] ?? null;
}

function mapStay(row: any) {
  return {
    reservationId: Number(row.id),
    reservationNumber: row.reservationNumber,
    confirmationCode: row.confirmationCode,
    status: row.status,
    checkIn: dateOnly(row.checkIn),
    checkOut: dateOnly(row.checkOut),
    checkInTime: row.checkInTime,
    checkOutTime: row.checkOutTime,
    nights: Number(row.nights) || 0,
    adults: Number(row.adults) || 0,
    children: Number(row.children) || 0,
    guestName: `${row.firstName || ''} ${row.lastName || ''}`.trim(),
    property: { id: Number(row.propertyId), name: row.propertyName, phone: row.propertyPhone },
    unit: row.unitId ? { id: Number(row.unitId), number: row.unitNumber, name: row.unitName } : null,
    wifi: row.wifiNetwork ? { network: row.wifiNetwork, password: row.wifiPassword } : null,
    totals: {
      total: money(row.totalAmount),
      paid: money(row.paidAmount),
      balance: money(row.balance),
    },
  };
}

async function changeReservationStatus(req: PublicApiRequest, res: Response, target: 'checkin' | 'checkout') {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new PublicApiError(400, 'invalid_reservation', 'ID de reserva inválido.');
  }
  const repository = AppDataSource.getRepository(Reservation);
  const reservation = await repository.findOne({ where: { id }, relations: ['guest', 'unit'] });
  if (!reservation) throw new PublicApiError(404, 'reservation_not_found', 'Reserva não encontrada.');

  const allowed = req.apiKey?.propertyIds ?? null;
  if (allowed && !allowed.includes(Number(reservation.propertyId))) {
    throw new PublicApiError(403, 'property_not_allowed', 'Esta chave não tem acesso à propriedade desta reserva.');
  }

  const isCheckin = target === 'checkin';
  const validFrom = isCheckin
    ? [ReservationStatus.PENDING, ReservationStatus.CONFIRMED]
    : [ReservationStatus.CHECKED_IN];
  if (!validFrom.includes(reservation.status)) {
    throw new PublicApiError(
      409,
      'invalid_status',
      isCheckin
        ? `Check-in só é permitido para reservas pendentes ou confirmadas (status atual: ${reservation.status}).`
        : `Check-out só é permitido para reservas hospedadas (status atual: ${reservation.status}).`,
    );
  }

  const nextStatus = isCheckin ? ReservationStatus.CHECKED_IN : ReservationStatus.CHECKED_OUT;
  await repository.update(reservation.id, { status: nextStatus });
  reservation.status = nextStatus;

  if (reservation.unitId) {
    await safeQuery(`UPDATE units SET status = ?, updated_at = NOW() WHERE id = ? AND deleted_at IS NULL`, [
      isCheckin ? 'occupied' : 'checkout',
      reservation.unitId,
    ]);
  }

  if (reservation.guest) {
    try {
      const { EventBus } = await import('@/events/EventBus');
      const g = reservation.guest;
      EventBus.emit(isCheckin ? 'reservation.checkin' : 'reservation.checkout', {
        reservation: {
          id: reservation.id,
          confirmationCode: reservation.confirmationCode,
          reservationNumber: reservation.reservationNumber,
          checkIn: reservation.checkIn,
          checkOut: reservation.checkOut,
          status: reservation.status,
          channel: reservation.channel,
          totalAmount: reservation.totalAmount,
          nights: reservation.nights,
          guestId: reservation.guestId,
          propertyId: reservation.propertyId,
        },
        guest: {
          id: g.id,
          email: g.email,
          firstName: g.firstName,
          lastName: g.lastName,
          phone: g.phone,
          totalStays: g.totalStays,
          tier: g.tier,
        },
        channel: reservation.channel,
        totalStays: g.totalStays,
        tier: g.tier,
        propertyId: reservation.propertyId ?? null,
      });
    } catch (error) {
      console.error('[publicApi] EventBus:', error);
    }
  }

  res.json({
    success: true,
    data: {
      reservationId: reservation.id,
      reservationNumber: reservation.reservationNumber,
      status: reservation.status,
      unitId: reservation.unitId,
      message: isCheckin ? 'Check-in realizado com sucesso.' : 'Check-out realizado com sucesso.',
    },
  });
}

export const PublicApiController = {
  info: wrap(async (_req, res) => {
    res.json({
      success: true,
      data: {
        name: 'Unistays API',
        version: PUBLIC_API_VERSION,
        baseUrl: publicApiBaseUrl(),
        authentication: {
          apiKey: 'Cabeçalho X-API-Key em todas as requisições',
          bearer: 'Authorization: Bearer <accessToken> nos endpoints de usuário e hóspede',
        },
        modules: PUBLIC_API_MODULES,
        endpoints: PUBLIC_API_ENDPOINTS.map((e) => ({
          method: e.method,
          path: e.path,
          module: e.module,
          summary: e.summary,
        })),
      },
    });
  }),

  me: wrap(async (req, res) => {
    const key = req.apiKey!;
    const allowed = PUBLIC_API_ENDPOINTS.filter((e) => e.alwaysAllowed || key.permissions.includes(e.id));
    res.json({
      success: true,
      data: {
        key: {
          name: key.name,
          prefix: key.keyPrefix,
          environment: key.environment,
          active: key.isActive,
          expiresAt: key.expiresAt,
          requireUserToken: key.requireUserToken,
          propertyIds: key.propertyIds,
          ipRestricted: Boolean(key.allowedIps?.length),
        },
        rateLimit: {
          limit: key.rateLimit,
          remaining: Number(res.getHeader('X-RateLimit-Remaining')) || 0,
          resetSeconds: Number(res.getHeader('X-RateLimit-Reset')) || 0,
        },
        permissions: allowed.map((e) => ({ id: e.id, method: e.method, path: e.path })),
        baseUrl: publicApiBaseUrl(),
        version: PUBLIC_API_VERSION,
        requestId: res.locals.requestId,
      },
    });
  }),

  login: wrap(async (req, res) => {
    const body = req.body || {};
    const type = String(body.type || (body.reservationCode ? 'guest' : 'staff')).toLowerCase();
    const keyId = req.apiKey!.id;
    const identity = String(body.email || body.reservationCode || '').trim().toLowerCase();
    const bucket = `${keyId}:${normalizeIp(req.ip)}:${identity}`;
    const lockedFor = loginLockout(bucket);
    if (lockedFor) {
      res.setHeader('Retry-After', String(lockedFor));
      throw new PublicApiError(
        429,
        'too_many_attempts',
        `Muitas tentativas de login sem sucesso. Tente novamente em ${Math.ceil(lockedFor / 60)} min.`,
      );
    }
    const invalid = () => {
      registerLoginFailure(bucket);
      return new PublicApiError(401, 'invalid_credentials', 'Credenciais inválidas.');
    };
    res.on('finish', () => {
      if (res.statusCode === 200) clearLoginFailures(bucket);
    });

    if (type === 'staff') {
      const email = String(body.email || '').trim();
      const password = String(body.password || '');
      if (!email || !password) throw new PublicApiError(400, 'missing_fields', 'Informe email e password.');
      const rows = await AppDataSource.query(
        `SELECT id, name, email, password, status FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
        [email],
      );
      const user = rows?.[0];
      if (!user || !(await bcrypt.compare(password, String(user.password || '')))) throw invalid();
      if (user.status !== 'active') throw new PublicApiError(403, 'user_inactive', 'Conta inativa ou suspensa.');
      res.json({
        success: true,
        data: {
          ...issuePublicTokens({ id: Number(user.id), type: 'staff' }, keyId),
          principal: { type: 'staff', id: Number(user.id), name: user.name, email: user.email },
        },
      });
      return;
    }

    if (type !== 'guest') throw new PublicApiError(400, 'invalid_type', 'type deve ser "staff" ou "guest".');

    let guest: any = null;
    if (body.reservationCode) {
      const code = String(body.reservationCode).trim();
      const lastName = String(body.lastName || '').trim().toLowerCase();
      const checkInDate = String(body.checkInDate || '').trim();
      if (!lastName || !checkInDate) {
        throw new PublicApiError(400, 'missing_fields', 'Informe reservationCode, lastName e checkInDate.');
      }
      const rows = await AppDataSource.query(
        `SELECT g.id, g.first_name AS firstName, g.last_name AS lastName, g.email,
                DATE_FORMAT(r.check_in, '%Y-%m-%d') AS checkInYmd
           FROM reservations r
           JOIN guests g ON g.id = r.guest_id AND g.deleted_at IS NULL
          WHERE (r.confirmation_code = ? OR r.reservation_number = ?) AND r.deleted_at IS NULL
          LIMIT 1`,
        [code, code],
      );
      const row = rows?.[0];
      if (!row || String(row.lastName || '').trim().toLowerCase() !== lastName || row.checkInYmd !== checkInDate) {
        throw invalid();
      }
      guest = row;
    } else {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) {
        throw new PublicApiError(400, 'missing_fields', 'Informe email e password, ou reservationCode.');
      }
      const rows = await AppDataSource.query(
        `SELECT id, first_name AS firstName, last_name AS lastName, email, password
           FROM guests WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1`,
        [email],
      );
      const row = rows?.[0];
      if (!row?.password || !(await bcrypt.compare(password, String(row.password)))) throw invalid();
      guest = row;
    }

    res.json({
      success: true,
      data: {
        ...issuePublicTokens({ id: Number(guest.id), type: 'guest' }, keyId),
        principal: {
          type: 'guest',
          id: Number(guest.id),
          name: `${guest.firstName || ''} ${guest.lastName || ''}`.trim(),
          email: guest.email,
        },
      },
    });
  }),

  refresh: wrap(async (req, res) => {
    const token = String(req.body?.refreshToken || '').trim();
    if (!token) throw new PublicApiError(400, 'missing_fields', 'Informe refreshToken.');
    let payload;
    try {
      payload = verifyPublicToken(token, 'refresh');
    } catch {
      throw new PublicApiError(401, 'invalid_token', 'Refresh token inválido ou expirado. Faça login novamente.');
    }
    if (payload.kid !== req.apiKey!.id) {
      throw new PublicApiError(401, 'token_key_mismatch', 'O token foi emitido para outra chave de API.');
    }
    const rows =
      payload.typ === 'staff'
        ? await AppDataSource.query(
            `SELECT id FROM users WHERE id = ? AND status = 'active' AND deleted_at IS NULL LIMIT 1`,
            [payload.sub],
          )
        : await AppDataSource.query(`SELECT id FROM guests WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [
            payload.sub,
          ]);
    if (!rows?.length) throw new PublicApiError(401, 'principal_inactive', 'Conta inativa ou removida.');
    res.json({
      success: true,
      data: issuePublicTokens({ id: Number(payload.sub), type: payload.typ }, req.apiKey!.id),
    });
  }),

  dashboard: wrap(async (req, res) => {
    const scope = propertyScope(req, req.query.propertyId);
    const today = ymd(new Date());
    const now = new Date();
    const monthStart = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
    const nextMonth = ymd(new Date(now.getFullYear(), now.getMonth() + 1, 1));
    const units = scopeSql('property_id', scope);
    const reservations = scopeSql('property_id', scope);
    const tasks = scopeSql('property_id', scope);
    const requests = scopeSql('r.property_id', scope);

    const [unitRow] = await safeQuery(
      `SELECT COUNT(*) AS total,
              SUM(status = 'occupied') AS occupied,
              SUM(status IN ('checkout','cleaning')) AS dirty,
              SUM(status IN ('maintenance','blocked')) AS blocked,
              SUM(status = 'available') AS available
         FROM units WHERE deleted_at IS NULL${units.sql}`,
      units.params,
    );
    const [resRow] = await safeQuery(
      `SELECT SUM(DATE(check_in) = ? AND status NOT IN ('cancelled','no_show')) AS arrivals,
              SUM(DATE(check_in) = ? AND status IN ('pending','confirmed')) AS arrivalsPending,
              SUM(DATE(check_out) = ? AND status NOT IN ('cancelled','no_show')) AS departures,
              SUM(DATE(check_out) = ? AND status = 'checked_in') AS departuresPending,
              SUM(status = 'checked_in') AS inHouse,
              COUNT(DISTINCT CASE WHEN status = 'checked_in' THEN unit_id END) AS occupiedUnits
         FROM reservations WHERE deleted_at IS NULL${reservations.sql}`,
      [today, today, today, today, ...reservations.params],
    );
    const [guestsRow] = await safeQuery(
      `SELECT COALESCE(SUM(adults + children), 0) AS guests
         FROM reservations WHERE deleted_at IS NULL AND status = 'checked_in'${reservations.sql}`,
      reservations.params,
    );
    const [revenueRow] = await safeQuery(
      `SELECT COUNT(*) AS reservations, COALESCE(SUM(total_amount), 0) AS revenue,
              COALESCE(SUM(paid_amount), 0) AS received, COALESCE(SUM(balance), 0) AS receivable,
              COALESCE(SUM(nights), 0) AS nights
         FROM reservations
        WHERE deleted_at IS NULL AND status NOT IN ('cancelled','no_show')
          AND check_in >= ? AND check_in < ?${reservations.sql}`,
      [monthStart, nextMonth, ...reservations.params],
    );
    const [taskRow] = await safeQuery(
      `SELECT SUM(status = 'pending') AS pending, SUM(status = 'in_progress') AS inProgress,
              SUM(status = 'blocked') AS blocked, SUM(priority = 'urgent' AND status <> 'completed') AS urgent
         FROM housekeeping_tasks WHERE deleted_at IS NULL${tasks.sql}`,
      tasks.params,
    );
    const [orderRow] = await safeQuery(
      `SELECT COUNT(*) AS open FROM guest_orders
        WHERE status IN ('awaiting_proof','paid','preparing')${reservations.sql}`,
      reservations.params,
    );
    const [requestRow] = await safeQuery(
      `SELECT COUNT(*) AS pending FROM service_requests sr
         LEFT JOIN reservations r ON r.id = sr.reservation_id
        WHERE sr.deleted_at IS NULL AND sr.status = 'pending'${requests.sql}`,
      requests.params,
    );

    const totalUnits = Number(unitRow?.total) || 0;
    const occupiedUnits = Number(resRow?.occupiedUnits) || 0;
    const monthNights = Number(revenueRow?.nights) || 0;
    res.json({
      success: true,
      data: {
        date: today,
        propertyIds: scope,
        occupancy: {
          rate: totalUnits ? Math.round((occupiedUnits / totalUnits) * 1000) / 10 : 0,
          occupiedUnits,
          totalUnits,
        },
        units: {
          available: Number(unitRow?.available) || 0,
          occupied: Number(unitRow?.occupied) || 0,
          dirty: Number(unitRow?.dirty) || 0,
          blocked: Number(unitRow?.blocked) || 0,
        },
        today: {
          arrivals: Number(resRow?.arrivals) || 0,
          arrivalsPending: Number(resRow?.arrivalsPending) || 0,
          departures: Number(resRow?.departures) || 0,
          departuresPending: Number(resRow?.departuresPending) || 0,
          inHouseReservations: Number(resRow?.inHouse) || 0,
          inHouseGuests: Number(guestsRow?.guests) || 0,
        },
        month: {
          from: monthStart,
          reservations: Number(revenueRow?.reservations) || 0,
          revenue: money(revenueRow?.revenue),
          received: money(revenueRow?.received),
          receivable: money(revenueRow?.receivable),
          nights: monthNights,
          adr: monthNights ? money(Number(revenueRow?.revenue) / monthNights) : 0,
        },
        operations: {
          housekeepingPending: Number(taskRow?.pending) || 0,
          housekeepingInProgress: Number(taskRow?.inProgress) || 0,
          housekeepingBlocked: Number(taskRow?.blocked) || 0,
          housekeepingUrgent: Number(taskRow?.urgent) || 0,
          openGuestOrders: Number(orderRow?.open) || 0,
          pendingServiceRequests: Number(requestRow?.pending) || 0,
        },
      },
    });
  }),

  properties: wrap(async (req, res) => {
    const scope = propertyScope(req);
    const filter = scopeSql('p.id', scope);
    const rows = await AppDataSource.query(
      `SELECT p.id, p.uuid, p.name, p.type, p.status, p.city, p.state, p.country, p.phone, p.email,
              (SELECT COUNT(*) FROM units u WHERE u.property_id = p.id AND u.deleted_at IS NULL) AS unitsCount
         FROM properties p
        WHERE p.deleted_at IS NULL${filter.sql}
        ORDER BY p.name ASC`,
      filter.params,
    );
    res.json({
      success: true,
      data: rows.map((row: any) => ({
        id: Number(row.id),
        uuid: row.uuid,
        name: row.name,
        type: row.type,
        status: row.status,
        city: row.city,
        state: row.state,
        country: row.country,
        phone: row.phone,
        email: row.email,
        unitsCount: Number(row.unitsCount) || 0,
      })),
    });
  }),

  reservations: wrap(async (req, res) => {
    const scope = propertyScope(req, req.query.propertyId);
    const filter = scopeSql('r.property_id', scope);
    const where: string[] = ['r.deleted_at IS NULL'];
    const params: unknown[] = [];

    const status = String(req.query.status || '').trim();
    if (status) {
      const list = status.split(',').map((s) => s.trim()).filter(Boolean);
      const invalidStatus = list.find((s) => !RESERVATION_STATUSES.includes(s));
      if (invalidStatus) {
        throw new PublicApiError(400, 'invalid_status', `status deve ser um de: ${RESERVATION_STATUSES.join(', ')}.`);
      }
      where.push(`r.status IN (${list.map(() => '?').join(',')})`);
      params.push(...list);
    }
    const from = parseYmd(req.query.from, 'from');
    const to = parseYmd(req.query.to, 'to');
    if (from) {
      where.push('DATE(r.check_out) >= ?');
      params.push(from);
    }
    if (to) {
      where.push('DATE(r.check_in) <= ?');
      params.push(to);
    }
    const search = String(req.query.search || '').trim();
    if (search) {
      const like = `%${search}%`;
      where.push(
        `(r.reservation_number LIKE ? OR r.confirmation_code LIKE ? OR CONCAT(g.first_name, ' ', g.last_name) LIKE ? OR g.email LIKE ?)`,
      );
      params.push(like, like, like, like);
    }

    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
    const whereSql = `WHERE ${where.join(' AND ')}${filter.sql}`;
    const allParams = [...params, ...filter.params];

    const [countRow] = await AppDataSource.query(
      `SELECT COUNT(*) AS total FROM reservations r LEFT JOIN guests g ON g.id = r.guest_id ${whereSql}`,
      allParams,
    );
    const rows = await AppDataSource.query(
      `SELECT r.id, r.uuid, r.reservation_number AS reservationNumber, r.confirmation_code AS confirmationCode,
              r.status, r.check_in AS checkIn, r.check_out AS checkOut, r.nights, r.adults, r.children,
              r.channel, r.total_amount AS totalAmount, r.paid_amount AS paidAmount, r.balance,
              r.payment_status AS paymentStatus, r.created_at AS createdAt,
              r.property_id AS propertyId, p.name AS propertyName,
              r.unit_id AS unitId, u.number AS unitNumber, u.name AS unitName,
              g.id AS guestId, g.first_name AS firstName, g.last_name AS lastName, g.email AS guestEmail, g.phone AS guestPhone
         FROM reservations r
         LEFT JOIN guests g ON g.id = r.guest_id
         LEFT JOIN properties p ON p.id = r.property_id
         LEFT JOIN units u ON u.id = r.unit_id
         ${whereSql}
        ORDER BY r.check_in DESC, r.id DESC
        LIMIT ? OFFSET ?`,
      [...allParams, limit, (page - 1) * limit],
    );
    const total = Number(countRow?.total) || 0;
    res.json({
      success: true,
      data: rows.map((row: any) => ({
        id: Number(row.id),
        uuid: row.uuid,
        reservationNumber: row.reservationNumber,
        confirmationCode: row.confirmationCode,
        status: row.status,
        checkIn: dateOnly(row.checkIn),
        checkOut: dateOnly(row.checkOut),
        nights: Number(row.nights) || 0,
        adults: Number(row.adults) || 0,
        children: Number(row.children) || 0,
        channel: row.channel,
        totalAmount: money(row.totalAmount),
        paidAmount: money(row.paidAmount),
        balance: money(row.balance),
        paymentStatus: row.paymentStatus,
        createdAt: row.createdAt,
        property: { id: Number(row.propertyId), name: row.propertyName },
        unit: row.unitId ? { id: Number(row.unitId), number: row.unitNumber, name: row.unitName } : null,
        guest: row.guestId
          ? {
              id: Number(row.guestId),
              name: `${row.firstName || ''} ${row.lastName || ''}`.trim(),
              email: row.guestEmail,
              phone: row.guestPhone,
            }
          : null,
      })),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  }),

  calendar: wrap(async (req, res) => {
    const scope = propertyScope(req, req.query.propertyId);
    const from = parseYmd(req.query.from, 'from') || ymd(new Date());
    const to = parseYmd(req.query.to, 'to') || addDays(from, 14);
    const days = Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86400000);
    if (days < 0) throw new PublicApiError(400, 'invalid_range', 'to deve ser maior ou igual a from.');
    if (days > 62) throw new PublicApiError(400, 'range_too_large', 'O período máximo do calendário é de 62 dias.');

    const unitFilter = scopeSql('u.property_id', scope);
    const units = await AppDataSource.query(
      `SELECT u.id, u.number, u.name, u.floor, u.status, u.property_id AS propertyId, p.name AS propertyName,
              rt.name AS roomType
         FROM units u
         LEFT JOIN properties p ON p.id = u.property_id
         LEFT JOIN room_types rt ON rt.id = u.room_type_id
        WHERE u.deleted_at IS NULL${unitFilter.sql}
        ORDER BY p.name ASC, u.number ASC
        LIMIT 1000`,
      unitFilter.params,
    );
    const resFilter = scopeSql('r.property_id', scope);
    const reservations = await AppDataSource.query(
      `SELECT r.id, r.reservation_number AS reservationNumber, r.status, r.unit_id AS unitId,
              r.check_in AS checkIn, r.check_out AS checkOut, r.nights, r.channel,
              g.first_name AS firstName, g.last_name AS lastName
         FROM reservations r
         LEFT JOIN guests g ON g.id = r.guest_id
        WHERE r.deleted_at IS NULL AND r.unit_id IS NOT NULL
          AND r.status NOT IN ('cancelled','no_show')
          AND DATE(r.check_in) <= ? AND DATE(r.check_out) >= ?${resFilter.sql}
        ORDER BY r.check_in ASC`,
      [to, from, ...resFilter.params],
    );

    const byUnit = new Map<number, any[]>();
    for (const row of reservations) {
      const unitId = Number(row.unitId);
      const list = byUnit.get(unitId) || [];
      list.push({
        id: Number(row.id),
        reservationNumber: row.reservationNumber,
        status: row.status,
        checkIn: dateOnly(row.checkIn),
        checkOut: dateOnly(row.checkOut),
        nights: Number(row.nights) || 0,
        channel: row.channel,
        guestName: `${row.firstName || ''} ${row.lastName || ''}`.trim(),
      });
      byUnit.set(unitId, list);
    }

    res.json({
      success: true,
      data: {
        from,
        to,
        days: days + 1,
        units: units.map((unit: any) => ({
          id: Number(unit.id),
          number: unit.number,
          name: unit.name,
          floor: unit.floor,
          status: unit.status,
          roomType: unit.roomType,
          property: { id: Number(unit.propertyId), name: unit.propertyName },
          reservations: byUnit.get(Number(unit.id)) || [],
        })),
      },
    });
  }),

  checkin: wrap(async (req, res) => changeReservationStatus(req, res, 'checkin')),
  checkout: wrap(async (req, res) => changeReservationStatus(req, res, 'checkout')),

  housekeeping: wrap(async (req, res) => {
    const scope = propertyScope(req, req.query.propertyId);
    const filter = scopeSql('t.property_id', scope);
    const where: string[] = ['t.deleted_at IS NULL'];
    const params: unknown[] = [];
    const status = String(req.query.status || '').trim();
    if (status) {
      const list = status.split(',').map((s) => s.trim()).filter(Boolean);
      if (list.some((s) => !HOUSEKEEPING_STATUSES.includes(s))) {
        throw new PublicApiError(400, 'invalid_status', `status deve ser um de: ${HOUSEKEEPING_STATUSES.join(', ')}.`);
      }
      where.push(`t.status IN (${list.map(() => '?').join(',')})`);
      params.push(...list);
    }
    const date = parseYmd(req.query.date, 'date');
    if (date) {
      where.push('DATE(COALESCE(t.scheduled_at, t.created_at)) = ?');
      params.push(date);
    }
    const rows = await AppDataSource.query(
      `SELECT t.id, t.uuid, t.category, t.type, t.description, t.status, t.priority, t.estimated_time AS estimatedTime,
              t.notes, t.scheduled_at AS scheduledAt, t.started_at AS startedAt, t.completed_at AS completedAt,
              t.created_at AS createdAt, t.property_id AS propertyId, p.name AS propertyName,
              t.unit_id AS unitId, u.number AS unitNumber, u.status AS unitStatus,
              t.assignee_id AS assigneeId, us.name AS assigneeName
         FROM housekeeping_tasks t
         LEFT JOIN properties p ON p.id = t.property_id
         LEFT JOIN units u ON u.id = t.unit_id
         LEFT JOIN users us ON us.id = t.assignee_id
        WHERE ${where.join(' AND ')}${filter.sql}
        ORDER BY FIELD(t.status, 'in_progress', 'pending', 'blocked', 'completed'),
                 FIELD(t.priority, 'urgent', 'high', 'medium', 'low'), t.scheduled_at ASC, t.id DESC
        LIMIT 300`,
      [...params, ...filter.params],
    );
    res.json({
      success: true,
      data: rows.map((row: any) => ({
        id: Number(row.id),
        uuid: row.uuid,
        category: row.category,
        type: row.type,
        description: row.description,
        status: row.status,
        priority: row.priority,
        estimatedTime: row.estimatedTime,
        notes: row.notes,
        scheduledAt: row.scheduledAt,
        startedAt: row.startedAt,
        completedAt: row.completedAt,
        createdAt: row.createdAt,
        property: { id: Number(row.propertyId), name: row.propertyName },
        unit: row.unitId ? { id: Number(row.unitId), number: row.unitNumber, status: row.unitStatus } : null,
        assignee: row.assigneeId ? { id: Number(row.assigneeId), name: row.assigneeName } : null,
      })),
    });
  }),

  guestStay: wrap(async (req, res) => {
    const stay = await findGuestStay(req.guestId!, propertyScope(req));
    res.json({
      success: true,
      data: stay ? { stay: mapStay(stay) } : { stay: null, message: 'Nenhuma estadia ativa no momento.' },
    });
  }),

  guestMenu: wrap(async (req, res, next) => {
    let propertyId = String(req.query.propertyId || '').trim();
    if (!propertyId) {
      const stay = await findGuestStay(req.guestId!, propertyScope(req));
      if (!stay) {
        throw new PublicApiError(400, 'no_active_stay', 'Sem estadia ativa: informe propertyId para ver o cardápio.');
      }
      propertyId = String(stay.propertyId);
    }
    propertyScope(req, propertyId);
    req.query = { propertyId };
    await guestOrders.getMenu(req, res, next);
  }),

  guestOrdersCreate: wrap(async (req, res, next) => {
    const stay = await findGuestStay(req.guestId!, propertyScope(req));
    if (!stay) {
      throw new PublicApiError(409, 'no_active_stay', 'Nenhuma estadia ativa para lançar o pedido na conta.');
    }
    req.body = { ...(req.body || {}), propertyId: Number(stay.propertyId) };
    delete req.body.slug;
    await guestOrders.createRoomCharge(req, res, next);
  }),

  guestOrdersList: wrap(async (req, res) => {
    const filter = scopeSql('property_id', propertyScope(req));
    const rows = await safeQuery(
      `SELECT uuid, order_number AS orderNumber, status, charge_type AS chargeType, total_amount AS totalAmount,
              items_json AS items, unit_number AS unitNumber, notes, reservation_id AS reservationId,
              property_id AS propertyId, paid_at AS paidAt, created_at AS createdAt
         FROM guest_orders
        WHERE guest_id = ?${filter.sql}
        ORDER BY id DESC
        LIMIT 50`,
      [req.guestId, ...filter.params],
    );
    res.json({
      success: true,
      data: rows.map((row: any) => ({
        uuid: row.uuid,
        orderNumber: row.orderNumber,
        status: row.status,
        chargeType: row.chargeType,
        total: money(row.totalAmount),
        items: parseItems(row.items),
        unitNumber: row.unitNumber,
        notes: row.notes,
        reservationId: row.reservationId != null ? Number(row.reservationId) : null,
        propertyId: Number(row.propertyId),
        paidAt: row.paidAt,
        createdAt: row.createdAt,
      })),
    });
  }),

  guestRequestsCreate: wrap(async (req, res) => {
    const category = String(req.body?.category || 'other').trim();
    const description = String(req.body?.description || '').trim();
    const priority = String(req.body?.priority || 'normal').trim();
    if (!SERVICE_CATEGORIES.includes(category)) {
      throw new PublicApiError(400, 'invalid_category', `category deve ser um de: ${SERVICE_CATEGORIES.join(', ')}.`);
    }
    if (!SERVICE_PRIORITIES.includes(priority)) {
      throw new PublicApiError(400, 'invalid_priority', `priority deve ser um de: ${SERVICE_PRIORITIES.join(', ')}.`);
    }
    if (description.length < 3) {
      throw new PublicApiError(400, 'invalid_description', 'Descreva a solicitação (mínimo de 3 caracteres).');
    }
    const stay = await findGuestStay(req.guestId!, propertyScope(req));
    const uuid = uuidv4();
    await AppDataSource.query(
      `INSERT INTO service_requests (uuid, guest_id, reservation_id, category, description, status, priority)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [uuid, req.guestId, stay ? Number(stay.id) : null, category, description.slice(0, 5000), priority],
    );
    res.status(201).json({
      success: true,
      data: {
        uuid,
        category,
        description,
        priority,
        status: 'pending',
        reservationId: stay ? Number(stay.id) : null,
        message: 'Solicitação registrada. A equipe foi avisada.',
      },
    });
  }),

  guestRequestsCancel: wrap(async (req, res) => {
    const ref = String(req.params.id || '').trim();
    const rows = await AppDataSource.query(
      `SELECT id, uuid, status FROM service_requests
        WHERE (uuid = ? OR id = ?) AND guest_id = ? AND deleted_at IS NULL LIMIT 1`,
      [ref, Number(ref) || 0, req.guestId],
    );
    const request = rows?.[0];
    if (!request) throw new PublicApiError(404, 'request_not_found', 'Solicitação não encontrada.');
    if (request.status !== 'pending') {
      throw new PublicApiError(409, 'invalid_status', `Só é possível cancelar solicitações pendentes (status atual: ${request.status}).`);
    }
    await AppDataSource.query(`UPDATE service_requests SET status = 'cancelled' WHERE id = ?`, [request.id]);
    res.json({ success: true, data: { uuid: request.uuid, status: 'cancelled' } });
  }),

  guestConsumption: wrap(async (req, res) => {
    const stay = await findGuestStay(req.guestId!, propertyScope(req));
    if (!stay) {
      res.json({ success: true, data: { stay: null, message: 'Nenhuma estadia ativa no momento.' } });
      return;
    }
    const orders = await safeQuery(
      `SELECT order_number AS orderNumber, status, charge_type AS chargeType, total_amount AS totalAmount,
              items_json AS items, created_at AS createdAt
         FROM guest_orders
        WHERE reservation_id = ? AND guest_id = ? AND status <> 'cancelled'
        ORDER BY id DESC`,
      [stay.id, req.guestId],
    );
    const roomCharges = orders.filter((o: any) => o.chargeType === 'room');
    const roomTotal = money(roomCharges.reduce((sum: number, o: any) => sum + Number(o.totalAmount || 0), 0));
    const paidOrders = money(
      orders.filter((o: any) => o.chargeType !== 'room').reduce((sum: number, o: any) => sum + Number(o.totalAmount || 0), 0),
    );
    const mapped = mapStay(stay);
    res.json({
      success: true,
      data: {
        stay: mapped,
        accommodation: mapped.totals,
        orders: orders.map((o: any) => ({
          orderNumber: o.orderNumber,
          status: o.status,
          chargeType: o.chargeType,
          total: money(o.totalAmount),
          items: parseItems(o.items),
          createdAt: o.createdAt,
        })),
        summary: {
          roomCharges: roomTotal,
          paidOnTheSpot: paidOrders,
          ordersCount: orders.length,
          grandTotal: money(mapped.totals.total + roomTotal),
          outstanding: money(mapped.totals.balance + roomTotal),
        },
      },
    });
  }),
};
