import { createFileRoute } from "@tanstack/react-router";
import { Properties } from "@/components/unistays/more";
export const Route = createFileRoute("/empreendimentos")({
 
 head: () => ({meta:[{title:"Meus empreendimentos | Unistays Manager"},{name:"description",content:"Meus empreendimentos — Gestão de hospedagem inteligente."},{property:"og:title",content:"Meus empreendimentos | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Properties/>; }
