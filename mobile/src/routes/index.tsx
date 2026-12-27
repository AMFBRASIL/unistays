import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/unistays/dashboard";
export const Route = createFileRoute("/")({
 head: () => ({ meta: [{title:"Início | Unistays Manager"},{name:"description",content:"Sua hospedagem em um só lugar: reservas, ocupação e operações."},{property:"og:title",content:"Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}] }),
 component: Dashboard,
});
