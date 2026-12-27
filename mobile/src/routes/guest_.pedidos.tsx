import { createFileRoute } from '@tanstack/react-router';
import { OrdersScreen } from '@/components/unistays/guest/guest-commerce';
export const Route=createFileRoute('/guest_/pedidos')({head:()=>({meta:[{title:'Acompanhar pedidos — Unistays Guests'},{name:'description',content:'Acompanhar pedidos da sua hospedagem no Ibiunature Aqua.'},{property:'og:title',content:'Acompanhar pedidos — Unistays Guests'},{property:'og:description',content:'Sua hospedagem, do seu jeito.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:OrdersScreen});
