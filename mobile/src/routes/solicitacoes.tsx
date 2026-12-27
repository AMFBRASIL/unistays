import { createFileRoute } from "@tanstack/react-router";
import { Tickets } from "@/components/unistays/operations";
export const Route = createFileRoute("/solicitacoes")({
 validateSearch: (s: Record<string,unknown>): { filter?:string; q?:string } => ({filter:typeof s["filter"] === "string" ? s["filter"] : "Todos",q:typeof s["q"] === "string" ? s["q"] : ""}),
 head: () => ({meta:[{title:"Solicitações | Unistays Manager"},{name:"description",content:"Solicitações — Gestão de hospedagem inteligente."},{property:"og:title",content:"Solicitações | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ const s=Route.useSearch();const navigate=Route.useNavigate();return <Tickets filter={s.filter ?? "Todos"} onFilter={(filter)=>void navigate({to:".",search:{filter}})} kind="requests"/>; }
