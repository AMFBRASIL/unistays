import { randomUUID } from 'crypto';
import QRCode from 'qrcode';
import { createStaticPix, hasError } from 'pix-utils';
import { AppDataSource } from '@/config/database';
import { AppError } from '@/middlewares/error.middleware';
import { PaymentService } from '@/services/payments/PaymentService';
import { ActivePaymentGatewayService } from '@/services/payments/ActivePaymentGatewayService';
import { Transaction, TransactionStatus, TransactionType } from '@/entities/Transaction.entity';
import { logger } from '@/utils/logger';
import { ensureDayUseSchema } from './ensureDayUseSchema';

export type DayUsePaymentMode = 'pix_on_signup' | 'on_arrival';
export type DayUseCancellationPolicy = 'free' | 'flexible' | 'moderate' | 'strict';
export type DayUseBookingStatus = 'pending_payment' | 'paid' | 'pay_on_arrival' | 'cancelled';

export interface DayUseSettings {
  propertyId: number;
  enabled: boolean;
  openTime: string;
  closeTime: string;
  availableDays: number[];
  dailyCapacity: number;
  maxGuestsPerBooking: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  allowSameDay: boolean;
  sameDayCutoff: string | null;
  childAgeMin: number;
  childAgeMax: number;
  paymentMode: DayUsePaymentMode;
  cancellationPolicy: DayUseCancellationPolicy;
  cancellationHours: number;
  refundPercentage: number;
  rulesText: string | null;
  saved: boolean;
  updatedAt: string | null;
}

export interface DayUsePackage {
  id: number;
  propertyId: number;
  name: string;
  description: string | null;
  includes: string[];
  pricingType: 'per_person' | 'per_group';
  priceAdult: number;
  priceChild: number;
  weekendPriceAdult: number | null;
  weekendPriceChild: number | null;
  groupSize: number | null;
  minPeople: number;
  maxPeople: number | null;
  startTime: string | null;
  endTime: string | null;
  highlight: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface DayUseFee {
  id: number;
  propertyId: number;
  name: string;
  description: string | null;
  chargeType: 'per_person' | 'per_booking' | 'percent';
  amount: number;
  appliesTo: 'all' | 'adults';
  isRequired: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface DayUseQuoteInput {
  packageId: number;
  visitDate: string;
  adults: number;
  children: number;
  feeIds?: number[];
}

export interface DayUseQuoteLine {
  kind: 'package' | 'fee';
  label: string;
  detail: string | null;
  quantity: number;
  unitPrice: number;
  amount: number;
  feeId?: number;
  required?: boolean;
}

export interface DayUseQuote {
  propertyId: number;
  packageId: number;
  packageName: string;
  visitDate: string;
  weekday: number;
  isWeekend: boolean;
  startTime: string;
  endTime: string;
  adults: number;
  children: number;
  lines: DayUseQuoteLine[];
  subtotal: number;
  feesTotal: number;
  total: number;
  selectedFeeIds: number[];
  paymentMode: DayUsePaymentMode;
}

export interface DayUsePix {
  provider: 'efi' | 'static';
  txid: string | null;
  brCode: string;
  qrCodeDataUrl: string;
  amount: number;
  expiresAt: string | null;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PIX_TTL_SECONDS = 24 * 60 * 60;
/** Reservas aguardando PIX seguram a vaga pelo mesmo prazo de validade da cobrança. */
const PENDING_HOLD_SQL = `(b.status IN ('paid','pay_on_arrival') OR (b.status = 'pending_payment' AND b.created_at > NOW() - INTERVAL 24 HOUR))`;
const WEEKDAY_LABELS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const money = (value: unknown): number => Math.round((Number(value) || 0) * 100) / 100;
const str = (value: unknown, max = 255): string => String(value ?? '').trim().slice(0, max);
const bool = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';
const intIn = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};
const nullableMoney = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : money(value);
const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const formatBRL = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function parseIsoDate(iso: string): { y: number; m: number; d: number } | null {
  const match = DATE_RE.exec(iso);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

const dayNumber = (p: { y: number; m: number; d: number }) => Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86_400_000);

function isoFromDayNumber(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

/** Data e minuto atuais no fuso do resort (o servidor pode estar em UTC). */
export function saoPauloNow(): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  };
}

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function defaultSettings(propertyId: number): DayUseSettings {
  return {
    propertyId,
    enabled: false,
    openTime: '09:00',
    closeTime: '18:00',
    availableDays: [0, 1, 2, 3, 4, 5, 6],
    dailyCapacity: 0,
    maxGuestsPerBooking: 10,
    minAdvanceHours: 0,
    maxAdvanceDays: 90,
    allowSameDay: true,
    sameDayCutoff: null,
    childAgeMin: 3,
    childAgeMax: 11,
    paymentMode: 'pix_on_signup',
    cancellationPolicy: 'flexible',
    cancellationHours: 24,
    refundPercentage: 100,
    rulesText: null,
    saved: false,
    updatedAt: null,
  };
}

function mapSettings(row: any, propertyId: number): DayUseSettings {
  if (!row) return defaultSettings(propertyId);
  return {
    propertyId,
    enabled: bool(row.enabled),
    openTime: row.open_time,
    closeTime: row.close_time,
    availableDays: String(row.available_days || '')
      .split(',')
      .filter((d) => d !== '')
      .map(Number)
      .filter((d) => d >= 0 && d <= 6),
    dailyCapacity: Number(row.daily_capacity) || 0,
    maxGuestsPerBooking: Number(row.max_guests_per_booking) || 10,
    minAdvanceHours: Number(row.min_advance_hours) || 0,
    maxAdvanceDays: Number(row.max_advance_days) || 90,
    allowSameDay: bool(row.allow_same_day),
    sameDayCutoff: row.same_day_cutoff || null,
    childAgeMin: Number(row.child_age_min) || 0,
    childAgeMax: Number(row.child_age_max) || 0,
    paymentMode: row.payment_mode === 'on_arrival' ? 'on_arrival' : 'pix_on_signup',
    cancellationPolicy: row.cancellation_policy,
    cancellationHours: Number(row.cancellation_hours) || 0,
    refundPercentage: Number(row.refund_percentage) || 0,
    rulesText: row.rules_text || null,
    saved: true,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

function mapPackage(row: any): DayUsePackage {
  return {
    id: Number(row.id),
    propertyId: Number(row.property_id),
    name: row.name,
    description: row.description || null,
    includes: parseJsonArray(row.includes_json).map(String),
    pricingType: row.pricing_type === 'per_group' ? 'per_group' : 'per_person',
    priceAdult: money(row.price_adult),
    priceChild: money(row.price_child),
    weekendPriceAdult: row.weekend_price_adult != null ? money(row.weekend_price_adult) : null,
    weekendPriceChild: row.weekend_price_child != null ? money(row.weekend_price_child) : null,
    groupSize: row.group_size != null ? Number(row.group_size) : null,
    minPeople: Number(row.min_people) || 1,
    maxPeople: row.max_people != null ? Number(row.max_people) : null,
    startTime: row.start_time || null,
    endTime: row.end_time || null,
    highlight: bool(row.highlight),
    sortOrder: Number(row.sort_order) || 0,
    isActive: bool(row.is_active),
  };
}

function mapFee(row: any): DayUseFee {
  return {
    id: Number(row.id),
    propertyId: Number(row.property_id),
    name: row.name,
    description: row.description || null,
    chargeType: row.charge_type,
    amount: money(row.amount),
    appliesTo: row.applies_to === 'adults' ? 'adults' : 'all',
    isRequired: bool(row.is_required),
    sortOrder: Number(row.sort_order) || 0,
    isActive: bool(row.is_active),
  };
}

function mapBooking(row: any) {
  return {
    id: Number(row.id),
    uuid: row.uuid as string,
    bookingNumber: row.booking_number as string,
    propertyId: Number(row.property_id),
    guestId: Number(row.guest_id),
    guestName: row.guest_name ?? null,
    packageId: row.package_id != null ? Number(row.package_id) : null,
    packageName: row.package_name as string,
    visitDate: row.visit_date_str as string,
    adults: Number(row.adults) || 0,
    children: Number(row.children) || 0,
    lines: parseJsonArray(row.breakdown_json) as DayUseQuoteLine[],
    subtotal: money(row.subtotal),
    feesTotal: money(row.fees_total),
    total: money(row.total_amount),
    status: row.status as DayUseBookingStatus,
    paymentMode: row.payment_mode as DayUsePaymentMode,
    pixProvider: row.pix_provider ?? null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    confirmedByName: row.confirmed_by_name ?? null,
    cancelledAt: row.cancelled_at ? new Date(row.cancelled_at).toISOString() : null,
    source: row.source as string,
    notes: row.notes ?? null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

export type DayUseBooking = ReturnType<typeof mapBooking>;

const BOOKING_SELECT = `
  SELECT b.*, DATE_FORMAT(b.visit_date, '%Y-%m-%d') AS visit_date_str,
         TRIM(CONCAT_WS(' ', g.first_name, g.last_name)) AS guest_name,
         u.name AS confirmed_by_name
    FROM day_use_bookings b
    LEFT JOIN guests g ON g.id = b.guest_id
    LEFT JOIN users u ON u.id = b.confirmed_by`;

function sanitizeMerchant(value: string | null | undefined, max: number, fallback: string): string {
  const base = (value || fallback).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const cleaned = base.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, max) || fallback.slice(0, max);
}

export class DayUseService {
  static async ready(): Promise<void> {
    await ensureDayUseSchema();
  }

  // ───────────────────────── Configuração ─────────────────────────

  static async getSettings(propertyId: number): Promise<DayUseSettings> {
    await this.ready();
    const rows = await AppDataSource.query(`SELECT * FROM day_use_settings WHERE property_id = ? LIMIT 1`, [propertyId]);
    return mapSettings(rows?.[0], propertyId);
  }

  static async saveSettings(propertyId: number, body: Record<string, unknown>, userId?: number | null): Promise<DayUseSettings> {
    await this.ready();
    const current = await this.getSettings(propertyId);
    const errors: string[] = [];

    const openTime = str(body.openTime ?? current.openTime, 5);
    const closeTime = str(body.closeTime ?? current.closeTime, 5);
    if (!TIME_RE.test(openTime) || !TIME_RE.test(closeTime)) errors.push('Horário de funcionamento inválido');
    else if (toMinutes(openTime) >= toMinutes(closeTime)) errors.push('O horário de abertura deve ser antes do fechamento');

    const rawDays = Array.isArray(body.availableDays) ? body.availableDays : current.availableDays;
    const availableDays = [...new Set(rawDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();

    const sameDayCutoffRaw = str(body.sameDayCutoff ?? current.sameDayCutoff ?? '', 5);
    const sameDayCutoff = sameDayCutoffRaw ? sameDayCutoffRaw : null;
    if (sameDayCutoff && !TIME_RE.test(sameDayCutoff)) errors.push('Horário limite para o mesmo dia inválido');

    const childAgeMin = intIn(body.childAgeMin ?? current.childAgeMin, 0, 17, 3);
    const childAgeMax = intIn(body.childAgeMax ?? current.childAgeMax, 0, 17, 11);
    if (childAgeMin > childAgeMax) errors.push('Idade mínima da criança maior que a máxima');

    const paymentMode = (body.paymentMode ?? current.paymentMode) === 'on_arrival' ? 'on_arrival' : 'pix_on_signup';
    const policy = String(body.cancellationPolicy ?? current.cancellationPolicy);
    const cancellationPolicy = (['free', 'flexible', 'moderate', 'strict'].includes(policy) ? policy : 'flexible') as DayUseCancellationPolicy;
    const enabled = body.enabled !== undefined ? bool(body.enabled) : current.enabled;
    if (enabled && !availableDays.length) errors.push('Selecione ao menos um dia da semana');

    if (errors.length) throw new AppError(errors[0], 400, { errors });

    const values = {
      enabled: enabled ? 1 : 0,
      openTime,
      closeTime,
      availableDays: availableDays.join(','),
      dailyCapacity: intIn(body.dailyCapacity ?? current.dailyCapacity, 0, 100_000, 0),
      maxGuestsPerBooking: intIn(body.maxGuestsPerBooking ?? current.maxGuestsPerBooking, 1, 500, 10),
      minAdvanceHours: intIn(body.minAdvanceHours ?? current.minAdvanceHours, 0, 24 * 30, 0),
      maxAdvanceDays: intIn(body.maxAdvanceDays ?? current.maxAdvanceDays, 1, 730, 90),
      allowSameDay: (body.allowSameDay !== undefined ? bool(body.allowSameDay) : current.allowSameDay) ? 1 : 0,
      sameDayCutoff,
      childAgeMin,
      childAgeMax,
      paymentMode,
      cancellationPolicy,
      cancellationHours: intIn(body.cancellationHours ?? current.cancellationHours, 0, 24 * 30, 24),
      refundPercentage: intIn(body.refundPercentage ?? current.refundPercentage, 0, 100, 100),
      rulesText: str(body.rulesText ?? current.rulesText ?? '', 4000) || null,
    };

    await AppDataSource.query(
      `INSERT INTO day_use_settings
         (property_id, enabled, open_time, close_time, available_days, daily_capacity, max_guests_per_booking,
          min_advance_hours, max_advance_days, allow_same_day, same_day_cutoff, child_age_min, child_age_max,
          payment_mode, cancellation_policy, cancellation_hours, refund_percentage, rules_text, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         enabled = VALUES(enabled), open_time = VALUES(open_time), close_time = VALUES(close_time),
         available_days = VALUES(available_days), daily_capacity = VALUES(daily_capacity),
         max_guests_per_booking = VALUES(max_guests_per_booking), min_advance_hours = VALUES(min_advance_hours),
         max_advance_days = VALUES(max_advance_days), allow_same_day = VALUES(allow_same_day),
         same_day_cutoff = VALUES(same_day_cutoff), child_age_min = VALUES(child_age_min),
         child_age_max = VALUES(child_age_max), payment_mode = VALUES(payment_mode),
         cancellation_policy = VALUES(cancellation_policy), cancellation_hours = VALUES(cancellation_hours),
         refund_percentage = VALUES(refund_percentage), rules_text = VALUES(rules_text), updated_by = VALUES(updated_by)`,
      [
        propertyId,
        values.enabled,
        values.openTime,
        values.closeTime,
        values.availableDays,
        values.dailyCapacity,
        values.maxGuestsPerBooking,
        values.minAdvanceHours,
        values.maxAdvanceDays,
        values.allowSameDay,
        values.sameDayCutoff,
        values.childAgeMin,
        values.childAgeMax,
        values.paymentMode,
        values.cancellationPolicy,
        values.cancellationHours,
        values.refundPercentage,
        values.rulesText,
        userId ?? null,
      ],
    );
    return this.getSettings(propertyId);
  }

  // ───────────────────────── Pacotes ─────────────────────────

  static async listPackages(propertyId: number, activeOnly = false): Promise<DayUsePackage[]> {
    await this.ready();
    const rows = await AppDataSource.query(
      `SELECT * FROM day_use_packages WHERE property_id = ? ${activeOnly ? 'AND is_active = 1' : ''}
        ORDER BY is_active DESC, sort_order ASC, id ASC`,
      [propertyId],
    );
    return rows.map(mapPackage);
  }

  private static parsePackage(body: Record<string, unknown>) {
    const errors: string[] = [];
    const name = str(body.name, 120);
    if (name.length < 2) errors.push('Informe o nome do pacote');
    const pricingType = body.pricingType === 'per_group' ? 'per_group' : 'per_person';
    const priceAdult = money(body.priceAdult);
    const priceChild = money(body.priceChild);
    if (priceAdult <= 0) errors.push(pricingType === 'per_group' ? 'Informe o valor do grupo' : 'Informe o valor por adulto');
    if (priceAdult < 0 || priceChild < 0) errors.push('Valores não podem ser negativos');
    const weekendPriceAdult = nullableMoney(body.weekendPriceAdult);
    const weekendPriceChild = nullableMoney(body.weekendPriceChild);
    const groupSize = pricingType === 'per_group' ? intIn(body.groupSize, 1, 500, 0) : null;
    if (pricingType === 'per_group' && !groupSize) errors.push('Informe quantas pessoas o grupo inclui');
    const minPeople = intIn(body.minPeople, 1, 500, 1);
    const maxPeopleRaw = body.maxPeople === null || body.maxPeople === undefined || body.maxPeople === '' ? null : intIn(body.maxPeople, 1, 500, 0);
    const maxPeople = pricingType === 'per_group' ? groupSize : maxPeopleRaw;
    if (maxPeople != null && maxPeople < minPeople) errors.push('Máximo de pessoas menor que o mínimo');
    const startTime = str(body.startTime, 5) || null;
    const endTime = str(body.endTime, 5) || null;
    if ((startTime && !TIME_RE.test(startTime)) || (endTime && !TIME_RE.test(endTime))) errors.push('Horário do pacote inválido');
    else if (startTime && endTime && toMinutes(startTime) >= toMinutes(endTime)) errors.push('O pacote deve começar antes de terminar');
    const includes = (Array.isArray(body.includes) ? body.includes : [])
      .map((item) => str(item, 80))
      .filter(Boolean)
      .slice(0, 15);
    if (errors.length) throw new AppError(errors[0], 400, { errors });
    return {
      name,
      description: str(body.description, 600) || null,
      includesJson: JSON.stringify(includes),
      pricingType,
      priceAdult,
      priceChild: pricingType === 'per_group' ? 0 : priceChild,
      weekendPriceAdult,
      weekendPriceChild: pricingType === 'per_group' ? null : weekendPriceChild,
      groupSize,
      minPeople,
      maxPeople,
      startTime,
      endTime,
      highlight: bool(body.highlight) ? 1 : 0,
      sortOrder: intIn(body.sortOrder, -1000, 1000, 0),
      isActive: body.isActive === undefined ? 1 : bool(body.isActive) ? 1 : 0,
    };
  }

  static async savePackage(propertyId: number, body: Record<string, unknown>, id?: number): Promise<DayUsePackage> {
    await this.ready();
    const p = this.parsePackage(body);
    const values = [
      p.name, p.description, p.includesJson, p.pricingType, p.priceAdult, p.priceChild, p.weekendPriceAdult,
      p.weekendPriceChild, p.groupSize, p.minPeople, p.maxPeople, p.startTime, p.endTime, p.highlight, p.sortOrder, p.isActive,
    ];
    let packageId = id;
    if (id) {
      const result = await AppDataSource.query(
        `UPDATE day_use_packages SET name = ?, description = ?, includes_json = ?, pricing_type = ?, price_adult = ?,
                price_child = ?, weekend_price_adult = ?, weekend_price_child = ?, group_size = ?, min_people = ?,
                max_people = ?, start_time = ?, end_time = ?, highlight = ?, sort_order = ?, is_active = ?
          WHERE id = ? AND property_id = ?`,
        [...values, id, propertyId],
      );
      if (!result?.affectedRows) throw new AppError('Pacote não encontrado', 404);
    } else {
      const result = await AppDataSource.query(
        `INSERT INTO day_use_packages
           (name, description, includes_json, pricing_type, price_adult, price_child, weekend_price_adult,
            weekend_price_child, group_size, min_people, max_people, start_time, end_time, highlight, sort_order,
            is_active, property_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...values, propertyId],
      );
      packageId = Number(result.insertId);
    }
    const [row] = await AppDataSource.query(`SELECT * FROM day_use_packages WHERE id = ?`, [packageId]);
    return mapPackage(row);
  }

  /** Remove o pacote; se já houver reservas, apenas desativa para manter o histórico. */
  static async deletePackage(propertyId: number, id: number): Promise<{ archived: boolean }> {
    await this.ready();
    const [{ total }] = await AppDataSource.query(`SELECT COUNT(*) AS total FROM day_use_bookings WHERE package_id = ?`, [id]);
    if (Number(total) > 0) {
      const result = await AppDataSource.query(
        `UPDATE day_use_packages SET is_active = 0 WHERE id = ? AND property_id = ?`,
        [id, propertyId],
      );
      if (!result?.affectedRows) throw new AppError('Pacote não encontrado', 404);
      return { archived: true };
    }
    const result = await AppDataSource.query(`DELETE FROM day_use_packages WHERE id = ? AND property_id = ?`, [id, propertyId]);
    if (!result?.affectedRows) throw new AppError('Pacote não encontrado', 404);
    return { archived: false };
  }

  // ───────────────────────── Taxas ─────────────────────────

  static async listFees(propertyId: number, activeOnly = false): Promise<DayUseFee[]> {
    await this.ready();
    const rows = await AppDataSource.query(
      `SELECT * FROM day_use_fees WHERE property_id = ? ${activeOnly ? 'AND is_active = 1' : ''}
        ORDER BY is_active DESC, is_required DESC, sort_order ASC, id ASC`,
      [propertyId],
    );
    return rows.map(mapFee);
  }

  static async saveFee(propertyId: number, body: Record<string, unknown>, id?: number): Promise<DayUseFee> {
    await this.ready();
    const name = str(body.name, 120);
    const chargeType = ['per_person', 'per_booking', 'percent'].includes(String(body.chargeType))
      ? (String(body.chargeType) as DayUseFee['chargeType'])
      : 'per_person';
    const amount = money(body.amount);
    if (name.length < 2) throw new AppError('Informe o nome da taxa', 400);
    if (amount <= 0) throw new AppError('Informe o valor da taxa', 400);
    if (chargeType === 'percent' && amount > 100) throw new AppError('Percentual deve ser até 100%', 400);
    const values = [
      name,
      str(body.description, 300) || null,
      chargeType,
      amount,
      body.appliesTo === 'adults' ? 'adults' : 'all',
      body.isRequired === undefined ? 1 : bool(body.isRequired) ? 1 : 0,
      intIn(body.sortOrder, -1000, 1000, 0),
      body.isActive === undefined ? 1 : bool(body.isActive) ? 1 : 0,
    ];
    let feeId = id;
    if (id) {
      const result = await AppDataSource.query(
        `UPDATE day_use_fees SET name = ?, description = ?, charge_type = ?, amount = ?, applies_to = ?,
                is_required = ?, sort_order = ?, is_active = ?
          WHERE id = ? AND property_id = ?`,
        [...values, id, propertyId],
      );
      if (!result?.affectedRows) throw new AppError('Taxa não encontrada', 404);
    } else {
      const result = await AppDataSource.query(
        `INSERT INTO day_use_fees (name, description, charge_type, amount, applies_to, is_required, sort_order, is_active, property_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...values, propertyId],
      );
      feeId = Number(result.insertId);
    }
    const [row] = await AppDataSource.query(`SELECT * FROM day_use_fees WHERE id = ?`, [feeId]);
    return mapFee(row);
  }

  static async deleteFee(propertyId: number, id: number): Promise<void> {
    await this.ready();
    const result = await AppDataSource.query(`DELETE FROM day_use_fees WHERE id = ? AND property_id = ?`, [id, propertyId]);
    if (!result?.affectedRows) throw new AppError('Taxa não encontrada', 404);
  }

  // ───────────────────────── Oferta pública e cotação ─────────────────────────

  /** Primeiro e último dia que o cliente pode escolher (a validação final é feita na cotação). */
  static bookingWindow(settings: DayUseSettings): { minDate: string; maxDate: string; today: string } {
    const now = saoPauloNow();
    const today = parseIsoDate(now.date)!;
    const todayNumber = dayNumber(today);
    const cutoff = settings.sameDayCutoff ? toMinutes(settings.sameDayCutoff) : toMinutes(settings.closeTime);
    const sameDayOk = settings.allowSameDay && now.minutes < cutoff && settings.minAdvanceHours === 0;
    const advanceDays = Math.ceil(settings.minAdvanceHours / 24);
    const minNumber = todayNumber + Math.max(sameDayOk ? 0 : 1, advanceDays);
    return {
      today: now.date,
      minDate: isoFromDayNumber(minNumber),
      maxDate: isoFromDayNumber(todayNumber + settings.maxAdvanceDays),
    };
  }

  static async getPublicOffer(propertyId: number) {
    await this.ready();
    const [settings, packages, fees, propertyRows, checkout, pixAutoConfirm] = await Promise.all([
      this.getSettings(propertyId),
      this.listPackages(propertyId, true),
      this.listFees(propertyId, true),
      AppDataSource.query(`SELECT id, name FROM properties WHERE id = ? LIMIT 1`, [propertyId]),
      PaymentService.getSystemCheckoutOptions().catch(() => null),
      PaymentService.isPixImmediateAvailable().catch(() => false),
    ]);
    const available = settings.enabled && packages.length > 0 && Boolean(propertyRows?.[0]);
    return {
      available,
      propertyId,
      propertyName: propertyRows?.[0]?.name ?? null,
      settings: {
        openTime: settings.openTime,
        closeTime: settings.closeTime,
        availableDays: settings.availableDays,
        maxGuestsPerBooking: settings.maxGuestsPerBooking,
        childAgeMin: settings.childAgeMin,
        childAgeMax: settings.childAgeMax,
        paymentMode: settings.paymentMode,
        cancellationPolicy: settings.cancellationPolicy,
        cancellationHours: settings.cancellationHours,
        refundPercentage: settings.refundPercentage,
        rulesText: settings.rulesText,
      },
      window: this.bookingWindow(settings),
      packages: available ? packages : [],
      fees: available ? fees : [],
      pixAvailable: Boolean(checkout?.pixAvailable),
      /** true = PIX dinâmico (Efí) confirmado sozinho; false = chave estática, recepção confirma. */
      pixAutoConfirm,
    };
  }

  static async quote(propertyId: number, input: DayUseQuoteInput): Promise<DayUseQuote> {
    await this.ready();
    const settings = await this.getSettings(propertyId);
    if (!settings.enabled) throw new AppError('O Day Use não está disponível no momento.', 400, { code: 'DAY_USE_DISABLED' });

    const packageId = Number(input.packageId);
    const [pkgRow] = packageId
      ? await AppDataSource.query(`SELECT * FROM day_use_packages WHERE id = ? AND property_id = ? AND is_active = 1`, [packageId, propertyId])
      : [];
    if (!pkgRow) throw new AppError('Escolha um pacote de Day Use', 400, { code: 'DAY_USE_PACKAGE' });
    const pkg = mapPackage(pkgRow);

    const visitDate = str(input.visitDate, 10);
    const visit = parseIsoDate(visitDate);
    if (!visit) throw new AppError('Escolha a data do Day Use', 400, { code: 'DAY_USE_DATE' });

    const adults = intIn(input.adults, 0, 500, 0);
    const children = intIn(input.children, 0, 500, 0);
    const people = adults + children;
    if (adults < 1) throw new AppError('Informe ao menos 1 adulto', 400, { code: 'DAY_USE_PEOPLE' });
    if (people > settings.maxGuestsPerBooking) {
      throw new AppError(`Máximo de ${settings.maxGuestsPerBooking} pessoas por reserva de Day Use`, 400, { code: 'DAY_USE_PEOPLE' });
    }
    if (people < pkg.minPeople) throw new AppError(`O pacote ${pkg.name} exige no mínimo ${pkg.minPeople} pessoas`, 400, { code: 'DAY_USE_PEOPLE' });
    if (pkg.maxPeople != null && people > pkg.maxPeople) {
      throw new AppError(`O pacote ${pkg.name} permite no máximo ${pkg.maxPeople} pessoas`, 400, { code: 'DAY_USE_PEOPLE' });
    }

    const weekday = new Date(Date.UTC(visit.y, visit.m - 1, visit.d)).getUTCDay();
    if (!settings.availableDays.includes(weekday)) {
      throw new AppError(`Não abrimos o Day Use às ${WEEKDAY_LABELS[weekday]}s. Escolha outra data.`, 400, { code: 'DAY_USE_DATE' });
    }

    const startTime = pkg.startTime || settings.openTime;
    const endTime = pkg.endTime || settings.closeTime;
    const now = saoPauloNow();
    const daysAhead = dayNumber(visit) - dayNumber(parseIsoDate(now.date)!);
    if (daysAhead < 0) throw new AppError('Essa data já passou. Escolha outra.', 400, { code: 'DAY_USE_DATE' });
    if (daysAhead > settings.maxAdvanceDays) {
      throw new AppError(`Reservas de Day Use abrem com até ${settings.maxAdvanceDays} dias de antecedência`, 400, { code: 'DAY_USE_DATE' });
    }
    if (daysAhead === 0) {
      if (!settings.allowSameDay) throw new AppError('Não aceitamos Day Use para hoje. Escolha a partir de amanhã.', 400, { code: 'DAY_USE_DATE' });
      const cutoff = settings.sameDayCutoff ? toMinutes(settings.sameDayCutoff) : toMinutes(endTime);
      if (now.minutes >= cutoff) {
        throw new AppError('As vendas de Day Use para hoje já encerraram. Escolha outra data.', 400, { code: 'DAY_USE_DATE' });
      }
    }
    const minutesUntilStart = daysAhead * 1440 + toMinutes(startTime) - now.minutes;
    if (settings.minAdvanceHours > 0 && minutesUntilStart < settings.minAdvanceHours * 60) {
      throw new AppError(`O Day Use precisa ser reservado com ${settings.minAdvanceHours}h de antecedência`, 400, { code: 'DAY_USE_DATE' });
    }

    if (settings.dailyCapacity > 0) {
      const [{ used }] = await AppDataSource.query(
        `SELECT COALESCE(SUM(b.adults + b.children), 0) AS used FROM day_use_bookings b
          WHERE b.property_id = ? AND b.visit_date = ? AND ${PENDING_HOLD_SQL}`,
        [propertyId, visitDate],
      );
      const remaining = settings.dailyCapacity - Number(used || 0);
      if (people > remaining) {
        throw new AppError(
          remaining > 0
            ? `Restam apenas ${remaining} vagas de Day Use para essa data`
            : 'Day Use esgotado para essa data. Escolha outro dia.',
          409,
          { code: 'DAY_USE_SOLD_OUT', remaining: Math.max(0, remaining) },
        );
      }
    }

    const isWeekend = weekday === 0 || weekday === 6;
    const lines: DayUseQuoteLine[] = [];
    if (pkg.pricingType === 'per_group') {
      const price = isWeekend && pkg.weekendPriceAdult != null ? pkg.weekendPriceAdult : pkg.priceAdult;
      lines.push({
        kind: 'package',
        label: pkg.name,
        detail: `Grupo até ${pkg.groupSize} pessoas${isWeekend && pkg.weekendPriceAdult != null ? ' · fim de semana' : ''}`,
        quantity: 1,
        unitPrice: price,
        amount: price,
      });
    } else {
      const adultPrice = isWeekend && pkg.weekendPriceAdult != null ? pkg.weekendPriceAdult : pkg.priceAdult;
      const childPrice = isWeekend && pkg.weekendPriceChild != null ? pkg.weekendPriceChild : pkg.priceChild;
      const weekendTag = isWeekend && (pkg.weekendPriceAdult != null || pkg.weekendPriceChild != null) ? ' · fim de semana' : '';
      lines.push({
        kind: 'package',
        label: `${pkg.name} — adulto`,
        detail: `${adults} × ${formatBRL(adultPrice)}${weekendTag}`,
        quantity: adults,
        unitPrice: adultPrice,
        amount: money(adults * adultPrice),
      });
      if (children > 0) {
        lines.push({
          kind: 'package',
          label: `${pkg.name} — criança (${settings.childAgeMin} a ${settings.childAgeMax} anos)`,
          detail: `${children} × ${formatBRL(childPrice)}${weekendTag}`,
          quantity: children,
          unitPrice: childPrice,
          amount: money(children * childPrice),
        });
      }
    }
    const subtotal = money(lines.reduce((sum, l) => sum + l.amount, 0));

    const requested = new Set((input.feeIds || []).map(Number).filter(Boolean));
    const fees = await this.listFees(propertyId, true);
    const selectedFeeIds: number[] = [];
    for (const fee of fees) {
      if (!fee.isRequired && !requested.has(fee.id)) continue;
      let quantity = 1;
      let amount = fee.amount;
      let detail: string | null = null;
      if (fee.chargeType === 'per_person') {
        quantity = fee.appliesTo === 'adults' ? adults : people;
        amount = money(quantity * fee.amount);
        detail = `${quantity} × ${formatBRL(fee.amount)}${fee.appliesTo === 'adults' ? ' (adultos)' : ''}`;
      } else if (fee.chargeType === 'percent') {
        amount = money((subtotal * fee.amount) / 100);
        detail = `${fee.amount.toLocaleString('pt-BR')}% sobre o pacote`;
      } else {
        detail = 'Por reserva';
      }
      if (amount <= 0) continue;
      selectedFeeIds.push(fee.id);
      lines.push({ kind: 'fee', label: fee.name, detail, quantity, unitPrice: fee.amount, amount, feeId: fee.id, required: fee.isRequired });
    }
    const feesTotal = money(lines.filter((l) => l.kind === 'fee').reduce((sum, l) => sum + l.amount, 0));
    const total = money(subtotal + feesTotal);
    if (total <= 0) throw new AppError('O pacote está sem valor configurado. Avise a recepção.', 400, { code: 'DAY_USE_PRICE' });

    return {
      propertyId,
      packageId: pkg.id,
      packageName: pkg.name,
      visitDate,
      weekday,
      isWeekend,
      startTime,
      endTime,
      adults,
      children,
      lines,
      subtotal,
      feesTotal,
      total,
      selectedFeeIds,
      paymentMode: settings.paymentMode,
    };
  }

  // ───────────────────────── Reservas de Day Use ─────────────────────────

  static async createBooking(params: {
    guestId: number;
    quote: DayUseQuote;
    source?: string;
    notes?: string | null;
  }): Promise<DayUseBooking> {
    await this.ready();
    const { quote } = params;
    const uuid = randomUUID();
    const bookingNumber = `DU-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    await AppDataSource.query(
      `INSERT INTO day_use_bookings
         (uuid, booking_number, property_id, guest_id, package_id, package_name, visit_date, adults, children,
          breakdown_json, subtotal, fees_total, total_amount, status, payment_mode, source, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid,
        bookingNumber,
        quote.propertyId,
        params.guestId,
        quote.packageId,
        quote.packageName,
        quote.visitDate,
        quote.adults,
        quote.children,
        JSON.stringify(quote.lines),
        quote.subtotal,
        quote.feesTotal,
        quote.total,
        quote.paymentMode === 'on_arrival' ? 'pay_on_arrival' : 'pending_payment',
        quote.paymentMode,
        str(params.source || 'portal_signup', 30),
        params.notes ? str(params.notes, 500) : null,
      ],
    );
    return (await this.getBookingByUuid(uuid))!;
  }

  static async getBookingByUuid(uuid: string): Promise<DayUseBooking | null> {
    await this.ready();
    const rows = await AppDataSource.query(`${BOOKING_SELECT} WHERE b.uuid = ? LIMIT 1`, [uuid]);
    return rows?.[0] ? mapBooking(rows[0]) : null;
  }

  private static async getRawBooking(where: { id?: number; uuid?: string }) {
    const rows = where.id
      ? await AppDataSource.query(`SELECT * FROM day_use_bookings WHERE id = ? LIMIT 1`, [where.id])
      : await AppDataSource.query(`SELECT * FROM day_use_bookings WHERE uuid = ? LIMIT 1`, [where.uuid]);
    return rows?.[0] ?? null;
  }

  static async listBookings(filters: {
    propertyId?: number | null;
    guestId?: number | null;
    status?: string | null;
    from?: string | null;
    limit?: number;
  }): Promise<DayUseBooking[]> {
    await this.ready();
    const where: string[] = ['1 = 1'];
    const params: unknown[] = [];
    if (filters.propertyId) {
      where.push('b.property_id = ?');
      params.push(filters.propertyId);
    }
    if (filters.guestId) {
      where.push('b.guest_id = ?');
      params.push(filters.guestId);
    }
    if (filters.status && ['pending_payment', 'paid', 'pay_on_arrival', 'cancelled'].includes(filters.status)) {
      where.push('b.status = ?');
      params.push(filters.status);
    }
    if (filters.from && parseIsoDate(filters.from)) {
      where.push('b.visit_date >= ?');
      params.push(filters.from);
    }
    const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 200);
    const rows = await AppDataSource.query(
      `${BOOKING_SELECT} WHERE ${where.join(' AND ')} ORDER BY b.visit_date DESC, b.created_at DESC LIMIT ${limit}`,
      params,
    );
    return rows.map(mapBooking);
  }

  static async getStats(propertyId: number) {
    await this.ready();
    const today = saoPauloNow().date;
    const [row] = await AppDataSource.query(
      `SELECT
         SUM(CASE WHEN status <> 'cancelled' AND visit_date >= ? THEN 1 ELSE 0 END) AS upcoming,
         SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END) AS pending_payment,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN total_amount ELSE 0 END), 0) AS paid_total
       FROM day_use_bookings WHERE property_id = ?`,
      [today, propertyId],
    );
    return {
      upcoming: Number(row?.upcoming) || 0,
      pendingPayment: Number(row?.pending_payment) || 0,
      paidTotal: money(row?.paid_total),
    };
  }

  /**
   * PIX da reserva (Efí dinâmico ou chave estática da Integração de Pagamentos).
   * Reaproveita a cobrança enquanto válida; gera outra se expirou.
   */
  static async getOrCreatePix(uuid: string): Promise<DayUsePix | null> {
    await this.ready();
    const row = await this.getRawBooking({ uuid });
    if (!row) throw new AppError('Reserva de Day Use não encontrada', 404);
    if (row.status !== 'pending_payment') return null;

    const amount = money(row.total_amount);
    const [ageRow] = await AppDataSource.query(
      `SELECT TIMESTAMPDIFF(SECOND, pix_created_at, NOW()) AS age FROM day_use_bookings WHERE id = ?`,
      [row.id],
    );
    const ageSeconds = ageRow?.age != null ? Number(ageRow.age) : null;
    const stillValid = row.pix_br_code && (row.pix_provider === 'static' || (ageSeconds != null && ageSeconds < PIX_TTL_SECONDS - 300));
    if (stillValid) {
      return {
        provider: row.pix_provider,
        txid: row.pix_txid,
        brCode: row.pix_br_code,
        qrCodeDataUrl: await QRCode.toDataURL(row.pix_br_code, { width: 320, margin: 2, errorCorrectionLevel: 'M' }),
        amount,
        expiresAt:
          row.pix_provider === 'efi' && ageSeconds != null
            ? new Date(Date.now() + (PIX_TTL_SECONDS - ageSeconds) * 1000).toISOString()
            : null,
      };
    }

    const [guest] = await AppDataSource.query(
      `SELECT first_name, last_name, document_type, document_number FROM guests WHERE id = ? LIMIT 1`,
      [row.guest_id],
    );
    const [property] = await AppDataSource.query(`SELECT name, city FROM properties WHERE id = ? LIMIT 1`, [row.property_id]);
    const guestName = [guest?.first_name, guest?.last_name].filter(Boolean).join(' ').trim();
    const cpf = guest?.document_type === 'cpf' ? String(guest.document_number || '').replace(/\D/g, '') : '';
    const [visitRow] = await AppDataSource.query(`SELECT DATE_FORMAT(visit_date, '%d/%m/%Y') AS d FROM day_use_bookings WHERE id = ?`, [row.id]);
    const description = `Day Use ${row.booking_number} · ${visitRow?.d || ''} · ${guestName}`.slice(0, 140);

    let provider: 'efi' | 'static' = 'static';
    let txid: string | null = null;
    let brCode = '';
    let efiError: Error | null = null;

    if (await PaymentService.isPixImmediateAvailable()) {
      try {
        const charge = await PaymentService.createPixImmediateCharge({
          amount,
          description,
          pagador: cpf.length === 11 && guestName ? { nome: guestName, cpf } : undefined,
          infoAdicionais: [
            { nome: 'Day Use', valor: String(row.booking_number).slice(0, 120) },
            { nome: 'Pacote', valor: String(row.package_name).slice(0, 120) },
            { nome: 'Data', valor: String(visitRow?.d || '').slice(0, 120) },
          ],
          expirationSeconds: PIX_TTL_SECONDS,
        });
        provider = 'efi';
        txid = charge.txid;
        brCode = charge.brCode;
      } catch (error) {
        efiError = error instanceof Error ? error : new Error(String(error));
        logger.warn('[DayUseService] Efí indisponível; tentando PIX estático.', { message: efiError.message });
      }
    }

    if (!brCode) {
      const pixKey = await ActivePaymentGatewayService.resolveStaticPixKey();
      if (!pixKey) {
        throw new AppError(
          efiError?.message || 'PIX indisponível: ative a Integração de Pagamentos com PIX em Cadastros.',
          503,
          { code: 'PIX_UNAVAILABLE' },
        );
      }
      const staticPix = createStaticPix({
        merchantName: sanitizeMerchant(property?.name, 25, 'Hotel'),
        merchantCity: sanitizeMerchant(property?.city, 15, 'Brasil').toUpperCase(),
        pixKey,
        infoAdicional: `Day Use ${row.booking_number}`.slice(0, 40),
        transactionAmount: amount,
      });
      if (hasError(staticPix)) {
        const errs = (staticPix as { errors?: string[] }).errors;
        throw new AppError(Array.isArray(errs) && errs.length ? errs.join('; ') : 'Erro ao gerar PIX', 400);
      }
      provider = 'static';
      brCode = staticPix.toBRCode();
    }

    await AppDataSource.query(
      `UPDATE day_use_bookings SET pix_provider = ?, pix_txid = ?, pix_br_code = ?, pix_created_at = NOW() WHERE id = ?`,
      [provider, txid, brCode, row.id],
    );

    return {
      provider,
      txid,
      brCode,
      qrCodeDataUrl: await QRCode.toDataURL(brCode, { width: 320, margin: 2, errorCorrectionLevel: 'M' }),
      amount,
      expiresAt: provider === 'efi' ? new Date(Date.now() + PIX_TTL_SECONDS * 1000).toISOString() : null,
    };
  }

  /** Consulta a Efí e marca como paga quando a cobrança foi concluída. */
  static async refreshPayment(uuid: string): Promise<DayUseBooking | null> {
    await this.ready();
    const row = await this.getRawBooking({ uuid });
    if (!row) return null;
    if (row.status === 'pending_payment' && row.pix_provider === 'efi' && row.pix_txid) {
      try {
        const detail = await PaymentService.getPixChargeStatus(String(row.pix_txid));
        if (detail.paid) await this.markPaid(row, null);
      } catch (error) {
        logger.warn('[DayUseService] Falha ao consultar PIX', { message: (error as Error).message });
      }
    }
    return this.getBookingByUuid(uuid);
  }

  static async markPaidById(id: number, userId: number | null): Promise<DayUseBooking> {
    await this.ready();
    const row = await this.getRawBooking({ id });
    if (!row) throw new AppError('Reserva de Day Use não encontrada', 404);
    if (!['pending_payment', 'pay_on_arrival'].includes(row.status)) {
      throw new AppError('Essa reserva de Day Use não está aguardando pagamento', 400);
    }
    await this.markPaid(row, userId);
    return (await this.getBookingByUuid(row.uuid))!;
  }

  static async cancelById(id: number, userId: number | null, reason?: string | null): Promise<DayUseBooking> {
    await this.ready();
    const row = await this.getRawBooking({ id });
    if (!row) throw new AppError('Reserva de Day Use não encontrada', 404);
    if (row.status === 'cancelled') throw new AppError('Reserva de Day Use já cancelada', 400);
    const note = [row.notes, reason ? `Cancelado: ${str(reason, 200)}` : 'Cancelado pela equipe'].filter(Boolean).join(' | ');
    await AppDataSource.query(
      `UPDATE day_use_bookings SET status = 'cancelled', cancelled_at = NOW(), confirmed_by = COALESCE(?, confirmed_by), notes = ?
        WHERE id = ?`,
      [userId, note.slice(0, 500), id],
    );
    return (await this.getBookingByUuid(row.uuid))!;
  }

  private static async markPaid(row: any, userId: number | null): Promise<void> {
    if (!['pending_payment', 'pay_on_arrival'].includes(String(row.status))) return;

    let transactionId: number | null = row.transaction_id ? Number(row.transaction_id) : null;
    if (!transactionId) {
      try {
        const cats = await AppDataSource.query(
          `SELECT id FROM financial_categories
            WHERE deleted_at IS NULL AND type = 'income' AND is_active = 1
            ORDER BY (LOWER(name) LIKE '%day%use%') DESC, sort_order ASC, id ASC LIMIT 1`,
        );
        const financialCategoryId = cats?.[0]?.id ? Number(cats[0].id) : null;
        const pm = await AppDataSource.query(
          `SELECT id FROM payment_methods WHERE is_active = 1 AND (LOWER(type) = 'pix' OR LOWER(code) = 'pix') ORDER BY id ASC LIMIT 1`,
        );
        if (financialCategoryId) {
          const [guest] = await AppDataSource.query(`SELECT first_name, last_name FROM guests WHERE id = ?`, [row.guest_id]);
          const [visitRow] = await AppDataSource.query(
            `SELECT DATE_FORMAT(visit_date, '%d/%m/%Y') AS d FROM day_use_bookings WHERE id = ?`,
            [row.id],
          );
          const repo = AppDataSource.getRepository(Transaction);
          const saved = await repo.save(
            repo.create({
              uuid: randomUUID(),
              transactionNumber: `TX-DU-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
              type: TransactionType.INCOME,
              financialCategoryId,
              description: `Day Use ${row.booking_number} | ${row.package_name} | ${visitRow?.d || ''} | ${[guest?.first_name, guest?.last_name].filter(Boolean).join(' ')}`.slice(0, 255),
              amount: money(row.total_amount),
              currency: 'BRL',
              status: TransactionStatus.COMPLETED,
              paymentMethodId: pm?.[0]?.id ? Number(pm[0].id) : null,
              paymentDate: new Date(),
              dueDate: new Date(),
              propertyId: Number(row.property_id),
              createdBy: userId,
              notes: `Day Use PIX | provider: ${row.pix_provider || '-'} | txid: ${row.pix_txid || '-'}${userId ? ' | confirmado manualmente' : ''}`,
            }),
          );
          transactionId = saved.id;
        }
      } catch (error) {
        logger.error('[DayUseService] Falha ao lançar receita do Day Use', { message: (error as Error).message });
      }
    }

    await AppDataSource.query(
      `UPDATE day_use_bookings
          SET status = 'paid', paid_at = NOW(), transaction_id = COALESCE(?, transaction_id), confirmed_by = ?
        WHERE id = ? AND status IN ('pending_payment', 'pay_on_arrival')`,
      [transactionId, userId, row.id],
    );
  }
}
