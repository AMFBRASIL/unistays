import { createFileRoute } from "@tanstack/react-router";
import { Units } from "@/components/unistays/more";
export const Route = createFileRoute("/unidades")({
 
 head: () => ({meta:[{title:"Unidades | Unistays Manager"},{name:"description",content:"Unidades — Gestão de hospedagem inteligente."},{property:"og:title",content:"Unidades | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Units/>; }
