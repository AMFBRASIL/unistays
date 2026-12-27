import { createFileRoute } from "@tanstack/react-router";
import { Splash } from "@/components/unistays/more";
export const Route = createFileRoute("/splash")({
 
 head: () => ({meta:[{title:"Bem-vindo | Unistays Manager"},{name:"description",content:"Bem-vindo — Gestão de hospedagem inteligente."},{property:"og:title",content:"Bem-vindo | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Splash/>; }
