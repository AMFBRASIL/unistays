import { createFileRoute } from '@tanstack/react-router';
import { CartScreen } from '@/components/unistays/guest/guest-commerce';
export const Route=createFileRoute('/guest_/carrinho')({head:()=>({meta:[{title:'Seu carrinho — Unistays Guests'},{name:'description',content:'Seu carrinho da sua hospedagem no Ibiunature Aqua.'},{property:'og:title',content:'Seu carrinho — Unistays Guests'},{property:'og:description',content:'Sua hospedagem, do seu jeito.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:CartScreen});
