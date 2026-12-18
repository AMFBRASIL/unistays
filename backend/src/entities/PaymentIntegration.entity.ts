import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, BeforeInsert, Index } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

/** Provedores de gateway de pagamento (Efí, Cielo, etc.) */
@Entity('payment_integrations')
export class PaymentIntegration {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 36, unique: true })
  uuid: string;

  /** efi | cielo | stripe | custom | other */
  @Index()
  @Column({ type: 'varchar', length: 50 })
  provider: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive: boolean;

  /** Homologação (sandbox) quando true */
  @Column({ type: 'boolean', default: true })
  sandbox: boolean;

  @Column({ name: 'client_id', type: 'varchar', length: 512, nullable: true })
  clientId: string | null;

  @Column({ name: 'client_secret', type: 'varchar', length: 512, nullable: true })
  clientSecret: string | null;

  /** Chave PIX cadastrada no PSP */
  @Column({ name: 'pix_key', type: 'varchar', length: 255, nullable: true })
  pixKey: string | null;

  /** Caminho relativo do .p12 (ex.: certificates/efi_xxx.p12) */
  @Column({ name: 'certificate_path', type: 'varchar', length: 512, nullable: true })
  certificatePath: string | null;

  @Column({ name: 'certificate_password', type: 'varchar', length: 255, nullable: true })
  certificatePassword: string | null;

  @Column({ name: 'charge_expiration_seconds', type: 'int', default: 3600 })
  chargeExpirationSeconds: number;

  /** Campos extras por provedor */
  @Column({ type: 'json', nullable: true })
  config: Record<string, unknown> | null;

  /**
   * Tipos de forma de pagamento habilitados nesta integração (ex.: ["pix","credit"]).
   * A lista possível vem das capacidades do provedor (ActivePaymentGatewayService).
   */
  @Column({ name: 'enabled_method_types', type: 'json', nullable: true })
  enabledMethodTypes: string[] | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @BeforeInsert()
  generateUuid() {
    if (!this.uuid) {
      this.uuid = uuidv4();
    }
  }
}
