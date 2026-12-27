import { createFileRoute } from '@tanstack/react-router';
import { NotificationsScreen } from '@/components/unistays/guest/guest-information';
export const Route=createFileRoute('/guest_/notificacoes')({head:()=>({meta:[{title:'Notificações — Unistays Guests'},{name:'description',content:'Notificações no Ibiunature Aqua.'},{property:'og:title',content:'Notificações — Unistays Guests'},{property:'og:description',content:'Sua hospedagem, do seu jeito.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:NotificationsScreen});
