import { createFileRoute } from '@tanstack/react-router';
import { CheckInScreen } from '@/components/unistays/checkin';
export const Route=createFileRoute('/checkin')({
 validateSearch:(s:Record<string,unknown>):{reserva?:string;tipo?:string}=>({reserva:typeof s['reserva']==='string'?s['reserva']:'',tipo:typeof s['tipo']==='string'?s['tipo']:'entrada'}),
 head:()=>({meta:[{title:'Check-in digital | Unistays Manager'},{name:'description',content:'Check-in e check-out digital com assinatura, fotos e acompanhantes.'},{property:'og:title',content:'Check-in digital | Unistays Manager'},{property:'og:description',content:'Entrada e saída sem papel para suas reservas.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:Page,
});
function Page(){const search=Route.useSearch();const mode=search.tipo==='saida'?'check-out':'check-in';return <CheckInScreen key={`${search.reserva}-${mode}`} context="manager" reservationId={search.reserva??''} mode={mode}/>;}
