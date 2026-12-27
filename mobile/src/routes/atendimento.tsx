import { createFileRoute } from '@tanstack/react-router';
import { ManagerMessages } from '@/components/unistays/manager-messages';
export const Route=createFileRoute('/atendimento')({
 head:()=>({meta:[{title:'Atendimento | Unistays Manager'},{name:'description',content:'Mensagens dos hóspedes e respostas da recepção no Unistays Manager.'},{property:'og:title',content:'Atendimento | Unistays Manager'},{property:'og:description',content:'A conversa do hóspede também chega à equipe.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:ManagerMessages,
});
