import { createFileRoute } from '@tanstack/react-router';
import { ReviewsManager } from '@/components/unistays/manager-tools';
export const Route=createFileRoute('/avaliacoes')({head:()=>({meta:[{title:'Avaliações | Unistays Manager'},{name:'description',content:'Avaliações e comentários das estadias.'},{property:'og:title',content:'Avaliações | Unistays Manager'},{property:'og:description',content:'Acompanhe a experiência dos hóspedes.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:ReviewsManager});
