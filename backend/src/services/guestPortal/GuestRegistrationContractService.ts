import { createHash } from 'crypto';
import { AppDataSource } from '@/config/database';
import { EmailService } from '@/services/EmailService';
import { DayUseService, type DayUseBooking } from '@/services/dayUse/DayUseService';
import {
  AQUA_CONTRACT_COPY_EMAIL,
  getAquaContract,
  type AquaContract,
  type AquaStayType,
} from '@/templates/ibiunatureAquaContract';
import { logger } from '@/utils/logger';

export interface ContractSigner {
  name: string;
  email: string;
  phone: string;
  documentType: string;
  documentNumber: string;
}

export interface ContractSnapshot {
  contract: AquaContract;
  stayType: AquaStayType;
  signer: ContractSigner;
  signedAt: string;
  ip: string | null;
  userAgent: string | null;
  signatureSha256: string | null;
}

export function buildContractSnapshot(params: {
  stayType: AquaStayType | null;
  signer: ContractSigner;
  ip: string | null;
  userAgent: string | null;
  signatureBytes: Buffer | null;
}) {
  const stayType: AquaStayType = params.stayType === 'day_use' ? 'day_use' : 'apartment';
  const snapshot: ContractSnapshot = {
    contract: getAquaContract(stayType),
    stayType,
    signer: params.signer,
    signedAt: new Date().toISOString(),
    ip: params.ip,
    userAgent: params.userAgent,
    signatureSha256: params.signatureBytes ? createHash('sha256').update(params.signatureBytes).digest('hex') : null,
  };
  const json = JSON.stringify(snapshot);
  return { snapshot, json, hash: createHash('sha256').update(json).digest('hex') };
}

export function parseContractSnapshot(raw: unknown): ContractSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed?.contract?.clauses ? (parsed as ContractSnapshot) : null;
  } catch {
    return null;
  }
}

// ───────────────────────── Renderização ─────────────────────────

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatDateTimeBr(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const formatIsoDate = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

const formatCpf = (value: string) => {
  const d = value.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : value;
};

const formatPhone = (value: string | null | undefined) => {
  const d = String(value || '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return String(value || '');
};

const GENDER_LABEL: Record<string, string> = {
  male: 'Masculino',
  female: 'Feminino',
  other: 'Outro',
  prefer_not_to_say: 'Prefere não informar',
};

const TRAVEL_PURPOSE_LABEL: Record<string, string> = {
  leisure: 'Lazer',
  business: 'Trabalho',
  family: 'Família',
  event: 'Evento',
  health: 'Saúde',
  other: 'Outro',
};

const DAY_USE_STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Aguardando pagamento (PIX)',
  pay_on_arrival: 'Pagamento na chegada',
  paid: 'Pago',
  cancelled: 'Cancelado',
};

function signerDocument(signer: ContractSigner) {
  return signer.documentType === 'cpf'
    ? `CPF ${formatCpf(signer.documentNumber)}`
    : `Documento ${signer.documentNumber}`;
}

/** Corpo do contrato assinado (cláusulas + bloco de assinatura), em HTML com estilos inline para e-mail e impressão. */
export function renderSignedContractHtml(snapshot: ContractSnapshot, signatureUrl: string | null): string {
  const { contract, signer } = snapshot;
  const rules = contract.keyRules.map((rule) => `<li style="margin:0 0 4px">${esc(rule)}</li>`).join('');
  const clauses = contract.clauses
    .map(
      (clause) => `
        <h3 style="margin:16px 0 4px;font-size:14px;color:#0f172a">${esc(clause.title)}</h3>
        <p style="margin:0;font-size:13px;line-height:1.55;color:#334155;text-align:justify">${esc(clause.body)}</p>`,
    )
    .join('');
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a">
      <h2 style="margin:0 0 4px;font-size:18px">${esc(contract.title)}</h2>
      <p style="margin:0 0 12px;font-size:12px;color:#64748b">${esc(contract.subtitle)} · Versão ${esc(contract.version)}</p>
      <div style="border:1px solid #fecaca;background:#fef2f2;border-radius:8px;padding:10px 12px;margin:0 0 12px;font-size:13px;color:#991b1b;line-height:1.5">
        <strong>${esc(contract.parentsNotice)}</strong>
      </div>
      <p style="margin:0 0 6px;font-size:13px;font-weight:bold">Regras principais</p>
      <ul style="margin:0 0 8px;padding-left:18px;font-size:13px;color:#334155;line-height:1.45">${rules}</ul>
      ${clauses}
      <div style="margin:18px 0 0;border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#f8fafc">
        <p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:#334155"><em>${esc(contract.declaration)}</em></p>
        ${
          signatureUrl
            ? `<img src="${esc(signatureUrl)}" alt="Assinatura" width="320" style="display:block;max-width:100%;height:auto;background:#fff;border-bottom:1px solid #94a3b8;margin:0 0 6px" />`
            : ''
        }
        <p style="margin:0;font-size:13px;font-weight:bold">${esc(signer.name)}</p>
        <p style="margin:2px 0 0;font-size:12px;color:#475569">${esc(signerDocument(signer))} · ${esc(signer.email)} · ${esc(formatPhone(signer.phone))}</p>
        <p style="margin:2px 0 0;font-size:12px;color:#475569">Assinado digitalmente em ${esc(formatDateTimeBr(snapshot.signedAt))} (horário de Brasília)${
          snapshot.ip ? ` · IP ${esc(snapshot.ip)}` : ''
        }</p>
        <p style="margin:8px 0 0;font-size:11px;color:#94a3b8">LOCADOR: ${esc(contract.locador.nome)} · CNPJ ${esc(contract.locador.documento)} · ${esc(contract.locador.email)}</p>
      </div>
    </div>`;
}

/** Página completa (sem scripts) para exibir em iframe sandbox e imprimir o contrato assinado. */
export function renderSignedContractPage(snapshot: ContractSnapshot, signatureUrl: string | null, hash: string | null) {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(snapshot.contract.title)} — ${esc(snapshot.signer.name)}</title>
<style>body{margin:0;background:#fff}</style></head>
<body><div style="max-width:780px;margin:0 auto;padding:20px">
${renderSignedContractHtml(snapshot, signatureUrl)}
${hash ? `<p style="margin:12px 0 0;font:11px monospace;color:#94a3b8;word-break:break-all">Hash do documento (SHA-256): ${esc(hash)}</p>` : ''}
</div></body></html>`;
}

interface GuestRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  whatsapp: string | null;
  birth_date_str: string | null;
  gender: string | null;
  nationality: string | null;
  document_type: string | null;
  document_number: string | null;
  occupation: string | null;
  zip_code: string | null;
  address: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relation: string | null;
  marketing_consent: number | null;
}

function dataSection(title: string, rows: [string, string | null | undefined][], opts: { links?: boolean } = {}) {
  const body = rows
    .filter(([, value]) => value)
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:6px 10px 6px 0;font-size:13px;color:#64748b;vertical-align:top;white-space:nowrap">${esc(label)}</td>
          <td style="padding:6px 0;font-size:13px;color:#0f172a;font-weight:bold">${
            opts.links ? `<a href="${esc(value)}" style="color:#0f766e">Abrir arquivo</a>` : esc(value)
          }</td>
        </tr>`,
    )
    .join('');
  if (!body) return '';
  return `
    <h3 style="margin:20px 0 6px;font-size:15px;color:#0f766e">${esc(title)}</h3>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${body}</table>`;
}

function renderDayUse(booking: DayUseBooking) {
  const lines = booking.lines
    .map(
      (line) => `
        <tr>
          <td style="padding:4px 0;font-size:13px;color:#334155">${esc(line.label)}${line.detail ? ` <span style="color:#94a3b8">· ${esc(line.detail)}</span>` : ''}</td>
          <td style="padding:4px 0;font-size:13px;color:#0f172a;text-align:right;white-space:nowrap">${esc(brl(line.amount))}</td>
        </tr>`,
    )
    .join('');
  return `
    <h3 style="margin:20px 0 6px;font-size:15px;color:#0f766e">Day Use</h3>
    <div style="border:1px solid #fde68a;background:#fffbeb;border-radius:8px;padding:10px 12px">
      <p style="margin:0 0 6px;font-size:13px;color:#92400e"><strong>${esc(booking.packageName)}</strong> · ${esc(formatIsoDate(booking.visitDate))} · ${booking.adults} adulto(s)${booking.children ? `, ${booking.children} criança(s)` : ''}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${lines}
        <tr><td style="padding:6px 0 0;font-size:14px;font-weight:bold">Total</td><td style="padding:6px 0 0;font-size:14px;font-weight:bold;text-align:right">${esc(brl(booking.total))}</td></tr>
      </table>
      <p style="margin:6px 0 0;font-size:12px;color:#92400e">Reserva ${esc(booking.bookingNumber)} · ${esc(DAY_USE_STATUS_LABEL[booking.status] || booking.status)}</p>
    </div>`;
}

function renderEmail(params: {
  audience: 'guest' | 'company';
  guest: GuestRow;
  registration: Record<string, any>;
  dayUse: DayUseBooking | null;
  snapshot: ContractSnapshot;
}) {
  const { audience, guest, registration, dayUse, snapshot } = params;
  const name = `${guest.first_name || ''} ${guest.last_name || ''}`.trim();
  const isCpf = guest.document_type === 'cpf';
  const stayLabel = snapshot.stayType === 'day_use' ? 'Day Use' : 'Locação de apartamento';
  const address = [
    [guest.address, guest.address_number].filter(Boolean).join(', '),
    guest.address_complement,
    guest.address_neighborhood,
    [guest.city, guest.state].filter(Boolean).join('/'),
    guest.zip_code ? `CEP ${String(guest.zip_code).replace(/^(\d{5})(\d{3})$/, '$1-$2')}` : null,
    guest.country && guest.country !== 'Brasil' ? guest.country : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const rg = [registration.rg_number, registration.rg_issuer, registration.rg_state].filter(Boolean).join(' ');

  const intro =
    audience === 'guest'
      ? `<p style="margin:0 0 8px;font-size:15px">Olá, <strong>${esc(guest.first_name)}</strong>!</p>
         <p style="margin:0;font-size:14px;line-height:1.55;color:#334155">Recebemos o seu cadastro no <strong>IBIUNATURE AQUA RESORT</strong>. Abaixo está a cópia dos dados informados e do ${esc(snapshot.contract.title.split(' — ')[0].toLowerCase())} que você assinou digitalmente. Guarde este e-mail.</p>
         <p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:#64748b">Nossa equipe vai conferir seus documentos. Se algum dado estiver errado, responda este e-mail ou atualize pelo portal do hóspede.</p>`
      : `<p style="margin:0;font-size:14px;line-height:1.55;color:#334155">Novo cadastro pelo portal do hóspede — <strong>${esc(name)}</strong> (${esc(stayLabel)}). Contrato assinado em ${esc(formatDateTimeBr(snapshot.signedAt))}.</p>`;

  const documents =
    audience === 'company'
      ? dataSection(
          'Arquivos enviados',
          [
            ['Documento (frente)', registration.document_front_url],
            ['Documento (verso)', registration.document_back_url],
            ['Selfie', registration.selfie_url],
            ['Assinatura', registration.contract_signature_url],
          ],
          { links: true },
        )
      : '';

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f1f5f9">
  <div style="max-width:680px;margin:0 auto;padding:16px">
    <div style="background:#0f766e;border-radius:12px 12px 0 0;padding:18px 20px;color:#fff;font-family:Arial,Helvetica,sans-serif">
      <p style="margin:0;font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:.85">IBIUNATURE AQUA RESORT</p>
      <p style="margin:4px 0 0;font-size:20px;font-weight:bold">${audience === 'guest' ? 'Seu cadastro e contrato' : 'Cópia do cadastro e contrato'}</p>
    </div>
    <div style="background:#fff;border-radius:0 0 12px 12px;padding:20px;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
      ${intro}
      ${dataSection('Estadia', [
        ['Tipo', stayLabel],
        ['Motivo da viagem', TRAVEL_PURPOSE_LABEL[registration.travel_purpose] || null],
      ])}
      ${dayUse ? renderDayUse(dayUse) : ''}
      ${dataSection('Dados pessoais', [
        ['Nome completo', name],
        ['Nascimento', formatIsoDate(guest.birth_date_str)],
        ['Gênero', GENDER_LABEL[String(guest.gender)] || null],
        ['Nacionalidade', guest.nationality],
        [isCpf ? 'CPF' : 'Passaporte', isCpf ? formatCpf(String(guest.document_number || '')) : guest.document_number],
        ['RG', rg || null],
        ['Profissão', guest.occupation],
      ])}
      ${dataSection('Contato e endereço', [
        ['E-mail', guest.email],
        ['Celular / WhatsApp', formatPhone(guest.phone || guest.whatsapp)],
        ['Endereço', address],
      ])}
      ${dataSection('Contato de emergência', [
        ['Nome', guest.emergency_contact_name],
        ['Telefone', formatPhone(guest.emergency_contact_phone)],
        ['Parentesco', guest.emergency_contact_relation],
      ])}
      ${dataSection('Consentimentos', [
        ['LGPD', `Aceito em ${formatDateTimeBr(registration.consent_at)}`],
        ['Novidades e promoções', guest.marketing_consent ? 'Sim' : 'Não'],
      ])}
      ${documents}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0" />
      ${renderSignedContractHtml(snapshot, registration.contract_signature_url)}
      ${
        audience === 'company' && registration.contract_hash
          ? `<p style="margin:12px 0 0;font:11px monospace;color:#94a3b8;word-break:break-all">SHA-256: ${esc(registration.contract_hash)}</p>`
          : ''
      }
    </div>
    <p style="margin:12px 0 0;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#94a3b8">Ibiúna/SP · Este e-mail foi gerado automaticamente pelo portal do hóspede.</p>
  </div>
</body></html>`;
}

// ───────────────────────── Envio ─────────────────────────

async function loadEmailData(guestId: number) {
  const [guest] = (await AppDataSource.query(
    `SELECT g.*, DATE_FORMAT(g.birth_date, '%Y-%m-%d') AS birth_date_str FROM guests g WHERE g.id = ? LIMIT 1`,
    [guestId],
  )) as GuestRow[];
  const [registration] = await AppDataSource.query(
    `SELECT * FROM guest_portal_registrations WHERE guest_id = ? LIMIT 1`,
    [guestId],
  );
  return { guest, registration };
}

export interface RegistrationEmailResult {
  sentTo: string[];
  errors: string[];
}

/**
 * Envia ao hóspede e à cópia interna os dados completos + contrato assinado.
 * Nunca lança: o resultado fica gravado em emails_sent_at / email_error do cadastro.
 */
export async function sendRegistrationEmails(guestId: number, dayUseBookingId?: number | null): Promise<RegistrationEmailResult> {
  const result: RegistrationEmailResult = { sentTo: [], errors: [] };
  try {
    const { guest, registration } = await loadEmailData(guestId);
    const snapshot = parseContractSnapshot(registration?.contract_snapshot);
    if (!guest || !registration || !snapshot) {
      result.errors.push('Cadastro sem contrato assinado');
      return result;
    }

    let dayUse: DayUseBooking | null = null;
    if (snapshot.stayType === 'day_use') {
      const bookings = await DayUseService.listBookings({ guestId, limit: 10 });
      dayUse = (dayUseBookingId ? bookings.find((b) => b.id === dayUseBookingId) : null) || bookings[0] || null;
    }

    const propertyId = registration.property_id != null ? Number(registration.property_id) : undefined;
    const name = `${guest.first_name || ''} ${guest.last_name || ''}`.trim();
    const stayLabel = snapshot.stayType === 'day_use' ? 'Day Use' : 'Apartamento';
    const messages = [
      {
        to: guest.email,
        subject: 'Seu cadastro e contrato — IBIUNATURE AQUA RESORT',
        html: renderEmail({ audience: 'guest', guest, registration, dayUse, snapshot }),
      },
      {
        to: AQUA_CONTRACT_COPY_EMAIL,
        subject: `Contrato assinado — ${name} (${stayLabel})`,
        html: renderEmail({ audience: 'company', guest, registration, dayUse, snapshot }),
      },
    ].filter((m) => m.to);

    for (const message of messages) {
      try {
        await EmailService.sendEmail(message.to, message.subject, message.html, undefined, propertyId);
        result.sentTo.push(message.to);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        result.errors.push(`${message.to}: ${msg}`);
      }
    }
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : String(error));
  }

  try {
    await AppDataSource.query(
      `UPDATE guest_portal_registrations
          SET emails_sent_at = IF(?, UTC_TIMESTAMP(), emails_sent_at), email_error = ?
        WHERE guest_id = ?`,
      [result.sentTo.length > 0 ? 1 : 0, result.errors.length ? result.errors.join(' | ').slice(0, 500) : null, guestId],
    );
  } catch (error) {
    logger.warn('[GuestRegistrationContract] Falha ao gravar status dos e-mails', { guestId, message: (error as Error).message });
  }
  if (result.errors.length) {
    logger.warn('[GuestRegistrationContract] E-mails do cadastro com falha', { guestId, errors: result.errors });
  }
  return result;
}
