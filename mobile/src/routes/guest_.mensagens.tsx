import { createFileRoute } from '@tanstack/react-router';
import { MessagesScreen } from '@/components/unistays/guest/guest-information';
export const Route=createFileRoute('/guest_/mensagens')({head:()=>({meta:[{title:'Atendimento — Unistays Guests'},{name:'description',content:'Atendimento no Ibiunature Aqua.'},{property:'og:title',content:'Atendimento — Unistays Guests'},{property:'og:description',content:'Sua hospedagem, do seu jeito.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:MessagesScreen});
