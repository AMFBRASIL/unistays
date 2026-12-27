import { createFileRoute } from "@tanstack/react-router";
import { Housekeeping } from "@/components/unistays/operations";
export const Route = createFileRoute("/limpeza")({
 validateSearch: (s: Record<string,unknown>): { filter?:string; q?:string } => ({filter:typeof s["filter"] === "string" ? s["filter"] : "Hoje",q:typeof s["q"] === "string" ? s["q"] : ""}),
 head: () => ({meta:[{title:"Limpeza / Governança | Unistays Manager"},{name:"description",content:"Limpeza / Governança — Gestão de hospedagem inteligente."},{property:"og:title",content:"Limpeza / Governança | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ const s=Route.useSearch();const navigate=Route.useNavigate();return <Housekeeping filter={s.filter ?? "Hoje"} onFilter={(filter)=>void navigate({to:".",search:{filter}})}/>; }
