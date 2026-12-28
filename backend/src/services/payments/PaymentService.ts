import { AppError } from '@/middlewares/error.middleware';
import { EfiPaymentService } from './EfiPaymentService';
import type { CreatePixImmediateInput, PixChargeStatusResult, PixImmediateChargeResult } from './types';

/**
 * Serviço padrão de pagamentos do sistema.
 * Qualquer módulo (/pedir, web check-in, reservas, PDV) deve usar esta fachada —
 * a integração ativa em Cadastros define os meios disponíveis.
 *
 * Hoje: PIX imediato via **Efí**; PIX estático via chave na integração (ex.: Personalizada).
 */
export class PaymentService {
  /** Opções unificadas da integração ativa (fonte única do sistema). */
  static async getSystemCheckoutOptions() {
    const { ActivePaymentGatewayService } = await import('./ActivePaymentGatewayService');
    return ActivePaymentGatewayService.getPublicPaymentOptions();
  }

  /** Há PIX utilizável (dinâmico Efí ou estático com chave cadastrada). */
  static async isPixAvailable(): Promise<boolean> {
    const options = await this.getSystemCheckoutOptions();
    if (options.pixAvailable) return true;
    // Fallback env legado se nenhuma integração ativa no banco
    if (!options.integrationId) return EfiPaymentService.isConfigured();
    return false;
  }

  /** Há gateway PIX dinâmico (API) na integração ativa. */
  static async isPixImmediateAvailable(): Promise<boolean> {
    const options = await this.getSystemCheckoutOptions();
    if (options.pixMode === 'immediate') return true;
    if (!options.integrationId) return EfiPaymentService.isConfigured();
    return false;
  }

  /**
   * Cria cobrança PIX imediata (QR dinâmico / copia e cola).
   * @throws AppError 503 se nenhum gateway estiver disponível
   */
  static async createPixImmediateCharge(
    input: CreatePixImmediateInput
  ): Promise<PixImmediateChargeResult> {
    if (await this.isPixImmediateAvailable()) {
      return EfiPaymentService.createPixImmediateCharge(input);
    }
    throw new AppError(
      'Nenhum provedor de pagamento PIX dinâmico está ativo. Ative Efí em Cadastros → Integração de Pagamentos e habilite PIX.',
      503
    );
  }

  static async getPixChargeStatus(txid: string): Promise<PixChargeStatusResult> {
    if (await EfiPaymentService.isConfigured()) {
      return EfiPaymentService.getPixChargeStatus(txid);
    }
    throw new AppError('Consulta de PIX indisponível: Efí não configurada.', 503);
  }

  static async cancelPixCharge(txid: string): Promise<void> {
    return EfiPaymentService.cancelPixCharge(txid);
  }
}
