import path from 'path';
import fs from 'fs';
import EfiPay from 'sdk-node-apis-efi';
import { AppDataSource } from '@/config/database';
import { env } from '@/config/env';
import { PaymentIntegration } from '@/entities/PaymentIntegration.entity';
import { AppError } from '@/middlewares/error.middleware';
import { logger } from '@/utils/logger';
import { ensurePaymentIntegrationSchema } from './ensurePaymentIntegrationSchema';
import type { CreatePixImmediateInput, PixChargeStatusResult, PixImmediateChargeResult } from './types';

export type EfiResolvedConfig = {
  source: 'db' | 'env';
  sandbox: boolean;
  clientId: string;
  clientSecret: string;
  pixKey: string;
  certificate: string;
  certBase64: boolean;
  chargeExpirationSeconds: number;
};

const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';

/** Extrai texto de erro do SDK Efí (evita HTML/Cloudflare na UI). */
export function humanizeEfiError(err: unknown, sandbox?: boolean): string {
  const chunks: string[] = [];

  const push = (v: unknown) => {
    if (typeof v === 'string' && v.trim()) chunks.push(v.trim());
    else if (v instanceof Error && v.message) chunks.push(v.message);
  };

  push(err);
  if (err && typeof err === 'object') {
    const o = err as Record<string, unknown>;
    push(o.message);
    push(o.nome);
    push(o.error);
    push(o.error_description);
    if (o.response && typeof o.response === 'object') {
      const r = o.response as Record<string, unknown>;
      push(r.statusText);
      push(r.data);
      if (typeof r.data === 'object' && r.data) {
        const d = r.data as Record<string, unknown>;
        push(d.message);
        push(d.nome);
        push(d.error_description);
      }
    }
  }

  const joined = chunks.join(' | ');
  const looksHtml = /<!DOCTYPE|<html[\s>]|<\/html>|Cloudflare|cf-error|cf-wrapper|Attention Required/i.test(
    joined
  );

  if (looksHtml || /unable to access|you have been blocked/i.test(joined)) {
    return sandbox
      ? 'Não foi possível conectar à API Efí (sandbox). A rede ou o Cloudflare bloqueou o acesso. Confira: (1) Client ID/Secret de homologação, (2) certificado .p12 de sandbox, (3) se este servidor consegue acessar a API Efí.'
      : 'Não foi possível conectar à API Efí (produção). A rede ou o Cloudflare bloqueou o acesso. Confira credenciais, certificado de produção e liberação de firewall/IP.';
  }

  const nome =
    err && typeof err === 'object' && typeof (err as { nome?: unknown }).nome === 'string'
      ? String((err as { nome: string }).nome).trim()
      : '';
  const msg =
    err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string'
      ? String((err as { message: string }).message).trim()
      : '';

  let out = nome || msg || (typeof err === 'string' ? err : '') || 'Falha ao comunicar com a Efí.';
  if (/json_invalido/i.test(out) || /json_invalido/i.test(joined)) {
    out =
      'Efí rejeitou o payload PIX (json_invalido). Confira a chave PIX e não envie devedor sem CPF/CNPJ.';
  }
  if (/<[a-z][\s\S]*>/i.test(out)) {
    out = 'Erro na comunicação com a Efí (resposta inválida do servidor). Verifique credenciais e certificado.';
  }
  if (out.length > 240) out = `${out.slice(0, 240)}…`;
  return out;
}

function resolveUploadCertPath(relativeOrAbsolute: string): string {
  const raw = relativeOrAbsolute.trim();
  if (!raw) return '';
  if (path.isAbsolute(raw)) return raw;

  const uploadBase = isVercel
    ? path.join('/tmp', 'uploads')
    : path.isAbsolute(env.UPLOAD_PATH)
      ? env.UPLOAD_PATH
      : path.join(process.cwd(), env.UPLOAD_PATH);

  // Upload API returns "certificates/file.p12"
  if (raw.startsWith('certificates/') || raw.startsWith('certificates\\')) {
    return path.join(uploadBase, raw);
  }

  // Legacy: path relative to backend cwd
  return path.join(process.cwd(), raw);
}

/**
 * Integração **Efí Pay** (antiga Gerencianet) — PIX cobrança imediata.
 * Credenciais: banco (`payment_integrations` provider=efi) com fallback `.env` (EFI_GN_*).
 */
export class EfiPaymentService {
  static async resolveConfig(): Promise<EfiResolvedConfig | null> {
    try {
      if (AppDataSource.isInitialized) {
        await ensurePaymentIntegrationSchema().catch(() => undefined);
        const repo = AppDataSource.getRepository(PaymentIntegration);
        const [row] = await repo.find({
          where: { provider: 'efi', isActive: true },
          order: { updatedAt: 'DESC' },
          take: 1,
        });

        if (row) {
          const clientId = row.clientId?.trim() || '';
          const clientSecret = row.clientSecret?.trim() || '';
          const pixKey = row.pixKey?.trim() || '';
          const certPath = row.certificatePath?.trim() || '';
          if (clientId && clientSecret && pixKey && certPath) {
            const absolute = resolveUploadCertPath(certPath);
            if (!fs.existsSync(absolute)) {
              logger.warn('[EfiPaymentService] Certificado do banco não encontrado no disco', {
                certificatePath: certPath,
                absolute,
              });
            } else {
              return {
                source: 'db',
                sandbox: row.sandbox !== false,
                clientId,
                clientSecret,
                pixKey,
                certificate: absolute,
                certBase64: false,
                chargeExpirationSeconds: Math.min(
                  86400,
                  Math.max(60, row.chargeExpirationSeconds || 3600)
                ),
              };
            }
          }
        }
      }
    } catch (e) {
      logger.warn('[EfiPaymentService] Falha ao ler payment_integrations; usando .env', e);
    }

    return this.resolveEnvConfig();
  }

  private static resolveEnvConfig(): EfiResolvedConfig | null {
    if (!env.EFI_GN_ENABLED) return null;
    const clientId = env.EFI_GN_CLIENT_ID?.trim() || '';
    const clientSecret = env.EFI_GN_CLIENT_SECRET?.trim() || '';
    const pixKey = env.EFI_GN_PIX_KEY?.trim() || '';
    const certPathRaw = env.EFI_GN_CERTIFICATE_PATH?.trim() || '';
    const certB64 = env.EFI_GN_CERTIFICATE_BASE64?.trim() || '';
    if (!clientId || !clientSecret || !pixKey || (!certPathRaw && !certB64)) return null;

    if (certB64) {
      return {
        source: 'env',
        sandbox: env.EFI_GN_SANDBOX,
        clientId,
        clientSecret,
        pixKey,
        certificate: certB64,
        certBase64: true,
        chargeExpirationSeconds: env.EFI_GN_CHARGE_EXPIRATION_SECONDS,
      };
    }

    return {
      source: 'env',
      sandbox: env.EFI_GN_SANDBOX,
      clientId,
      clientSecret,
      pixKey,
      certificate: resolveUploadCertPath(certPathRaw),
      certBase64: false,
      chargeExpirationSeconds: env.EFI_GN_CHARGE_EXPIRATION_SECONDS,
    };
  }

  static async isConfigured(): Promise<boolean> {
    return !!(await this.resolveConfig());
  }

  private static buildClientOptions(cfg: EfiResolvedConfig): ConstructorParameters<typeof EfiPay>[0] {
    return {
      sandbox: cfg.sandbox,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      certificate: cfg.certificate,
      cert_base64: cfg.certBase64,
    };
  }

  /** Monta config a partir de um registro do banco (mesmo inativo). */
  static configFromIntegrationRow(row: PaymentIntegration): EfiResolvedConfig | null {
    const clientId = row.clientId?.trim() || '';
    const clientSecret = row.clientSecret?.trim() || '';
    const pixKey = row.pixKey?.trim() || '';
    const certPath = row.certificatePath?.trim() || '';
    if (!clientId || !clientSecret || !pixKey || !certPath) return null;

    const absolute = resolveUploadCertPath(certPath);
    if (!fs.existsSync(absolute)) {
      logger.warn('[EfiPaymentService] Certificado ausente no teste', { certPath, absolute });
      return null;
    }

    return {
      source: 'db',
      sandbox: row.sandbox !== false,
      clientId,
      clientSecret,
      pixKey,
      certificate: absolute,
      certBase64: false,
      chargeExpirationSeconds: Math.min(86400, Math.max(60, row.chargeExpirationSeconds || 3600)),
    };
  }

  /**
   * Testa autenticação + certificado criando cobrança PIX de R$ 0,01 (expira em 120s).
   */
  static async testConnection(cfg: EfiResolvedConfig): Promise<{
    ok: boolean;
    message: string;
    txid?: string;
    status?: string;
    sandbox?: boolean;
  }> {
    if (!fs.existsSync(cfg.certificate) && !cfg.certBase64) {
      return {
        ok: false,
        message: `Certificado não encontrado em: ${cfg.certificate}`,
        sandbox: cfg.sandbox,
      };
    }

    let efipay: InstanceType<typeof EfiPay>;
    try {
      efipay = new EfiPay(this.buildClientOptions(cfg));
    } catch (e) {
      logger.error('[EfiPaymentService] testConnection instancia', e);
      return {
        ok: false,
        message: `Falha ao carregar o certificado/SDK: ${humanizeEfiError(e, cfg.sandbox)}`,
        sandbox: cfg.sandbox,
      };
    }

    try {
      const res = (await efipay.pixCreateImmediateCharge(
        {},
        {
          calendario: { expiracao: 120 },
          valor: { original: '0.01' },
          chave: cfg.pixKey,
          solicitacaoPagador: 'Teste UniStays — integração Efí',
        }
      )) as Record<string, unknown>;

      const txid = String(res.txid || '');
      const brCode = String(res.pixCopiaECola || res.pix_copia_e_cola || '');
      if (!txid || !brCode) {
        return {
          ok: false,
          message: 'A Efí respondeu sem cobrança válida. Verifique a chave PIX e as permissões do aplicativo na conta Efí.',
          sandbox: cfg.sandbox,
        };
      }

      return {
        ok: true,
        message: cfg.sandbox
          ? 'Conexão OK (sandbox). Cobrança de teste R$ 0,01 criada com sucesso.'
          : 'Conexão OK (produção). Cobrança de teste R$ 0,01 criada com sucesso.',
        txid,
        status: typeof res.status === 'string' ? res.status : undefined,
        sandbox: cfg.sandbox,
      };
    } catch (err: unknown) {
      const message = humanizeEfiError(err, cfg.sandbox);
      logger.error('[EfiPaymentService] testConnection', {
        preview: message.slice(0, 200),
        sandbox: cfg.sandbox,
      });
      return {
        ok: false,
        message,
        sandbox: cfg.sandbox,
      };
    }
  }

  /**
   * Cria cobrança PIX imediata (POST /v2/cob). Retorna BR Code + txid.
   */
  static async createPixImmediateCharge(input: CreatePixImmediateInput): Promise<PixImmediateChargeResult> {
    const cfg = await this.resolveConfig();
    if (!cfg) {
      throw new AppError(
        'Gateway Efí não configurado. Cadastre em Integração de Pagamentos ou defina EFI_GN_* no .env.',
        503
      );
    }

    const amount = Math.round(input.amount * 100) / 100;
    if (amount < 0.01) {
      throw new AppError('Valor mínimo para PIX é R$ 0,01.', 400);
    }

    const original = amount.toFixed(2);
    const expiracao = input.expirationSeconds ?? cfg.chargeExpirationSeconds;
    const chave = cfg.pixKey;

    const body: Record<string, unknown> = {
      calendario: { expiracao },
      valor: { original },
      chave,
      solicitacaoPagador: input.description.slice(0, 140),
    };

    if (input.infoAdicionais?.length) {
      body.infoAdicionais = input.infoAdicionais.slice(0, 10).map((i) => ({
        nome: String(i.nome).slice(0, 50),
        valor: String(i.valor).slice(0, 200),
      }));
    }

    // Efí: árvore `devedor` é opcional; se existir, exige CPF+nome ou CNPJ+nome.
    // Enviar só `nome` (caso /pedir convidado) gera erro `json_invalido`.
    const pag = input.pagador;
    const cnpj = pag?.cnpj ? String(pag.cnpj).replace(/\D/g, '') : '';
    const cpf = pag?.cpf ? String(pag.cpf).replace(/\D/g, '') : '';
    const nomeDevedor = (pag?.nome || 'Pagador').toString().trim().slice(0, 100) || 'Pagador';
    if (cnpj.length === 14) {
      body.devedor = { cnpj, nome: nomeDevedor };
    } else if (cpf.length === 11) {
      body.devedor = { cpf, nome: nomeDevedor };
    }

    let efipay: InstanceType<typeof EfiPay>;
    try {
      efipay = new EfiPay(this.buildClientOptions(cfg));
    } catch (e) {
      logger.error('[EfiPaymentService] Falha ao instanciar SDK', e);
      throw new AppError('Falha ao inicializar cliente Efí (certificado/credenciais).', 500);
    }

    try {
      const res = (await efipay.pixCreateImmediateCharge({}, body)) as Record<string, unknown>;
      const txid = String(res.txid || '');
      const brCode = String(res.pixCopiaECola || res.pix_copia_e_cola || '');
      if (!txid || !brCode) {
        logger.warn('[EfiPaymentService] Resposta sem txid ou pixCopiaECola', res);
        throw new AppError('Resposta inválida da API Efí ao criar cobrança PIX.', 502);
      }
      return {
        provider: 'efi',
        txid,
        brCode,
        status: typeof res.status === 'string' ? res.status : undefined,
        location: typeof res.location === 'string' ? res.location : undefined,
      };
    } catch (err: unknown) {
      if (err instanceof AppError) throw err;
      const message = humanizeEfiError(err, cfg.sandbox);
      logger.error('[EfiPaymentService] pixCreateImmediateCharge', { message });
      throw new AppError(message, 502);
    }
  }

  /**
   * Consulta cobrança PIX por txid (GET /v2/cob/:txid).
   */
  static async getPixChargeStatus(txid: string): Promise<PixChargeStatusResult> {
    const cfg = await this.resolveConfig();
    if (!cfg) {
      throw new AppError(
        'Gateway Efí não configurado. Cadastre em Integração de Pagamentos ou defina EFI_GN_* no .env.',
        503
      );
    }
    const id = String(txid || '').trim();
    if (!id) throw new AppError('txid é obrigatório.', 400);

    let efipay: InstanceType<typeof EfiPay>;
    try {
      efipay = new EfiPay(this.buildClientOptions(cfg));
    } catch (e) {
      logger.error('[EfiPaymentService] Falha ao instanciar SDK (detail)', e);
      throw new AppError('Falha ao inicializar cliente Efí (certificado/credenciais).', 500);
    }

    try {
      const res = (await efipay.pixDetailCharge({ txid: id })) as Record<string, unknown>;
      const status = String(res.status || '').toUpperCase();
      const paid = status === 'CONCLUIDA';
      return { provider: 'efi', txid: id, status: status || 'UNKNOWN', paid };
    } catch (err: unknown) {
      if (err instanceof AppError) throw err;
      const message = humanizeEfiError(err, cfg.sandbox);
      logger.error('[EfiPaymentService] pixDetailCharge', { message });
      throw new AppError(message, 502);
    }
  }

  /** Invalida uma cobrança PIX ainda não paga (PATCH /v2/cob/:txid): o QR Code deixa de aceitar pagamento. */
  static async cancelPixCharge(txid: string): Promise<void> {
    const cfg = await this.resolveConfig();
    if (!cfg) throw new AppError('Gateway Efí não configurado.', 503);
    try {
      const efipay = new EfiPay(this.buildClientOptions(cfg));
      await efipay.pixUpdateCharge({ txid }, { status: 'REMOVIDA_PELO_USUARIO_RECEBEDOR' });
    } catch (err: unknown) {
      const message = humanizeEfiError(err, cfg.sandbox);
      logger.warn('[EfiPaymentService] pixUpdateCharge', { message });
      throw new AppError(message, 502);
    }
  }
}
