import { createFileRoute } from "@tanstack/react-router";
import { Orders } from "@/components/unistays/operations";
export const Route = createFileRoute("/pedidos")({
 validateSearch: (s: Record<string,unknown>): { filter?:string; q?:string } => ({filter:typeof s["filter"] === "string" ? s["filter"] : "Todos",q:typeof s["q"] === "string" ? s["q"] : ""}),
 head: () => ({meta:[{title:"Pedidos | Unistays Manager"},{name:"description",content:"Pedidos — Gestão de hospedagem inteligente."},{property:"og:title",content:"Pedidos | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ const s=Route.useSearch();const navigate=Route.useNavigate();return <Orders filter={s.filter ?? "Todos"} onFilter={(filter)=>void navigate({to:".",search:{filter}})}/>; }
