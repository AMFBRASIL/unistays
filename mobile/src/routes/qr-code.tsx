import { createFileRoute } from '@tanstack/react-router';
import { QrCodeScreen } from '@/components/unistays/manager-tools';
export const Route=createFileRoute('/qr-code')({head:()=>({meta:[{title:'QR Codes | Unistays Manager'},{name:'description',content:'QR Codes para a experiência Guest, serviços e pedidos do bar.'},{property:'og:title',content:'QR Codes | Unistays Manager'},{property:'og:description',content:'O acesso certo para cada serviço.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:QrCodeScreen});
