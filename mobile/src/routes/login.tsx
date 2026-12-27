import { createFileRoute } from "@tanstack/react-router";
import { AccessScreen } from "@/components/unistays/unified";
export const Route = createFileRoute("/login")({
 
 head: () => ({meta:[{title:"Entrar | Unistays"},{name:"description",content:"Login único para equipe e hóspedes Unistays."},{property:"og:title",content:"Entrar | Unistays"},{property:"og:description",content:"Entre com sua conta ou explore como convidado."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <AccessScreen initialLogin/>; }
