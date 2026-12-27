import { createFileRoute } from '@tanstack/react-router';
import { LeisureScreen } from '@/components/unistays/guest/guest-information';
export const Route=createFileRoute('/guest_/lazer')({head:()=>({meta:[{title:'Estrutura e atividades — Unistays Guests'},{name:'description',content:'Estrutura e atividades no Ibiunature Aqua.'},{property:'og:title',content:'Estrutura e atividades — Unistays Guests'},{property:'og:description',content:'Sua hospedagem, do seu jeito.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:LeisureScreen});
