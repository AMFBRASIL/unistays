import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '@/config/database';
import { AppError } from '@/middlewares/error.middleware';

const REPORT_TYPES = [
  'occupancy',
  'revenue',
  'adr-revpar',
  'guests',
  'forecast',
  'channels',
  'housekeeping',
  'financial',
  'cancellations',
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

const OCCUPANCY_STATUSES = new Set(['confirmed', 'checked_in', 'checked_out']);
const REVENUE_STATUSES = new Set(['confirmed', 'checked_in', 'checked_out']);
const FUTURE_STATUSES = new Set(['confirmed', 'checked_in']);

const REPORT_TITLES: Record<ReportType, string> = {
  occupancy: 'Relatório de Ocupação',
  revenue: 'Receita por Canal',
  'adr-revpar': 'ADR & RevPAR',
  guests: 'Perfil de Hóspedes',
  forecast: 'Previsão de Demanda',
  channels: 'Mix de Canais',
  housekeeping: 'Governança',
  financial: 'Demonstrativo Financeiro',
  cancellations: 'Cancelamentos e No-shows',
};

interface Filters {
  startDate: string;
  endDate: string;
  propertyId: number | null;
  propertyName: string;
}

interface UnitRow {
  id: number;
  propertyId: number;
  roomType: string;
  unitNumber: string;
}

interface StayRow {
  id: number;
  propertyId: number;
  unitId: number | null;
  guestId: number | null;
  status: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  totalAmount: number;
  channel: string;
  reservationNumber: string;
  propertyName: string;
  unitNumber: string;
  roomType: string;
  guestName: string;
  nationality: string;
  city: string;
  country: string;
  gender: string;
  totalStays: number;
}

interface Kpi {
  key: string;
  label: string;
  value: string;
  hint?: string;
}

interface BreakdownRow {
  label: string;
  value: number;
  secondary?: number;
  share?: number;
  meta?: string;
}

interface Column {
  key: string;
  label: string;
  format?: 'text' | 'number' | 'money' | 'percent' | 'date';
}

interface ReportPayload {
  type: ReportType;
  title: string;
  generatedAt: string;
  filters: Filters;
  kpis: Kpi[];
  series: Array<Record<string, string | number>>;
  seriesKeys: Array<{ key: string; label: string; format?: Column['format'] }>;
  breakdowns: Array<{ title: string; rows: BreakdownRow[] }>;
  columns: Column[];
  rows: Array<Record<string, string | number>>;
  notes: string[];
}

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function todayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(iso: string, amount: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function isISODate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  let current = start;
  while (current <= end && days.length < 400) {
    days.push(current);
    current = addDays(current, 1);
  }
  return days;
}

function channelLabel(channel: unknown, source: unknown): string {
  const raw = String(channel || '').trim() || String(source || '').trim();
  if (!raw) return 'Direto';
  const key = raw.toLowerCase();
  const labels: Record<string, string> = {
    direct: 'Direto',
    direto: 'Direto',
    website: 'Site',
    booking: 'Booking.com',
    'booking.com': 'Booking.com',
    airbnb: 'Airbnb',
    expedia: 'Expedia',
  };
  return labels[key] || raw;
}

function formatMoney(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatPercent(value: number): string {
  return `${formatNumber(value, 1)}%`;
}

export class ReportController {
  async getOverview(req: Request, res: Response, next: NextFunction) {
    try {
      const filters = await this.resolveFilters(req, 29);
      const endExclusive = addDays(filters.endDate, 1);
      const units = await this.loadUnits(filters.propertyId);
      const stays = await this.loadStays(filters.startDate, endExclusive, filters.propertyId);
      const occupancy = this.occupancyTotals(units, stays, filters.startDate, filters.endDate, OCCUPANCY_STATUSES);
      const revenue = this.proratedRevenue(stays, filters.startDate, filters.endDate);
      const cancellations = stays.filter(
        (stay) =>
          (stay.status === 'cancelled' || stay.status === 'no_show') &&
          stay.checkIn >= filters.startDate &&
          stay.checkIn <= filters.endDate,
      ).length;
      const properties = await AppDataSource.query(
        `SELECT COUNT(*) AS total FROM properties WHERE deleted_at IS NULL`,
      );

      res.json({
        success: true,
        data: {
          filters,
          reports: REPORT_TYPES.length,
          properties: num(properties?.[0]?.total),
          units: units.length,
          occupancy: occupancy.occupancy,
          revenue: revenue,
          roomNights: occupancy.sold,
          cancellations,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async generate(req: Request, res: Response, next: NextFunction) {
    try {
      const type = String(req.params.type || '') as ReportType;
      if (!REPORT_TYPES.includes(type)) {
        res.status(400).json({ success: false, error: 'Tipo de relatório inválido' });
        return;
      }

      const filters = await this.resolveFilters(req, type === 'forecast' ? 0 : 29);
      if (type === 'forecast') {
        filters.startDate = todayISO();
        filters.endDate = addDays(filters.startDate, 89);
      }

      const payload = await this.buildReport(type, filters);
      res.json({ success: true, data: payload });
    } catch (error) {
      next(error);
    }
  }

  private async resolveFilters(req: Request, defaultDaysBack: number): Promise<Filters> {
    const today = todayISO();
    const endDate = isISODate(String(req.query.endDate || '')) ? String(req.query.endDate) : today;
    const startFallback = addDays(endDate, -defaultDaysBack);
    const startDate = isISODate(String(req.query.startDate || '')) ? String(req.query.startDate) : startFallback;

    if (startDate > endDate) {
      throw new AppError('A data inicial deve ser anterior ou igual à data final', 400);
    }

    const span = eachDay(startDate, endDate).length;
    if (span > 366) {
      throw new AppError('O período máximo do relatório é de 366 dias', 400);
    }

    const rawProperty = req.query.propertyId;
    const propertyId =
      rawProperty === undefined || rawProperty === null || rawProperty === '' || rawProperty === 'all'
        ? null
        : Number(rawProperty);

    if (propertyId !== null && (!Number.isInteger(propertyId) || propertyId <= 0)) {
      throw new AppError('Propriedade inválida', 400);
    }

    let propertyName = 'Todas as propriedades';
    if (propertyId) {
      const rows = await AppDataSource.query(
        `SELECT name FROM properties WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [propertyId],
      );
      if (!rows?.length) {
        throw new AppError('Propriedade não encontrada', 404);
      }
      propertyName = String(rows[0].name);
    }

    return { startDate, endDate, propertyId, propertyName };
  }

  private async buildReport(type: ReportType, filters: Filters): Promise<ReportPayload> {
    switch (type) {
      case 'occupancy':
        return this.buildOccupancy(filters);
      case 'revenue':
        return this.buildRevenue(filters);
      case 'adr-revpar':
        return this.buildAdrRevpar(filters);
      case 'guests':
        return this.buildGuests(filters);
      case 'forecast':
        return this.buildForecast(filters);
      case 'channels':
        return this.buildChannels(filters);
      case 'housekeeping':
        return this.buildHousekeeping(filters);
      case 'financial':
        return this.buildFinancial(filters);
      case 'cancellations':
        return this.buildCancellations(filters);
      default:
        throw new AppError('Tipo de relatório inválido', 400);
    }
  }

  private async loadUnits(propertyId: number | null): Promise<UnitRow[]> {
    const params: Array<number> = [];
    let sql = `
      SELECT u.id, u.property_id AS propertyId, COALESCE(rt.name, 'Sem tipo') AS roomType, u.number AS unitNumber
      FROM units u
      LEFT JOIN room_types rt ON rt.id = u.room_type_id AND rt.deleted_at IS NULL
      WHERE u.deleted_at IS NULL
    `;
    if (propertyId) {
      sql += ` AND u.property_id = ?`;
      params.push(propertyId);
    }
    const rows = await AppDataSource.query(sql, params);
    return (rows || []).map((row: Record<string, unknown>) => ({
      id: num(row.id),
      propertyId: num(row.propertyId),
      roomType: String(row.roomType || 'Sem tipo'),
      unitNumber: String(row.unitNumber || ''),
    }));
  }

  private async loadStays(startDate: string, endExclusive: string, propertyId: number | null): Promise<StayRow[]> {
    const params: Array<string | number> = [endExclusive, startDate];
    let sql = `
      SELECT
        r.id,
        r.property_id AS propertyId,
        r.unit_id AS unitId,
        r.guest_id AS guestId,
        r.status,
        DATE_FORMAT(r.check_in, '%Y-%m-%d') AS checkIn,
        DATE_FORMAT(r.check_out, '%Y-%m-%d') AS checkOut,
        r.nights,
        r.adults,
        r.children,
        r.total_amount AS totalAmount,
        r.channel,
        r.source,
        r.reservation_number AS reservationNumber,
        COALESCE(p.name, 'Propriedade') AS propertyName,
        COALESCE(u.number, '—') AS unitNumber,
        COALESCE(rt.name, 'Sem tipo') AS roomType,
        TRIM(CONCAT(COALESCE(g.first_name, ''), ' ', COALESCE(g.last_name, ''))) AS guestName,
        COALESCE(NULLIF(g.nationality, ''), 'Não informado') AS nationality,
        COALESCE(NULLIF(g.city, ''), 'Não informado') AS city,
        COALESCE(NULLIF(g.country, ''), 'Não informado') AS country,
        COALESCE(NULLIF(g.gender, ''), 'Não informado') AS gender,
        COALESCE(g.total_stays, 0) AS totalStays
      FROM reservations r
      LEFT JOIN properties p ON p.id = r.property_id
      LEFT JOIN units u ON u.id = r.unit_id
      LEFT JOIN room_types rt ON rt.id = u.room_type_id
      LEFT JOIN guests g ON g.id = r.guest_id
      WHERE r.deleted_at IS NULL
        AND DATE(r.check_in) < ?
        AND DATE(r.check_out) > ?
    `;
    if (propertyId) {
      sql += ` AND r.property_id = ?`;
      params.push(propertyId);
    }
    const rows = await AppDataSource.query(sql, params);
    return (rows || []).map((row: Record<string, unknown>) => this.mapStay(row));
  }

  private async loadArrivals(startDate: string, endDate: string, propertyId: number | null): Promise<StayRow[]> {
    const params: Array<string | number> = [startDate, endDate];
    let sql = `
      SELECT
        r.id,
        r.property_id AS propertyId,
        r.unit_id AS unitId,
        r.guest_id AS guestId,
        r.status,
        DATE_FORMAT(r.check_in, '%Y-%m-%d') AS checkIn,
        DATE_FORMAT(r.check_out, '%Y-%m-%d') AS checkOut,
        r.nights,
        r.adults,
        r.children,
        r.total_amount AS totalAmount,
        r.channel,
        r.source,
        r.reservation_number AS reservationNumber,
        COALESCE(p.name, 'Propriedade') AS propertyName,
        COALESCE(u.number, '—') AS unitNumber,
        COALESCE(rt.name, 'Sem tipo') AS roomType,
        TRIM(CONCAT(COALESCE(g.first_name, ''), ' ', COALESCE(g.last_name, ''))) AS guestName,
        COALESCE(NULLIF(g.nationality, ''), 'Não informado') AS nationality,
        COALESCE(NULLIF(g.city, ''), 'Não informado') AS city,
        COALESCE(NULLIF(g.country, ''), 'Não informado') AS country,
        COALESCE(NULLIF(g.gender, ''), 'Não informado') AS gender,
        COALESCE(g.total_stays, 0) AS totalStays
      FROM reservations r
      LEFT JOIN properties p ON p.id = r.property_id
      LEFT JOIN units u ON u.id = r.unit_id
      LEFT JOIN room_types rt ON rt.id = u.room_type_id
      LEFT JOIN guests g ON g.id = r.guest_id
      WHERE r.deleted_at IS NULL
        AND DATE(r.check_in) >= ?
        AND DATE(r.check_in) <= ?
    `;
    if (propertyId) {
      sql += ` AND r.property_id = ?`;
      params.push(propertyId);
    }
    const rows = await AppDataSource.query(sql, params);
    return (rows || []).map((row: Record<string, unknown>) => this.mapStay(row));
  }

  private mapStay(row: Record<string, unknown>): StayRow {
    return {
      id: num(row.id),
      propertyId: num(row.propertyId),
      unitId: row.unitId == null ? null : num(row.unitId),
      guestId: row.guestId == null ? null : num(row.guestId),
      status: String(row.status || ''),
      checkIn: String(row.checkIn || '').slice(0, 10),
      checkOut: String(row.checkOut || '').slice(0, 10),
      nights: Math.max(1, num(row.nights) || 1),
      adults: num(row.adults),
      children: num(row.children),
      totalAmount: num(row.totalAmount),
      channel: channelLabel(row.channel, row.source),
      reservationNumber: String(row.reservationNumber || ''),
      propertyName: String(row.propertyName || ''),
      unitNumber: String(row.unitNumber || '—'),
      roomType: String(row.roomType || 'Sem tipo'),
      guestName: String(row.guestName || '').trim() || 'Hóspede',
      nationality: String(row.nationality || 'Não informado'),
      city: String(row.city || 'Não informado'),
      country: String(row.country || 'Não informado'),
      gender: String(row.gender || 'Não informado'),
      totalStays: num(row.totalStays),
    };
  }

  private overlapNights(stay: StayRow, startDate: string, endDate: string): number {
    const start = stay.checkIn > startDate ? stay.checkIn : startDate;
    const stayEnd = addDays(stay.checkOut, -1);
    const end = stayEnd < endDate ? stayEnd : endDate;
    if (start > end) return 0;
    return eachDay(start, end).length;
  }

  private occupancyTotals(
    units: UnitRow[],
    stays: StayRow[],
    startDate: string,
    endDate: string,
    statuses: Set<string>,
  ) {
    const days = eachDay(startDate, endDate);
    const unitIds = new Set(units.map((unit) => unit.id));
    let sold = 0;
    const daily = days.map((day) => {
      const occupiedUnits = new Set<number>();
      for (const stay of stays) {
        if (!statuses.has(stay.status) || !stay.unitId || !unitIds.has(stay.unitId)) continue;
        if (stay.checkIn <= day && stay.checkOut > day) occupiedUnits.add(stay.unitId);
      }
      sold += occupiedUnits.size;
      const available = units.length;
      return {
        date: day,
        occupied: occupiedUnits.size,
        available,
        occupancy: pct(occupiedUnits.size, available),
      };
    });
    const availableNights = units.length * days.length;
    return {
      days: days.length,
      sold,
      availableNights,
      occupancy: pct(sold, availableNights),
      daily,
    };
  }

  private proratedRevenue(stays: StayRow[], startDate: string, endDate: string): number {
    let total = 0;
    for (const stay of stays) {
      if (!REVENUE_STATUSES.has(stay.status)) continue;
      const nights = this.overlapNights(stay, startDate, endDate);
      if (nights <= 0) continue;
      total += (stay.totalAmount / stay.nights) * nights;
    }
    return money(total);
  }

  private groupCount(items: string[]): BreakdownRow[] {
    const map = new Map<string, number>();
    for (const item of items) map.set(item, (map.get(item) || 0) + 1);
    const total = items.length;
    return [...map.entries()]
      .map(([label, value]) => ({ label, value, share: pct(value, total) }))
      .sort((a, b) => b.value - a.value);
  }

  private basePayload(type: ReportType, filters: Filters): Omit<ReportPayload, 'kpis' | 'series' | 'seriesKeys' | 'breakdowns' | 'columns' | 'rows' | 'notes'> {
    return {
      type,
      title: REPORT_TITLES[type],
      generatedAt: new Date().toISOString(),
      filters,
    };
  }

  private async buildOccupancy(filters: Filters): Promise<ReportPayload> {
    const endExclusive = addDays(filters.endDate, 1);
    const units = await this.loadUnits(filters.propertyId);
    const stays = await this.loadStays(filters.startDate, endExclusive, filters.propertyId);
    const totals = this.occupancyTotals(units, stays, filters.startDate, filters.endDate, OCCUPANCY_STATUSES);

    const byType = new Map<string, { sold: number; available: number }>();
    for (const unit of units) {
      const current = byType.get(unit.roomType) || { sold: 0, available: 0 };
      current.available += totals.days;
      byType.set(unit.roomType, current);
    }
    for (const stay of stays) {
      if (!OCCUPANCY_STATUSES.has(stay.status)) continue;
      const nights = this.overlapNights(stay, filters.startDate, filters.endDate);
      if (nights <= 0) continue;
      const current = byType.get(stay.roomType) || { sold: 0, available: 0 };
      current.sold += nights;
      byType.set(stay.roomType, current);
    }

    const byChannel = new Map<string, number>();
    for (const stay of stays) {
      if (!OCCUPANCY_STATUSES.has(stay.status)) continue;
      const nights = this.overlapNights(stay, filters.startDate, filters.endDate);
      if (nights <= 0) continue;
      byChannel.set(stay.channel, (byChannel.get(stay.channel) || 0) + nights);
    }

    return {
      ...this.basePayload('occupancy', filters),
      kpis: [
        { key: 'occupancy', label: 'Ocupação', value: formatPercent(totals.occupancy), hint: `${formatNumber(totals.sold)} ${totals.sold === 1 ? 'noite vendida' : 'noites vendidas'}` },
        { key: 'available', label: 'Noites disponíveis', value: formatNumber(totals.availableNights), hint: `${units.length} unidades · ${totals.days} dias` },
        { key: 'units', label: 'Unidades', value: formatNumber(units.length) },
        { key: 'stays', label: 'Estadias no período', value: formatNumber(stays.filter((stay) => OCCUPANCY_STATUSES.has(stay.status)).length) },
      ],
      series: totals.daily.map((day) => ({
        date: day.date,
        occupancy: day.occupancy,
        occupied: day.occupied,
      })),
      seriesKeys: [
        { key: 'occupancy', label: 'Ocupação %', format: 'percent' },
        { key: 'occupied', label: 'Unidades ocupadas', format: 'number' },
      ],
      breakdowns: [
        {
          title: 'Ocupação por tipo de quarto',
          rows: [...byType.entries()]
            .map(([label, item]) => ({
              label,
              value: pct(item.sold, item.available),
              secondary: item.sold,
              share: pct(item.sold, item.available),
              meta: `${formatNumber(item.sold)} de ${formatNumber(item.available)} noites`,
            }))
            .sort((a, b) => b.value - a.value),
        },
        {
          title: 'Noites por canal',
          rows: [...byChannel.entries()]
            .map(([label, value]) => ({ label, value, share: pct(value, totals.sold) }))
            .sort((a, b) => b.value - a.value),
        },
      ],
      columns: [
        { key: 'date', label: 'Data', format: 'date' },
        { key: 'occupied', label: 'Ocupadas', format: 'number' },
        { key: 'available', label: 'Disponíveis', format: 'number' },
        { key: 'occupancy', label: 'Ocupação', format: 'percent' },
      ],
      rows: totals.daily.map((day) => ({
        date: day.date,
        occupied: day.occupied,
        available: day.available,
        occupancy: day.occupancy,
      })),
      notes: [
        'A ocupação considera reservas confirmadas, em casa e já finalizadas.',
        'Cada noite vai da data de check-in até o dia anterior ao check-out.',
      ],
    };
  }

  private async buildRevenue(filters: Filters): Promise<ReportPayload> {
    const endExclusive = addDays(filters.endDate, 1);
    const stays = await this.loadStays(filters.startDate, endExclusive, filters.propertyId);
    const revenueStays = stays.filter((stay) => REVENUE_STATUSES.has(stay.status));
    const total = this.proratedRevenue(revenueStays, filters.startDate, filters.endDate);

    const byChannel = new Map<string, { revenue: number; reservations: number; nights: number }>();
    const daily = new Map<string, number>();
    for (const day of eachDay(filters.startDate, filters.endDate)) daily.set(day, 0);

    for (const stay of revenueStays) {
      const nights = this.overlapNights(stay, filters.startDate, filters.endDate);
      if (nights <= 0) continue;
      const amount = (stay.totalAmount / stay.nights) * nights;
      const current = byChannel.get(stay.channel) || { revenue: 0, reservations: 0, nights: 0 };
      current.revenue += amount;
      current.reservations += 1;
      current.nights += nights;
      byChannel.set(stay.channel, current);

      for (const day of eachDay(
        stay.checkIn > filters.startDate ? stay.checkIn : filters.startDate,
        addDays(stay.checkOut, -1) < filters.endDate ? addDays(stay.checkOut, -1) : filters.endDate,
      )) {
        daily.set(day, (daily.get(day) || 0) + stay.totalAmount / stay.nights);
      }
    }

    const rows = [...byChannel.entries()]
      .map(([channel, item]) => ({
        channel,
        reservations: item.reservations,
        nights: item.nights,
        revenue: money(item.revenue),
        adr: item.nights > 0 ? money(item.revenue / item.nights) : 0,
        share: pct(item.revenue, total),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const top = rows[0];

    return {
      ...this.basePayload('revenue', filters),
      kpis: [
        { key: 'revenue', label: 'Receita do período', value: formatMoney(total), hint: 'Valor rateado pelas noites da estadia' },
        { key: 'channels', label: 'Canais com receita', value: formatNumber(rows.length) },
        { key: 'top', label: 'Canal líder', value: top?.channel || '—', hint: top ? formatMoney(top.revenue) : undefined },
        { key: 'reservations', label: 'Reservas produtivas', value: formatNumber(revenueStays.length) },
      ],
      series: [...daily.entries()].map(([date, revenue]) => ({ date, revenue: money(revenue) })),
      seriesKeys: [{ key: 'revenue', label: 'Receita', format: 'money' }],
      breakdowns: [
        {
          title: 'Participação por canal',
          rows: rows.map((row) => ({
            label: row.channel,
            value: row.revenue,
            secondary: row.reservations,
            share: row.share,
            meta: `${formatNumber(row.reservations)} reservas · ADR ${formatMoney(row.adr)}`,
          })),
        },
      ],
      columns: [
        { key: 'channel', label: 'Canal' },
        { key: 'reservations', label: 'Reservas', format: 'number' },
        { key: 'nights', label: 'Noites', format: 'number' },
        { key: 'revenue', label: 'Receita', format: 'money' },
        { key: 'adr', label: 'ADR', format: 'money' },
        { key: 'share', label: 'Participação', format: 'percent' },
      ],
      rows,
      notes: [
        'A receita usa reservas confirmadas, em casa e finalizadas.',
        'O valor da reserva é rateado pelas noites que caem dentro do período.',
      ],
    };
  }

  private async buildAdrRevpar(filters: Filters): Promise<ReportPayload> {
    const endExclusive = addDays(filters.endDate, 1);
    const units = await this.loadUnits(filters.propertyId);
    const stays = await this.loadStays(filters.startDate, endExclusive, filters.propertyId);
    const totals = this.occupancyTotals(units, stays, filters.startDate, filters.endDate, OCCUPANCY_STATUSES);
    const revenue = this.proratedRevenue(stays, filters.startDate, filters.endDate);
    const adr = totals.sold > 0 ? money(revenue / totals.sold) : 0;
    const revpar = totals.availableNights > 0 ? money(revenue / totals.availableNights) : 0;

    const dailyRevenue = new Map<string, number>();
    for (const day of eachDay(filters.startDate, filters.endDate)) dailyRevenue.set(day, 0);
    for (const stay of stays) {
      if (!REVENUE_STATUSES.has(stay.status)) continue;
      const start = stay.checkIn > filters.startDate ? stay.checkIn : filters.startDate;
      const end = addDays(stay.checkOut, -1) < filters.endDate ? addDays(stay.checkOut, -1) : filters.endDate;
      if (start > end) continue;
      for (const day of eachDay(start, end)) {
        dailyRevenue.set(day, (dailyRevenue.get(day) || 0) + stay.totalAmount / stay.nights);
      }
    }

    const rows = totals.daily.map((day) => {
      const dayRevenue = money(dailyRevenue.get(day.date) || 0);
      return {
        date: day.date,
        occupied: day.occupied,
        occupancy: day.occupancy,
        revenue: dayRevenue,
        adr: day.occupied > 0 ? money(dayRevenue / day.occupied) : 0,
        revpar: day.available > 0 ? money(dayRevenue / day.available) : 0,
      };
    });

    return {
      ...this.basePayload('adr-revpar', filters),
      kpis: [
        { key: 'adr', label: 'ADR', value: formatMoney(adr), hint: 'Receita por quarto ocupado' },
        { key: 'revpar', label: 'RevPAR', value: formatMoney(revpar), hint: 'Receita por quarto disponível' },
        { key: 'occupancy', label: 'Ocupação', value: formatPercent(totals.occupancy) },
        { key: 'revenue', label: 'Receita', value: formatMoney(revenue) },
      ],
      series: rows.map((row) => ({ date: row.date, adr: row.adr, revpar: row.revpar })),
      seriesKeys: [
        { key: 'adr', label: 'ADR', format: 'money' },
        { key: 'revpar', label: 'RevPAR', format: 'money' },
      ],
      breakdowns: [
        {
          title: 'Leitura do período',
          rows: [
            { label: 'Noites vendidas', value: totals.sold },
            { label: 'Noites disponíveis', value: totals.availableNights },
            { label: 'Unidades', value: units.length },
          ],
        },
      ],
      columns: [
        { key: 'date', label: 'Data', format: 'date' },
        { key: 'occupied', label: 'Ocupadas', format: 'number' },
        { key: 'occupancy', label: 'Ocupação', format: 'percent' },
        { key: 'revenue', label: 'Receita', format: 'money' },
        { key: 'adr', label: 'ADR', format: 'money' },
        { key: 'revpar', label: 'RevPAR', format: 'money' },
      ],
      rows,
      notes: [
        'ADR = receita de hospedagem dividida pelas noites vendidas.',
        'RevPAR = receita de hospedagem dividida pelas noites disponíveis.',
      ],
    };
  }

  private async buildGuests(filters: Filters): Promise<ReportPayload> {
    const arrivals = await this.loadArrivals(filters.startDate, filters.endDate, filters.propertyId);
    const productive = arrivals.filter((stay) => REVENUE_STATUSES.has(stay.status) || stay.status === 'pending');
    const guests = new Map<number, StayRow>();
    for (const stay of productive) {
      if (stay.guestId && !guests.has(stay.guestId)) guests.set(stay.guestId, stay);
    }
    const guestList = [...guests.values()];
    const returning = guestList.filter((guest) => guest.totalStays > 1).length;
    const adults = productive.reduce((sum, stay) => sum + stay.adults, 0);
    const children = productive.reduce((sum, stay) => sum + stay.children, 0);

    return {
      ...this.basePayload('guests', filters),
      kpis: [
        { key: 'guests', label: 'Hóspedes', value: formatNumber(guestList.length) },
        { key: 'returning', label: 'Recorrentes', value: formatNumber(returning), hint: `${formatPercent(pct(returning, guestList.length))} da base` },
        { key: 'adults', label: 'Adultos', value: formatNumber(adults) },
        { key: 'children', label: 'Crianças', value: formatNumber(children) },
      ],
      series: this.groupCount(guestList.map((guest) => guest.nationality)).slice(0, 12).map((row) => ({
        label: row.label,
        guests: row.value,
      })),
      seriesKeys: [{ key: 'guests', label: 'Hóspedes', format: 'number' }],
      breakdowns: [
        { title: 'Nacionalidade', rows: this.groupCount(guestList.map((guest) => guest.nationality)) },
        { title: 'Cidade', rows: this.groupCount(guestList.map((guest) => guest.city)).slice(0, 12) },
        { title: 'País', rows: this.groupCount(guestList.map((guest) => guest.country)) },
        { title: 'Gênero', rows: this.groupCount(guestList.map((guest) => this.genderLabel(guest.gender))) },
      ],
      columns: [
        { key: 'guest', label: 'Hóspede' },
        { key: 'nationality', label: 'Nacionalidade' },
        { key: 'city', label: 'Cidade' },
        { key: 'country', label: 'País' },
        { key: 'stays', label: 'Estadias', format: 'number' },
        { key: 'profile', label: 'Perfil' },
      ],
      rows: guestList
        .map((guest) => ({
          guest: guest.guestName,
          nationality: guest.nationality,
          city: guest.city,
          country: guest.country,
          stays: guest.totalStays,
          profile: guest.totalStays > 1 ? 'Recorrente' : 'Primeira estadia',
        }))
        .sort((a, b) => String(a.guest).localeCompare(String(b.guest), 'pt-BR')),
      notes: [
        'O perfil considera hóspedes com check-in no período selecionado.',
        'Recorrente indica cadastro com mais de uma estadia registrada.',
      ],
    };
  }

  private genderLabel(gender: string): string {
    if (gender === 'male') return 'Masculino';
    if (gender === 'female') return 'Feminino';
    if (gender === 'other') return 'Outro';
    if (gender === 'prefer_not_to_say') return 'Prefere não informar';
    return 'Não informado';
  }

  private async buildForecast(filters: Filters): Promise<ReportPayload> {
    const endExclusive = addDays(filters.endDate, 1);
    const units = await this.loadUnits(filters.propertyId);
    const stays = await this.loadStays(filters.startDate, endExclusive, filters.propertyId);
    const totals = this.occupancyTotals(units, stays, filters.startDate, filters.endDate, FUTURE_STATUSES);
    const revenue = this.proratedRevenue(
      stays.filter((stay) => FUTURE_STATUSES.has(stay.status)),
      filters.startDate,
      filters.endDate,
    );

    const next7 = totals.daily.slice(0, 7);
    const next30 = totals.daily.slice(0, 30);
    const avg = (days: typeof totals.daily) =>
      days.length ? Math.round((days.reduce((sum, day) => sum + day.occupancy, 0) / days.length) * 10) / 10 : 0;

    return {
      ...this.basePayload('forecast', filters),
      kpis: [
        { key: 'd7', label: 'Ocupação 7 dias', value: formatPercent(avg(next7)) },
        { key: 'd30', label: 'Ocupação 30 dias', value: formatPercent(avg(next30)) },
        { key: 'd90', label: 'Ocupação 90 dias', value: formatPercent(totals.occupancy) },
        { key: 'revenue', label: 'Receita já reservada', value: formatMoney(revenue) },
      ],
      series: totals.daily.map((day) => ({
        date: day.date,
        occupancy: day.occupancy,
        occupied: day.occupied,
      })),
      seriesKeys: [
        { key: 'occupancy', label: 'Ocupação prevista %', format: 'percent' },
        { key: 'occupied', label: 'Unidades reservadas', format: 'number' },
      ],
      breakdowns: [
        {
          title: 'Janelas de demanda',
          rows: [
            { label: 'Próximos 7 dias', value: avg(next7), meta: 'Média de ocupação já confirmada' },
            { label: 'Próximos 30 dias', value: avg(next30), meta: 'Média de ocupação já confirmada' },
            { label: 'Próximos 90 dias', value: totals.occupancy, meta: 'Média de ocupação já confirmada' },
          ],
        },
      ],
      columns: [
        { key: 'date', label: 'Data', format: 'date' },
        { key: 'occupied', label: 'Reservadas', format: 'number' },
        { key: 'available', label: 'Disponíveis', format: 'number' },
        { key: 'occupancy', label: 'Ocupação', format: 'percent' },
      ],
      rows: totals.daily.map((day) => ({
        date: day.date,
        occupied: day.occupied,
        available: day.available,
        occupancy: day.occupancy,
      })),
      notes: [
        'A previsão usa somente reservas já confirmadas ou em casa.',
        'O horizonte é fixo: hoje e os próximos 89 dias.',
      ],
    };
  }

  private async buildChannels(filters: Filters): Promise<ReportPayload> {
    const arrivals = await this.loadArrivals(filters.startDate, filters.endDate, filters.propertyId);
    const productive = arrivals.filter((stay) => stay.status !== 'cancelled' && stay.status !== 'no_show');
    const total = productive.length;
    const map = new Map<string, { reservations: number; revenue: number; nights: number; cancelled: number }>();

    for (const stay of arrivals) {
      const current = map.get(stay.channel) || { reservations: 0, revenue: 0, nights: 0, cancelled: 0 };
      if (stay.status === 'cancelled' || stay.status === 'no_show') {
        current.cancelled += 1;
      } else {
        current.reservations += 1;
        current.nights += stay.nights;
        if (REVENUE_STATUSES.has(stay.status)) current.revenue += stay.totalAmount;
      }
      map.set(stay.channel, current);
    }

    const rows = [...map.entries()]
      .map(([channel, item]) => ({
        channel,
        reservations: item.reservations,
        cancelled: item.cancelled,
        nights: item.nights,
        revenue: money(item.revenue),
        share: pct(item.reservations, total),
      }))
      .sort((a, b) => b.reservations - a.reservations);

    return {
      ...this.basePayload('channels', filters),
      kpis: [
        { key: 'reservations', label: 'Reservas', value: formatNumber(total) },
        { key: 'channels', label: 'Canais', value: formatNumber(rows.length) },
        { key: 'leader', label: 'Canal líder', value: rows[0]?.channel || '—', hint: rows[0] ? `${formatPercent(rows[0].share)} das reservas` : undefined },
        { key: 'revenue', label: 'Receita dos canais', value: formatMoney(rows.reduce((sum, row) => sum + row.revenue, 0)) },
      ],
      series: rows.map((row) => ({ label: row.channel, reservations: row.reservations, revenue: row.revenue })),
      seriesKeys: [
        { key: 'reservations', label: 'Reservas', format: 'number' },
        { key: 'revenue', label: 'Receita', format: 'money' },
      ],
      breakdowns: [
        {
          title: 'Mix de reservas',
          rows: rows.map((row) => ({
            label: row.channel,
            value: row.reservations,
            secondary: row.revenue,
            share: row.share,
            meta: `${formatMoney(row.revenue)} · ${formatNumber(row.cancelled)} canceladas`,
          })),
        },
      ],
      columns: [
        { key: 'channel', label: 'Canal' },
        { key: 'reservations', label: 'Reservas', format: 'number' },
        { key: 'cancelled', label: 'Canceladas', format: 'number' },
        { key: 'nights', label: 'Noites', format: 'number' },
        { key: 'revenue', label: 'Receita', format: 'money' },
        { key: 'share', label: 'Mix', format: 'percent' },
      ],
      rows,
      notes: [
        'O mix considera reservas com check-in no período, agrupadas pelo canal ou pela origem.',
        'A receita deste relatório é o valor integral da reserva com check-in no período.',
      ],
    };
  }

  private async buildHousekeeping(filters: Filters): Promise<ReportPayload> {
    const params: Array<string | number> = [filters.startDate, filters.endDate];
    let sql = `
      SELECT
        t.status,
        t.category,
        t.priority,
        DATE_FORMAT(COALESCE(t.scheduled_at, t.created_at), '%Y-%m-%d') AS taskDate,
        COALESCE(user.name, 'Sem responsável') AS assignee,
        COALESCE(u.number, '—') AS unitNumber,
        COALESCE(p.name, 'Propriedade') AS propertyName,
        t.type
      FROM housekeeping_tasks t
      LEFT JOIN users user ON user.id = t.assignee_id AND user.deleted_at IS NULL
      LEFT JOIN units u ON u.id = t.unit_id
      LEFT JOIN properties p ON p.id = t.property_id
      WHERE t.deleted_at IS NULL
        AND DATE(COALESCE(t.scheduled_at, t.created_at)) >= ?
        AND DATE(COALESCE(t.scheduled_at, t.created_at)) <= ?
    `;
    if (filters.propertyId) {
      sql += ` AND t.property_id = ?`;
      params.push(filters.propertyId);
    }

    const tasks = (await AppDataSource.query(sql, params)) as Array<Record<string, unknown>>;
    const statusLabel: Record<string, string> = {
      pending: 'Pendente',
      in_progress: 'Em andamento',
      completed: 'Concluída',
      blocked: 'Bloqueada',
    };
    const completed = tasks.filter((task) => task.status === 'completed').length;
    const pending = tasks.filter((task) => task.status === 'pending').length;

    const byAssignee = new Map<string, { total: number; completed: number }>();
    for (const task of tasks) {
      const assignee = String(task.assignee || 'Sem responsável');
      const current = byAssignee.get(assignee) || { total: 0, completed: 0 };
      current.total += 1;
      if (task.status === 'completed') current.completed += 1;
      byAssignee.set(assignee, current);
    }

    const daily = new Map<string, number>();
    for (const day of eachDay(filters.startDate, filters.endDate)) daily.set(day, 0);
    for (const task of tasks) {
      const day = String(task.taskDate || '').slice(0, 10);
      if (daily.has(day)) daily.set(day, (daily.get(day) || 0) + 1);
    }

    const assigneeRows = [...byAssignee.entries()]
      .map(([assignee, item]) => ({
        assignee,
        total: item.total,
        completed: item.completed,
        completion: pct(item.completed, item.total),
      }))
      .sort((a, b) => b.total - a.total);

    return {
      ...this.basePayload('housekeeping', filters),
      kpis: [
        { key: 'tasks', label: 'Tarefas', value: formatNumber(tasks.length) },
        { key: 'completed', label: 'Concluídas', value: formatNumber(completed), hint: formatPercent(pct(completed, tasks.length)) },
        { key: 'pending', label: 'Pendentes', value: formatNumber(pending) },
        { key: 'team', label: 'Responsáveis', value: formatNumber(byAssignee.size) },
      ],
      series: [...daily.entries()].map(([date, tasksCount]) => ({ date, tasks: tasksCount })),
      seriesKeys: [{ key: 'tasks', label: 'Tarefas', format: 'number' }],
      breakdowns: [
        {
          title: 'Status',
          rows: this.groupCount(tasks.map((task) => statusLabel[String(task.status)] || String(task.status))),
        },
        {
          title: 'Produtividade por responsável',
          rows: assigneeRows.map((row) => ({
            label: row.assignee,
            value: row.completed,
            secondary: row.total,
            share: row.completion,
            meta: `${formatNumber(row.completed)} de ${formatNumber(row.total)} concluídas`,
          })),
        },
      ],
      columns: [
        { key: 'assignee', label: 'Responsável' },
        { key: 'total', label: 'Tarefas', format: 'number' },
        { key: 'completed', label: 'Concluídas', format: 'number' },
        { key: 'completion', label: 'Conclusão', format: 'percent' },
      ],
      rows: assigneeRows,
      notes: ['A governança usa a data agendada da tarefa e, quando ela não existe, a data de criação.'],
    };
  }

  private async buildFinancial(filters: Filters): Promise<ReportPayload> {
    const params: Array<string | number> = [filters.startDate, filters.endDate];
    let sql = `
      SELECT
        t.type,
        t.status,
        t.amount,
        t.description,
        DATE_FORMAT(COALESCE(t.payment_date, t.due_date, DATE(t.created_at)), '%Y-%m-%d') AS entryDate,
        COALESCE(fc.name, 'Sem categoria') AS category,
        COALESCE(p.name, 'Sem propriedade') AS propertyName
      FROM transactions t
      LEFT JOIN financial_categories fc ON fc.id = t.financial_category_id AND fc.deleted_at IS NULL
      LEFT JOIN properties p ON p.id = t.property_id
      WHERE t.deleted_at IS NULL
        AND t.status <> 'cancelled'
        AND COALESCE(t.payment_date, t.due_date, DATE(t.created_at)) >= ?
        AND COALESCE(t.payment_date, t.due_date, DATE(t.created_at)) <= ?
    `;
    if (filters.propertyId) {
      sql += ` AND t.property_id = ?`;
      params.push(filters.propertyId);
    }

    const entries = (await AppDataSource.query(sql, params)) as Array<Record<string, unknown>>;
    const active = entries.filter((entry) => entry.status !== 'refunded');
    const income = money(active.filter((entry) => entry.type === 'income').reduce((sum, entry) => sum + num(entry.amount), 0));
    const expense = money(active.filter((entry) => entry.type === 'expense').reduce((sum, entry) => sum + num(entry.amount), 0));
    const pending = money(active.filter((entry) => entry.status === 'pending').reduce((sum, entry) => sum + num(entry.amount), 0));

    const byCategory = new Map<string, { income: number; expense: number }>();
    const daily = new Map<string, { income: number; expense: number }>();
    for (const day of eachDay(filters.startDate, filters.endDate)) daily.set(day, { income: 0, expense: 0 });

    for (const entry of active) {
      const category = String(entry.category || 'Sem categoria');
      const current = byCategory.get(category) || { income: 0, expense: 0 };
      if (entry.type === 'income') current.income += num(entry.amount);
      if (entry.type === 'expense') current.expense += num(entry.amount);
      byCategory.set(category, current);

      const day = String(entry.entryDate || '').slice(0, 10);
      const bucket = daily.get(day);
      if (bucket) {
        if (entry.type === 'income') bucket.income += num(entry.amount);
        if (entry.type === 'expense') bucket.expense += num(entry.amount);
      }
    }

    const categoryRows = [...byCategory.entries()]
      .map(([category, item]) => ({
        category,
        income: money(item.income),
        expense: money(item.expense),
        net: money(item.income - item.expense),
      }))
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));

    const stays = await this.loadStays(filters.startDate, addDays(filters.endDate, 1), filters.propertyId);
    const lodging = this.proratedRevenue(stays, filters.startDate, filters.endDate);

    return {
      ...this.basePayload('financial', filters),
      kpis: [
        { key: 'income', label: 'Receitas', value: formatMoney(income) },
        { key: 'expense', label: 'Despesas', value: formatMoney(expense) },
        { key: 'net', label: 'Resultado', value: formatMoney(money(income - expense)) },
        { key: 'lodging', label: 'Hospedagem', value: formatMoney(lodging), hint: 'Receita de reservas no período' },
      ],
      series: [...daily.entries()].map(([date, item]) => ({
        date,
        income: money(item.income),
        expense: money(item.expense),
      })),
      seriesKeys: [
        { key: 'income', label: 'Receitas', format: 'money' },
        { key: 'expense', label: 'Despesas', format: 'money' },
      ],
      breakdowns: [
        {
          title: 'Resultado por categoria',
          rows: categoryRows.map((row) => ({
            label: row.category,
            value: row.net,
            secondary: row.income,
            meta: `Receitas ${formatMoney(row.income)} · Despesas ${formatMoney(row.expense)}`,
          })),
        },
        {
          title: 'Situação dos lançamentos',
          rows: [
            { label: 'Lançamentos', value: active.length },
            { label: 'Pendentes em valor', value: pending, meta: formatMoney(pending) },
          ],
        },
      ],
      columns: [
        { key: 'category', label: 'Categoria' },
        { key: 'income', label: 'Receitas', format: 'money' },
        { key: 'expense', label: 'Despesas', format: 'money' },
        { key: 'net', label: 'Resultado', format: 'money' },
      ],
      rows: categoryRows,
      notes: [
        'O demonstrativo usa lançamentos financeiros do período, pela data de pagamento, vencimento ou criação.',
        'Lançamentos cancelados e estornados ficam fora do resultado.',
        `Há ${formatMoney(pending)} ainda pendentes no período.`,
      ],
    };
  }

  private async buildCancellations(filters: Filters): Promise<ReportPayload> {
    const arrivals = await this.loadArrivals(filters.startDate, filters.endDate, filters.propertyId);
    const cancelled = arrivals.filter((stay) => stay.status === 'cancelled');
    const noShows = arrivals.filter((stay) => stay.status === 'no_show');
    const lost = cancelled.concat(noShows);
    const lostRevenue = money(lost.reduce((sum, stay) => sum + stay.totalAmount, 0));

    const daily = new Map<string, { cancelled: number; noShow: number }>();
    for (const day of eachDay(filters.startDate, filters.endDate)) daily.set(day, { cancelled: 0, noShow: 0 });
    for (const stay of lost) {
      const bucket = daily.get(stay.checkIn);
      if (!bucket) continue;
      if (stay.status === 'cancelled') bucket.cancelled += 1;
      if (stay.status === 'no_show') bucket.noShow += 1;
    }

    return {
      ...this.basePayload('cancellations', filters),
      kpis: [
        { key: 'rate', label: 'Taxa de perda', value: formatPercent(pct(lost.length, arrivals.length)), hint: `${formatNumber(lost.length)} de ${formatNumber(arrivals.length)} reservas` },
        { key: 'cancelled', label: 'Cancelamentos', value: formatNumber(cancelled.length) },
        { key: 'noshow', label: 'No-shows', value: formatNumber(noShows.length) },
        { key: 'lost', label: 'Receita perdida', value: formatMoney(lostRevenue) },
      ],
      series: [...daily.entries()].map(([date, item]) => ({
        date,
        cancelled: item.cancelled,
        noShow: item.noShow,
      })),
      seriesKeys: [
        { key: 'cancelled', label: 'Cancelamentos', format: 'number' },
        { key: 'noShow', label: 'No-shows', format: 'number' },
      ],
      breakdowns: [
        { title: 'Perdas por canal', rows: this.groupCount(lost.map((stay) => stay.channel)) },
        { title: 'Perdas por tipo de quarto', rows: this.groupCount(lost.map((stay) => stay.roomType)) },
      ],
      columns: [
        { key: 'reservation', label: 'Reserva' },
        { key: 'guest', label: 'Hóspede' },
        { key: 'checkIn', label: 'Check-in', format: 'date' },
        { key: 'channel', label: 'Canal' },
        { key: 'status', label: 'Status' },
        { key: 'amount', label: 'Valor', format: 'money' },
      ],
      rows: lost
        .map((stay) => ({
          reservation: stay.reservationNumber,
          guest: stay.guestName,
          checkIn: stay.checkIn,
          channel: stay.channel,
          status: stay.status === 'no_show' ? 'No-show' : 'Cancelada',
          amount: money(stay.totalAmount),
        }))
        .sort((a, b) => String(b.checkIn).localeCompare(String(a.checkIn))),
      notes: [
        'A taxa de perda compara cancelamentos e no-shows com todas as reservas cujo check-in cai no período.',
      ],
    };
  }
}
