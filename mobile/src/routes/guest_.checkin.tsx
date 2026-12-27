import { createFileRoute } from '@tanstack/react-router';
import { CheckInScreen } from '@/components/unistays/checkin';
export const Route=createFileRoute('/guest_/checkin')({
 validateSearch:(s:Record<string,unknown>):{tipo?:string}=>({tipo:typeof s['tipo']==='string'?s['tipo']:'entrada'}),
 head:()=>({meta:[{title:'Check-in digital — Unistays Guests'},{name:'description',content:'Check-in e check-out digital com acompanhantes, fotos e assinatura.'},{property:'og:title',content:'Check-in digital — Unistays Guests'},{property:'og:description',content:'Entrada e saída sem papel, com assinatura digital.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:Page,
});
function Page(){const search=Route.useSearch();const mode=search.tipo==='saida'?'check-out':'check-in';return <CheckInScreen key={mode} context="guest" mode={mode}/>;}
