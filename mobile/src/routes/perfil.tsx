import { createFileRoute } from "@tanstack/react-router";
import { Profile } from "@/components/unistays/more";
export const Route = createFileRoute("/perfil")({
 
 head: () => ({meta:[{title:"Meu perfil | Unistays Manager"},{name:"description",content:"Meu perfil — Gestão de hospedagem inteligente."},{property:"og:title",content:"Meu perfil | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Profile/>; }
