import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/unistays/more";
export const Route = createFileRoute("/configuracoes")({
 
 head: () => ({meta:[{title:"Configurações | Unistays Manager"},{name:"description",content:"Configurações — Gestão de hospedagem inteligente."},{property:"og:title",content:"Configurações | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <SettingsPage/>; }
