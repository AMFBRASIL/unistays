import { createFileRoute } from "@tanstack/react-router";
import { Reservations } from "@/components/unistays/reservations";
export const Route = createFileRoute("/reservas")({
 validateSearch: (s: Record<string,unknown>): { filter?:string; q?:string } => ({filter:typeof s["filter"] === "string" ? s["filter"] : "Todas",q:typeof s["q"] === "string" ? s["q"] : ""}),
 head: () => ({meta:[{title:"Reservas | Unistays Manager"},{name:"description",content:"Reservas — Gestão de hospedagem inteligente."},{property:"og:title",content:"Reservas | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ const s=Route.useSearch();const navigate=Route.useNavigate();return <Reservations filter={s.filter ?? "Todas"} q={s.q ?? ""} onFilter={(q,filter)=>void navigate({to:".",search:{q,filter}})}/>; }
