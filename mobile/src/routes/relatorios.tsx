import { createFileRoute } from "@tanstack/react-router";
import { Reports } from "@/components/unistays/more";
export const Route = createFileRoute("/relatorios")({
 validateSearch: (s: Record<string,unknown>): { filter?:string; q?:string } => ({filter:typeof s["filter"] === "string" ? s["filter"] : "",q:typeof s["q"] === "string" ? s["q"] : ""}),
 head: () => ({meta:[{title:"Relatórios | Unistays Manager"},{name:"description",content:"Relatórios — Gestão de hospedagem inteligente."},{property:"og:title",content:"Relatórios | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ const s=Route.useSearch();const navigate=Route.useNavigate();return <Reports filter={s.filter ?? "01 – 27 dez 2026"} onFilter={(filter)=>void navigate({to:".",search:{filter}})}/>; }
