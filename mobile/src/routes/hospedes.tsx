import { createFileRoute } from "@tanstack/react-router";
import { Guests } from "@/components/unistays/more";
export const Route = createFileRoute("/hospedes")({
 
 head: () => ({meta:[{title:"Hóspedes | Unistays Manager"},{name:"description",content:"Hóspedes — Gestão de hospedagem inteligente."},{property:"og:title",content:"Hóspedes | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Guests/>; }
