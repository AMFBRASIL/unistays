import { useUnistays } from '../store';
import { useGuest } from './guest-context';

export const WHATSAPP_NUMBER = '5511920069049';
export const WHATSAPP_CONTACT = 'Cristiano';
export const WHATSAPP_DISPLAY = '(11) 92006-9049';

export type WhatsAppTopic =
  | { kind: 'general' }
  | { kind: 'help' }
  | { kind: 'breakfast' }
  | { kind: 'checkout' }
  | { kind: 'reservation' }
  | { kind: 'wifi' }
  | { kind: 'services' }
  | { kind: 'order'; id: string | number }
  | { kind: 'cancel-order'; id: string | number }
  | { kind: 'request'; id: string | number; category?: string };

export const WHATSAPP_QUICK_TOPICS: Array<{ label: string; topic: WhatsAppTopic }> = [
  { label: 'Preciso de ajuda', topic: { kind: 'help' } },
  { label: 'Horário do café', topic: { kind: 'breakfast' } },
  { label: 'Check-out', topic: { kind: 'checkout' } },
  { label: 'Minha reserva', topic: { kind: 'reservation' } },
  { label: 'Wi-Fi', topic: { kind: 'wifi' } },
  { label: 'Serviços e reservas de espaços', topic: { kind: 'services' } },
];

const subject = (topic: WhatsAppTopic): string => {
  switch (topic.kind) {
    case 'help': return 'Preciso de ajuda, por favor.';
    case 'breakfast': return 'Poderia me informar o horário do café da manhã?';
    case 'checkout': return 'Gostaria de informações sobre o meu check-out.';
    case 'reservation': return 'Tenho uma dúvida sobre a minha reserva.';
    case 'wifi': return 'Poderia me passar a rede e a senha do Wi-Fi?';
    case 'services': return 'Gostaria de informações sobre os serviços e as reservas de espaços.';
    case 'order': return `Tenho uma dúvida sobre o meu pedido #${topic.id}.`;
    case 'cancel-order': return `Gostaria de cancelar o meu pedido #${topic.id}. Ainda é possível?`;
    case 'request': return `Gostaria de falar sobre a minha solicitação #${topic.id}${topic.category ? ` (${topic.category})` : ''}.`;
    default: return 'Gostaria de falar com a recepção.';
  }
};

export interface WhatsAppContext {
  name?: string | null;
  unit?: string | null;
  property?: string | null;
  reservationNumber?: string | number | null;
  visitor?: boolean;
}

export function whatsappMessage(ctx: WhatsAppContext, topic: WhatsAppTopic = { kind: 'general' }): string {
  const property = ctx.property?.trim() || 'resort';
  const name = ctx.name?.trim();
  const intro = ctx.visitor
    ? `Olá, ${WHATSAPP_CONTACT}! 👋 ${name ? `Sou ${name} e estou` : 'Estou'} no app do ${property}.`
    : [
        `Olá, ${WHATSAPP_CONTACT}! 👋 Sou ${name || 'hóspede'}`,
        ctx.unit ? `, hóspede da acomodação ${ctx.unit}` : ', hóspede',
        ` no ${property}`,
        ctx.reservationNumber ? ` (reserva #${ctx.reservationNumber})` : '',
        '.',
      ].join('');
  return `${intro}\n\n${subject(topic)}`;
}

export const whatsappUrl = (text: string) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

export function useWhatsApp() {
  const { name, fullName, profile, guestUnit, property, stay } = useUnistays();
  const { customerName } = useGuest();
  const visitor = profile === 'visitor';
  const ctx: WhatsAppContext = {
    name: visitor ? customerName : fullName || name,
    unit: visitor ? null : guestUnit,
    property: stay?.propertyName ?? property,
    reservationNumber: visitor ? null : stay?.reservationNumber ?? null,
    visitor,
  };
  const message = (topic?: WhatsAppTopic) => whatsappMessage(ctx, topic);
  return { message, link: (topic?: WhatsAppTopic) => whatsappUrl(message(topic)), property: ctx.property };
}
