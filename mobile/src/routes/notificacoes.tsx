import { createFileRoute } from "@tanstack/react-router";
import { Notifications } from "@/components/unistays/more";
export const Route = createFileRoute("/notificacoes")({
 
 head: () => ({meta:[{title:"Notificações | Unistays Manager"},{name:"description",content:"Notificações — Gestão de hospedagem inteligente."},{property:"og:title",content:"Notificações | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <Notifications/>; }
