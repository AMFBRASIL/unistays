import { createFileRoute } from "@tanstack/react-router";
import { More } from "@/components/unistays/more";
export const Route = createFileRoute("/mais")({
 
 head: () => ({meta:[{title:"Mais | Unistays Manager"},{name:"description",content:"Mais — Gestão de hospedagem inteligente."},{property:"og:title",content:"Mais | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <More/>; }
