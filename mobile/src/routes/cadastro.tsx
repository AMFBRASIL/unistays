import { createFileRoute } from '@tanstack/react-router';
import { RegistrationScreen } from '@/components/unistays/registration';
export const Route=createFileRoute('/cadastro')({
 head:()=>({meta:[{title:'Cadastro do hóspede | Unistays'},{name:'description',content:'Cadastro do hóspede Unistays em seis etapas: estadia ou Day Use, dados, documentos e contrato.'},{property:'og:title',content:'Cadastro do hóspede | Unistays'},{property:'og:description',content:'Estadia, dados, contato, documentos e assinatura do contrato.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:RegistrationScreen,
});
