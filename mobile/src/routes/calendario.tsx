import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/components/unistays/reservations";
export const Route = createFileRoute("/calendario")({
 validateSearch: (s: Record<string,unknown>): { month?:string; q?:string } => ({month:typeof s["month"] === "string" ? s["month"] : "",q:typeof s["q"] === "string" ? s["q"] : ""}),
 head: () => ({meta:[{title:"Calendário | Unistays Manager"},{name:"description",content:"Calendário — Gestão de hospedagem inteligente."},{property:"og:title",content:"Calendário | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ const s=Route.useSearch();const navigate=Route.useNavigate();return <CalendarPage month={s.month ?? "2026-12"} onMonth={(month)=>void navigate({to:".",search:{month}})}/>; }
