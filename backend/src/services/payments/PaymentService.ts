import { AppError } from '@/middlewares/error.middleware';
import { EfiPaymentService } from './EfiPaymentService';
import type { CreatePixImmediateInput, PixChargeStatusResult, PixImmediateChargeResult } from './types';

/**
 * Fachada de pagamentos da plataforma. Qualquer módulo (web check-in, reservas, PDV, etc.)
 * deve usar esta classe para não acoplar diretamente a um PSP.
 *
 * Hoje: **Efí (Gerencianet)** para PIX imediato (banco `payment_integrations` ou `.env`).
 */
export class PaymentService {
  /** Há pelo menos um gateway PIX configurado e habilitado. */
  static async isPixImmediateAvailable(): Promise<boolean> {
    return EfiPaymentService.isConfigured();
  }

  /**
   * Cria cobrança PIX imediata (QR dinâmico / copia e cola).
   * @throws AppError 503 se nenhum gateway estiver disponível
   */
  static async createPixImmediateCharge(
    input: CreatePixImmediateInput
  ): Promise<PixImmediateChargeResult> {
    if (await EfiPaymentService.isConfigured()) {
      return EfiPaymentService.createPixImmediateCharge(input);
    }
    throw new AppError(
      'Nenhum provedor de pagamento PIX está configurado. Cadastre Efí em Integração de Pagamentos ou defina EFI_GN_* no .env.',
      503
    );
  }

  static async getPixChargeStatus(txid: string): Promise<PixChargeStatusResult> {
    if (await EfiPaymentService.isConfigured()) {
      return EfiPaymentService.getPixChargeStatus(txid);
    }
    throw new AppError('Consulta de PIX indisponível: Efí não configurada.', 503);
  }
}
