import { createFileRoute } from '@tanstack/react-router';
import { StayScreen } from '@/components/unistays/guest/guest-information';
export const Route=createFileRoute('/guest_/hospedagem')({head:()=>({meta:[{title:'Minha hospedagem — Unistays Guests'},{name:'description',content:'Minha hospedagem no Ibiunature Aqua.'},{property:'og:title',content:'Minha hospedagem — Unistays Guests'},{property:'og:description',content:'Sua hospedagem, do seu jeito.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:StayScreen});
