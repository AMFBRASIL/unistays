import { createFileRoute } from "@tanstack/react-router";
import { Operations } from "@/components/unistays/operations";
export const Route = createFileRoute("/operacoes")({
 
 head: () => ({meta:[{title:"Operações | Unistays Manager"},{name:"description",content:"Operações — Gestão de hospedagem inteligente."},{property:"og:title",content:"Operações | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Operations/>; }
