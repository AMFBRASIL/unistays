import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { AppDataSource } from '@/config/database';
import { env } from '@/config/env';
import { Guest } from '@/entities/Guest.entity';
import { AppError } from '@/middlewares/error.middleware';
import { AuthRequest } from '@/middlewares/auth.middleware';
import { GuestAuthRequest } from '@/middlewares/guestAuth.middleware';
import { StorageService } from '@/services/StorageService';
import { ensureGuestPortalRegistrationSchema } from '@/services/guestPortal/ensureGuestPortalRegistrationSchema';
import {
  DayUseService,
  type DayUsePix,
  type DayUseQuote,
  type DayUseQuoteInput,
} from '@/services/dayUse/DayUseService';
import {
  buildContractSnapshot,
  parseContractSnapshot,
  renderSignedContractPage,
  sendRegistrationEmails,
} from '@/services/guestPortal/GuestRegistrationContractService';
import { AQUA_CONTRACT_VERSION, getAquaContract } from '@/templates/ibiunatureAquaContract';
import { logger } from '@/utils/logger';

type UploadedFiles = Partial<Record<'documentFront' | 'documentBack' | 'selfie' | 'signature', Express.Multer.File[]>>;

const GENDERS = ['male', 'female', 'other', 'prefer_not_to_say'];
const TRAVEL_PURPOSES = ['leisure', 'business', 'family', 'event', 'health', 'other'];
const UF = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB',
  'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

const str = (value: unknown, max = 255): string => String(value ?? '').trim().slice(0, max);
const digits = (value: unknown): string => String(value ?? '').replace(/\D/g, '');
const orNull = (value: string): string | null => (value ? value : null);

export function isValidCpf(value: string): boolean {
  const cpf = digits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

function ageFrom(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const birth = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(birth.getTime()) || birth.getMonth() !== Number(m[2]) - 1) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function cleanupTempFiles(files: UploadedFiles | undefined) {
  if (!files) return;
  for (const list of Object.values(files)) {
    for (const file of list || []) {
      try {
        if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {
        /* temp file already moved/removed */
      }
    }
  }
}

interface ParsedRegistration {
  guest: Partial<Guest>;
  password: string | null;
  rgNumber: string | null;
  rgIssuer: string | null;
  rgState: string | null;
  travelPurpose: string | null;
  propertyId: number | null;
  stayType: StayType | null;
}

type StayType = 'apartment' | 'day_use';
const STAY_TYPES: StayType[] = ['apartment', 'day_use'];

function parseBody(body: Record<string, unknown>, opts: { requirePassword: boolean }): ParsedRegistration {
  const errors: string[] = [];

  const firstName = str(body.firstName, 120);
  const lastName = str(body.lastName, 120);
  const email = str(body.email, 255).toLowerCase();
  const phone = digits(body.phone).slice(0, 20);
  const whatsapp = digits(body.whatsapp).slice(0, 20) || phone;
  const birthDate = str(body.birthDate, 10);
  const gender = str(body.gender, 30);
  const nationality = str(body.nationality, 100) || 'Brasil';
  const isBrazilian = nationality.toLowerCase() === 'brasil' || nationality.toLowerCase() === 'brasileira';
  const documentType = isBrazilian ? 'cpf' : 'passport';
  const documentNumber = isBrazilian ? digits(body.documentNumber) : str(body.documentNumber, 50).toUpperCase();
  const occupation = str(body.occupation, 100);
  const zipCode = digits(body.zipCode).slice(0, 20) || str(body.zipCode, 20);
  const address = str(body.address, 500);
  const addressNumber = str(body.addressNumber, 20);
  const addressComplement = str(body.addressComplement, 100);
  const addressNeighborhood = str(body.addressNeighborhood, 100);
  const city = str(body.city, 100);
  const state = str(body.state, 50).toUpperCase();
  const country = str(body.country, 100) || (isBrazilian ? 'Brasil' : '');
  const emergencyContactName = str(body.emergencyContactName, 255);
  const emergencyContactPhone = digits(body.emergencyContactPhone).slice(0, 20);
  const emergencyContactRelation = str(body.emergencyContactRelation, 50);
  const rgNumber = str(body.rgNumber, 30);
  const rgIssuer = str(body.rgIssuer, 30).toUpperCase();
  const rgState = str(body.rgState, 2).toUpperCase();
  const travelPurpose = str(body.travelPurpose, 40);
  const password = String(body.password ?? '');
  const propertyId = Number(body.propertyId) || null;
  const stayTypeRaw = str(body.stayType, 20);
  const stayType = STAY_TYPES.includes(stayTypeRaw as StayType) ? (stayTypeRaw as StayType) : null;
  if (opts.requirePassword && !stayType) errors.push('Escolha entre Locação de apartamento ou Day Use');
  if (stayType === 'day_use' && !propertyId) errors.push('Empreendimento do Day Use não informado');

  if (firstName.length < 2) errors.push('Informe seu nome');
  if (lastName.length < 2) errors.push('Informe seu sobrenome');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.push('E-mail inválido');
  if (phone.length < 10) errors.push('Celular inválido (DDD + número)');
  const age = ageFrom(birthDate);
  if (age === null || age > 120) errors.push('Data de nascimento inválida');
  else if (age < 18) errors.push('O cadastro deve ser feito por um responsável maior de 18 anos');
  if (gender && !GENDERS.includes(gender)) errors.push('Gênero inválido');
  if (isBrazilian) {
    if (!isValidCpf(documentNumber)) errors.push('CPF inválido');
    if (rgState && !UF.has(rgState)) errors.push('UF do RG inválida');
  } else if (documentNumber.length < 5) {
    errors.push('Número do passaporte inválido');
  }
  if (!city) errors.push('Informe a cidade');
  if (isBrazilian && (!addressNumber || !state || (!address && digits(zipCode).length !== 8))) {
    errors.push('Endereço incompleto (CEP, número, cidade e UF)');
  }
  if (emergencyContactPhone && emergencyContactPhone.length < 10) {
    errors.push('Telefone do contato de emergência inválido (DDD + número)');
  }
  if (travelPurpose && !TRAVEL_PURPOSES.includes(travelPurpose)) errors.push('Motivo da viagem inválido');
  if (opts.requirePassword) {
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      errors.push('A senha deve ter ao menos 8 caracteres, com letras e números');
    }
  }
  const consent = String(body.acceptTerms ?? '').toLowerCase();
  if (consent !== 'true' && consent !== '1') {
    errors.push('É necessário aceitar o uso dos dados para hospedagem (LGPD)');
  }

  if (errors.length) {
    throw new AppError(errors[0], 400, { errors });
  }

  const marketing = ['true', '1'].includes(String(body.marketingConsent ?? '').toLowerCase());

  return {
    guest: {
      type: 'physical',
      firstName,
      lastName,
      email,
      phone,
      whatsapp,
      birthDate: birthDate as unknown as Date,
      gender: orNull(gender),
      nationality: isBrazilian ? 'Brasil' : nationality,
      documentType,
      documentNumber,
      occupation: orNull(occupation),
      zipCode: orNull(zipCode),
      address: orNull(address),
      addressNumber: orNull(addressNumber),
      addressComplement: orNull(addressComplement),
      addressNeighborhood: orNull(addressNeighborhood),
      city,
      state: orNull(state),
      country: orNull(country),
      emergencyContactName: orNull(emergencyContactName),
      emergencyContactPhone: orNull(emergencyContactPhone),
      emergencyContactRelation: orNull(emergencyContactRelation),
      marketingConsent: marketing,
      marketingEmail: marketing,
      marketingSms: false,
      marketingWhatsapp: marketing,
    },
    password: opts.requirePassword ? password : password || null,
    rgNumber: isBrazilian ? orNull(rgNumber) : null,
    rgIssuer: isBrazilian ? orNull(rgIssuer) : null,
    rgState: isBrazilian ? orNull(rgState) : null,
    travelPurpose: orNull(travelPurpose),
    propertyId,
    stayType,
  };
}

function parseDayUseSelection(body: Record<string, unknown>): DayUseQuoteInput {
  let feeIds: number[] = [];
  try {
    const raw = typeof body.dayUseFeeIds === 'string' ? JSON.parse(body.dayUseFeeIds) : body.dayUseFeeIds;
    if (Array.isArray(raw)) feeIds = raw.map(Number).filter(Boolean);
  } catch {
    feeIds = [];
  }
  return {
    packageId: Number(body.dayUsePackageId),
    visitDate: str(body.dayUseDate, 10),
    adults: Number(body.dayUseAdults),
    children: Number(body.dayUseChildren ?? 0),
    feeIds,
  };
}

async function findGuestByEmail(email: string, excludeId?: number) {
  const qb = AppDataSource.getRepository(Guest)
    .createQueryBuilder('g')
    .addSelect('g.password')
    .where('LOWER(g.email) = :email', { email });
  if (excludeId) qb.andWhere('g.id <> :excludeId', { excludeId });
  return qb.getOne();
}

async function findGuestByDocument(documentNumber: string, excludeId?: number) {
  const qb = AppDataSource.getRepository(Guest)
    .createQueryBuilder('g')
    .addSelect('g.password')
    .where(
      "REPLACE(REPLACE(REPLACE(REPLACE(UPPER(g.document_number), '.', ''), '-', ''), ' ', ''), '/', '') = :doc",
      { doc: documentNumber },
    );
  if (excludeId) qb.andWhere('g.id <> :excludeId', { excludeId });
  return qb.getOne();
}

async function uploadDocuments(req: Request, files: UploadedFiles, folder: string) {
  const front = files.documentFront?.[0];
  const back = files.documentBack?.[0];
  const selfie = files.selfie?.[0];
  const [frontRes, backRes, selfieRes] = await Promise.all([
    front ? StorageService.uploadFile(front, req, `${folder}/documento`) : null,
    back ? StorageService.uploadFile(back, req, `${folder}/documento`) : null,
    selfie ? StorageService.uploadFile(selfie, req, `${folder}/selfie`) : null,
  ]);
  return {
    documentFrontUrl: frontRes?.fullUrl ?? null,
    documentBackUrl: backRes?.fullUrl ?? null,
    selfieUrl: selfieRes?.fullUrl ?? null,
  };
}

interface SignedContract {
  version: string;
  signerName: string;
  signatureUrl: string;
  snapshotJson: string;
  hash: string;
}

/** Valida o aceite do contrato vigente e exige o traço da assinatura (PNG gerado no celular). */
function assertContractAccepted(body: Record<string, unknown>, files: UploadedFiles) {
  if (str(body.contractVersion, 40) !== AQUA_CONTRACT_VERSION) {
    throw new AppError('O contrato foi atualizado. Recarregue a página e assine novamente.', 409, {
      code: 'CONTRACT_OUTDATED',
    });
  }
  if (!['true', '1'].includes(String(body.contractAccepted ?? '').toLowerCase())) {
    throw new AppError('É necessário ler e aceitar o contrato', 400);
  }
  const signature = files.signature?.[0];
  if (!signature || signature.mimetype !== 'image/png') throw new AppError('Assine o contrato no campo de assinatura', 400);
  return signature;
}

async function signContract(
  req: Request,
  parsed: ParsedRegistration,
  signature: Express.Multer.File,
  folder: string,
): Promise<SignedContract> {
  const bytes = signature.path && fs.existsSync(signature.path) ? fs.readFileSync(signature.path) : signature.buffer ?? null;
  const uploaded = await StorageService.uploadFile(signature, req, `${folder}/assinatura`);
  const signerName = `${parsed.guest.firstName} ${parsed.guest.lastName}`.trim();
  const { json, hash } = buildContractSnapshot({
    stayType: parsed.stayType,
    signer: {
      name: signerName,
      email: String(parsed.guest.email),
      phone: String(parsed.guest.phone || ''),
      documentType: String(parsed.guest.documentType),
      documentNumber: String(parsed.guest.documentNumber),
    },
    ip: String(req.ip || '').replace(/^::ffff:/, '').slice(0, 64) || null,
    userAgent: str(req.get('user-agent'), 255) || null,
    signatureBytes: bytes,
  });
  return { version: AQUA_CONTRACT_VERSION, signerName, signatureUrl: uploaded.fullUrl, snapshotJson: json, hash };
}

function queueRegistrationEmails(guestId: number, dayUseBookingId: number | null) {
  setImmediate(() => {
    void sendRegistrationEmails(guestId, dayUseBookingId);
  });
}

function serializeGuest(guest: Guest) {
  const { password: _password, ...rest } = guest as Guest & { password?: string | null };
  return {
    ...rest,
    name: `${guest.firstName || ''} ${guest.lastName || ''}`.trim(),
    totalSpent: guest.totalSpent ? Number(guest.totalSpent) : 0,
    marketingConsent: Boolean(guest.marketingConsent),
    marketingEmail: Boolean(guest.marketingEmail),
    marketingSms: Boolean(guest.marketingSms),
    marketingWhatsapp: Boolean(guest.marketingWhatsapp),
    reservationId: null,
  };
}

function mapRegistrationRow(row: any) {
  if (!row) return null;
  return {
    id: Number(row.id),
    guestId: Number(row.guest_id),
    propertyId: row.property_id != null ? Number(row.property_id) : null,
    rgNumber: row.rg_number,
    rgIssuer: row.rg_issuer,
    rgState: row.rg_state,
    documentFrontUrl: row.document_front_url,
    documentBackUrl: row.document_back_url,
    selfieUrl: row.selfie_url,
    travelPurpose: row.travel_purpose,
    stayType: (row.stay_type ?? null) as StayType | null,
    status: row.status as 'pending_review' | 'approved' | 'rejected',
    reviewNotes: row.review_notes,
    reviewedBy: row.reviewed_by != null ? Number(row.reviewed_by) : null,
    reviewedByName: row.reviewed_by_name ?? null,
    reviewedAt: row.reviewed_at,
    consentAt: row.consent_at,
    contract: row.contract_signed_at
      ? {
          version: row.contract_version ?? null,
          signedAt: row.contract_signed_at,
          signerName: row.contract_signer_name ?? null,
          signatureUrl: row.contract_signature_url ?? null,
          emailsSentAt: row.emails_sent_at ?? null,
          emailError: row.email_error ?? null,
        }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function upsertRegistration(
  guestId: number,
  parsed: ParsedRegistration,
  docs: { documentFrontUrl: string | null; documentBackUrl: string | null; selfieUrl: string | null },
  req: Request,
  contract: SignedContract,
) {
  await AppDataSource.query(
    `INSERT INTO guest_portal_registrations
       (guest_id, property_id, rg_number, rg_issuer, rg_state, document_front_url, document_back_url, selfie_url,
        travel_purpose, stay_type, status, consent_at, ip, user_agent,
        contract_version, contract_signed_at, contract_signer_name, contract_signature_url, contract_snapshot, contract_hash,
        emails_sent_at, email_error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', UTC_TIMESTAMP(), ?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?, ?, NULL, NULL)
     ON DUPLICATE KEY UPDATE
       contract_version = VALUES(contract_version),
       contract_signed_at = VALUES(contract_signed_at),
       contract_signer_name = VALUES(contract_signer_name),
       contract_signature_url = VALUES(contract_signature_url),
       contract_snapshot = VALUES(contract_snapshot),
       contract_hash = VALUES(contract_hash),
       emails_sent_at = NULL,
       email_error = NULL,
       property_id = COALESCE(VALUES(property_id), property_id),
       stay_type = COALESCE(VALUES(stay_type), stay_type),
       rg_number = VALUES(rg_number),
       rg_issuer = VALUES(rg_issuer),
       rg_state = VALUES(rg_state),
       document_front_url = COALESCE(VALUES(document_front_url), document_front_url),
       document_back_url = COALESCE(VALUES(document_back_url), document_back_url),
       selfie_url = COALESCE(VALUES(selfie_url), selfie_url),
       travel_purpose = VALUES(travel_purpose),
       status = 'pending_review',
       review_notes = NULL,
       reviewed_by = NULL,
       reviewed_at = NULL,
       consent_at = UTC_TIMESTAMP(),
       ip = VALUES(ip),
       user_agent = VALUES(user_agent)`,
    [
      guestId,
      parsed.propertyId,
      parsed.rgNumber,
      parsed.rgIssuer,
      parsed.rgState,
      docs.documentFrontUrl,
      docs.documentBackUrl,
      docs.selfieUrl,
      parsed.travelPurpose,
      parsed.stayType,
      String(req.ip || '').slice(0, 64) || null,
      str(req.get('user-agent'), 255) || null,
      contract.version,
      contract.signerName,
      contract.signatureUrl,
      contract.snapshotJson,
      contract.hash,
    ],
  );
}

async function getRegistrationByGuest(guestId: number) {
  const rows = await AppDataSource.query(
    `SELECT r.*, u.name AS reviewed_by_name
       FROM guest_portal_registrations r
       LEFT JOIN users u ON u.id = r.reviewed_by
      WHERE r.guest_id = ? LIMIT 1`,
    [guestId],
  );
  return mapRegistrationRow(rows?.[0]);
}

/** Cria a reserva de Day Use já cotada e tenta gerar o PIX; falha no PIX não desfaz o cadastro (dá para pagar pelo portal). */
async function createDayUseForGuest(guestId: number, quote: DayUseQuote) {
  const booking = await DayUseService.createBooking({ guestId, quote, source: 'portal_signup' });
  let pix: DayUsePix | null = null;
  let pixError: string | null = null;
  if (booking.status === 'pending_payment') {
    try {
      pix = await DayUseService.getOrCreatePix(booking.uuid);
    } catch (error) {
      pixError = error instanceof Error ? error.message : 'Não foi possível gerar o PIX agora';
      logger.warn('[GuestPortalRegistration] PIX do Day Use não gerado', { bookingId: booking.id, message: pixError });
    }
  }
  return { booking, pix, pixError };
}

const EXISTING_ACCOUNT_HINT =
  'Encontramos um cadastro com estes dados de uma hospedagem anterior. Para sua segurança, entre pela opção "Criar senha" (enviamos um link ao seu e-mail) ou pelo código da reserva, e depois complete o cadastro.';

export class GuestPortalRegistrationController {
  /** POST /guests/public/register — cadastro completo pelo celular (multipart). */
  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const files = (req.files || {}) as UploadedFiles;
    try {
      await ensureGuestPortalRegistrationSchema();
      await DayUseService.ready();
      const parsed = parseBody(req.body || {}, { requirePassword: true });

      if (!files.documentFront?.[0]) throw new AppError('Envie a foto da frente do documento', 400);
      if (!files.selfie?.[0]) throw new AppError('Envie a selfie', 400);
      const signature = assertContractAccepted(req.body || {}, files);

      const dayUseQuote =
        parsed.stayType === 'day_use'
          ? await DayUseService.quote(Number(parsed.propertyId), parseDayUseSelection(req.body || {}))
          : null;

      const email = String(parsed.guest.email);
      const document = String(parsed.guest.documentNumber);
      const [byEmail, byDoc] = await Promise.all([findGuestByEmail(email), findGuestByDocument(document)]);

      if (byEmail?.password) {
        throw new AppError('Já existe uma conta com este e-mail. Entre com sua senha ou use "Esqueci a senha".', 409, {
          code: 'EMAIL_HAS_ACCOUNT',
        });
      }
      if (byDoc?.password) {
        throw new AppError(
          `Este ${parsed.guest.documentType === 'cpf' ? 'CPF' : 'documento'} já possui conta no portal. Entre com o e-mail cadastrado.`,
          409,
          { code: 'DOCUMENT_HAS_ACCOUNT' },
        );
      }
      if (byEmail || byDoc) {
        throw new AppError(EXISTING_ACCOUNT_HINT, 409, { code: 'EXISTING_GUEST' });
      }

      const folder = `guest-registration/${randomUUID()}`;
      const docs = await uploadDocuments(req, files, folder);
      const contract = await signContract(req, parsed, signature, folder);
      const passwordHash = await bcrypt.hash(String(parsed.password), 10);

      const saved = await AppDataSource.transaction(async (manager) => {
        const repo = manager.getRepository(Guest);
        const guest = repo.create({
          ...parsed.guest,
          avatar: docs.selfieUrl,
          password: passwordHash,
          memberSince: new Date(),
          tags: ['cadastro-portal'],
          notes: 'Cadastro realizado pelo próprio hóspede no portal (aguardando conferência dos documentos).',
        });
        return repo.save(guest);
      });

      await upsertRegistration(saved.id, parsed, docs, req, contract);

      const dayUse = dayUseQuote ? await createDayUseForGuest(saved.id, dayUseQuote) : null;
      queueRegistrationEmails(saved.id, dayUse?.booking.id ?? null);

      const token = jwt.sign({ guestId: saved.id, type: 'guest' }, env.JWT_SECRET, { expiresIn: '30d' });
      res.status(201).json({
        success: true,
        data: {
          token,
          guest: serializeGuest(saved),
          registration: await getRegistrationByGuest(saved.id),
          dayUse,
        },
        message: 'Cadastro realizado com sucesso',
      });
    } catch (error) {
      cleanupTempFiles(files);
      next(error);
    }
  };

  /** GET /guests/me/registration */
  getMine = async (req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.guestId) throw new AppError('Não autenticado', 401);
      await ensureGuestPortalRegistrationSchema();
      const [row] = await AppDataSource.query(
        `SELECT DATE_FORMAT(birth_date, '%Y-%m-%d') AS birthDate FROM guests WHERE id = ? LIMIT 1`,
        [req.guestId],
      );
      res.json({
        success: true,
        data: { registration: await getRegistrationByGuest(req.guestId), birthDate: row?.birthDate ?? null },
      });
    } catch (error) {
      next(error);
    }
  };

  /** POST /guests/me/registration — hóspede já logado completa/atualiza o cadastro e envia documentos. */
  completeMine = async (req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const files = (req.files || {}) as UploadedFiles;
    try {
      if (!req.guestId) throw new AppError('Não autenticado', 401);
      await ensureGuestPortalRegistrationSchema();
      await DayUseService.ready();
      const parsed = parseBody(req.body || {}, { requirePassword: false });
      if (parsed.password && (parsed.password.length < 8 || !/[A-Za-z]/.test(parsed.password) || !/\d/.test(parsed.password))) {
        throw new AppError('A senha deve ter ao menos 8 caracteres, com letras e números', 400);
      }

      const current = await getRegistrationByGuest(req.guestId);
      if (!files.documentFront?.[0] && !current?.documentFrontUrl) {
        throw new AppError('Envie a foto da frente do documento', 400);
      }
      if (!files.selfie?.[0] && !current?.selfieUrl) throw new AppError('Envie a selfie', 400);
      const signature = assertContractAccepted(req.body || {}, files);

      const wantsDayUse = parsed.stayType === 'day_use' && Number(req.body?.dayUsePackageId) > 0;
      const dayUseQuote = wantsDayUse
        ? await DayUseService.quote(Number(parsed.propertyId), parseDayUseSelection(req.body || {}))
        : null;

      const [byEmail, byDoc] = await Promise.all([
        findGuestByEmail(String(parsed.guest.email), req.guestId),
        findGuestByDocument(String(parsed.guest.documentNumber), req.guestId),
      ]);
      if (byEmail?.password) throw new AppError('Este e-mail já pertence a outra conta do portal', 409);
      if (byDoc?.password) throw new AppError('Este documento já pertence a outra conta do portal', 409);

      const folder = `guest-registration/${randomUUID()}`;
      const docs = await uploadDocuments(req, files, folder);
      const contract = await signContract(req, parsed, signature, folder);
      const repo = AppDataSource.getRepository(Guest);
      const guest = await repo.findOneOrFail({ where: { id: req.guestId } });
      const tags = Array.isArray(guest.tags) ? guest.tags : [];
      Object.assign(guest, parsed.guest, {
        avatar: docs.selfieUrl || guest.avatar,
        tags: tags.includes('cadastro-portal') ? tags : [...tags, 'cadastro-portal'],
      });
      if (parsed.password) {
        (guest as Guest & { password: string | null }).password = await bcrypt.hash(parsed.password, 10);
      }
      const saved = await repo.save(guest);
      await upsertRegistration(saved.id, parsed, docs, req, contract);
      const dayUse = dayUseQuote ? await createDayUseForGuest(saved.id, dayUseQuote) : null;
      queueRegistrationEmails(saved.id, dayUse?.booking.id ?? null);

      res.json({
        success: true,
        data: { guest: serializeGuest(saved), registration: await getRegistrationByGuest(saved.id), dayUse },
        message: 'Cadastro atualizado',
      });
    } catch (error) {
      cleanupTempFiles(files);
      next(error);
    }
  };

  /** GET /guests/portal-registrations?status=pending_review&search= (staff) */
  list = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await ensureGuestPortalRegistrationSchema();
      const status = str(req.query.status, 20);
      const search = str(req.query.search, 100);
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
      const where: string[] = ['g.deleted_at IS NULL'];
      const params: unknown[] = [];
      if (['pending_review', 'approved', 'rejected'].includes(status)) {
        where.push('r.status = ?');
        params.push(status);
      }
      if (search) {
        where.push("(CONCAT_WS(' ', g.first_name, g.last_name) LIKE ? OR g.email LIKE ? OR g.document_number LIKE ? OR g.phone LIKE ?)");
        const like = `%${search}%`;
        params.push(like, like, `%${digits(search) || search}%`, `%${digits(search) || search}%`);
      }
      const rows = await AppDataSource.query(
        `SELECT r.*, g.first_name, g.last_name, g.email, g.phone, g.document_type, g.document_number, g.city, g.state,
                u.name AS reviewed_by_name
           FROM guest_portal_registrations r
           JOIN guests g ON g.id = r.guest_id
           LEFT JOIN users u ON u.id = r.reviewed_by
          WHERE ${where.join(' AND ')}
          ORDER BY (r.status = 'pending_review') DESC, r.created_at DESC
          LIMIT ${limit}`,
        params,
      );
      const [{ pending }] = await AppDataSource.query(
        `SELECT COUNT(*) AS pending FROM guest_portal_registrations r JOIN guests g ON g.id = r.guest_id
          WHERE r.status = 'pending_review' AND g.deleted_at IS NULL`,
      );
      res.json({
        success: true,
        data: {
          pending: Number(pending) || 0,
          items: rows.map((row: any) => ({
            ...mapRegistrationRow(row),
            guest: {
              id: Number(row.guest_id),
              name: `${row.first_name || ''} ${row.last_name || ''}`.trim(),
              email: row.email,
              phone: row.phone,
              documentType: row.document_type,
              documentNumber: row.document_number,
              city: row.city,
              state: row.state,
            },
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /** GET /guests/:id/portal-registration (staff) */
  getForGuest = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await ensureGuestPortalRegistrationSchema();
      const guestId = Number(req.params.id);
      if (!guestId) throw new AppError('Hóspede inválido', 400);
      res.json({ success: true, data: { registration: await getRegistrationByGuest(guestId) } });
    } catch (error) {
      next(error);
    }
  };

  /** PATCH /guests/:id/portal-registration { status, reviewNotes } (staff) */
  review = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await ensureGuestPortalRegistrationSchema();
      const guestId = Number(req.params.id);
      const status = str(req.body?.status, 20);
      const reviewNotes = str(req.body?.reviewNotes, 500);
      if (!guestId) throw new AppError('Hóspede inválido', 400);
      if (!['pending_review', 'approved', 'rejected'].includes(status)) throw new AppError('Status inválido', 400);
      if (status === 'rejected' && !reviewNotes) throw new AppError('Informe o motivo da recusa', 400);

      const result = await AppDataSource.query(
        `UPDATE guest_portal_registrations
            SET status = ?, review_notes = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()
          WHERE guest_id = ?`,
        [status, reviewNotes || null, req.userId ?? null, guestId],
      );
      if (!result?.affectedRows) throw new AppError('Cadastro pelo portal não encontrado', 404);

      res.json({ success: true, data: { registration: await getRegistrationByGuest(guestId) } });
    } catch (error) {
      next(error);
    }
  };

  /** GET /guests/public/registration-contract?stayType=apartment|day_use — texto vigente para leitura e assinatura. */
  publicContract = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const stayType = str(req.query.stayType, 20) === 'day_use' ? 'day_use' : 'apartment';
      res.json({ success: true, data: getAquaContract(stayType) });
    } catch (error) {
      next(error);
    }
  };

  /** GET /guests/me/registration/contract — contrato assinado pelo próprio hóspede (HTML imprimível). */
  myContract = async (req: GuestAuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.guestId) throw new AppError('Não autenticado', 401);
      res.json({ success: true, data: await signedContractPayload(req.guestId) });
    } catch (error) {
      next(error);
    }
  };

  /** GET /guests/:id/portal-registration/contract (staff) */
  contractForGuest = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const guestId = Number(req.params.id);
      if (!guestId) throw new AppError('Hóspede inválido', 400);
      res.json({ success: true, data: await signedContractPayload(guestId) });
    } catch (error) {
      next(error);
    }
  };

  /** POST /guests/:id/portal-registration/resend-emails (staff) — reenvia a cópia ao hóspede e ao e-mail interno. */
  resendEmails = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await ensureGuestPortalRegistrationSchema();
      const guestId = Number(req.params.id);
      if (!guestId) throw new AppError('Hóspede inválido', 400);
      const current = await getRegistrationByGuest(guestId);
      if (!current?.contract) throw new AppError('Este cadastro não tem contrato assinado', 404);
      const result = await sendRegistrationEmails(guestId);
      if (!result.sentTo.length) {
        throw new AppError(`Não foi possível enviar os e-mails: ${result.errors[0] || 'erro desconhecido'}`, 502);
      }
      res.json({
        success: true,
        data: { ...result, registration: await getRegistrationByGuest(guestId) },
        message: result.errors.length ? 'E-mails enviados parcialmente' : 'E-mails reenviados',
      });
    } catch (error) {
      next(error);
    }
  };
}

async function signedContractPayload(guestId: number) {
  await ensureGuestPortalRegistrationSchema();
  const [row] = await AppDataSource.query(
    `SELECT contract_snapshot, contract_signature_url, contract_hash FROM guest_portal_registrations WHERE guest_id = ? LIMIT 1`,
    [guestId],
  );
  const snapshot = parseContractSnapshot(row?.contract_snapshot);
  if (!snapshot) throw new AppError('Contrato assinado não encontrado', 404);
  return {
    title: snapshot.contract.title,
    signedAt: snapshot.signedAt,
    html: renderSignedContractPage(snapshot, row.contract_signature_url ?? null, row.contract_hash ?? null),
  };
}
