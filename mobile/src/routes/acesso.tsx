import { createFileRoute } from '@tanstack/react-router';
import { AccessScreen } from '@/components/unistays/unified';
export const Route=createFileRoute('/acesso')({
 head:()=>({meta:[{title:'Entrar | Unistays'},{name:'description',content:'Entrada Unistays para equipe, hóspedes, convidados e cadastro.'},{property:'og:title',content:'Entrar | Unistays'},{property:'og:description',content:'Entre com sua conta, explore como convidado ou faça seu cadastro.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:AccessScreen,
});