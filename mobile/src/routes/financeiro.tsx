import { createFileRoute } from "@tanstack/react-router";
import { Finance } from "@/components/unistays/more";
export const Route = createFileRoute("/financeiro")({
 
 head: () => ({meta:[{title:"Financeiro | Unistays Manager"},{name:"description",content:"Financeiro — Gestão de hospedagem inteligente."},{property:"og:title",content:"Financeiro | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Finance/>; }
