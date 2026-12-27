import { createFileRoute } from "@tanstack/react-router";
import { ReservationDetail } from "@/components/unistays/reservations";
export const Route = createFileRoute("/reserva/$id")({head:()=>({meta:[{title:"Detalhes da reserva | Unistays Manager"},{name:"description",content:"Informações e atendimento da sua reserva."},{property:"og:title",content:"Reserva | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),component:Page});
function Page(){const {id}=Route.useParams();return <ReservationDetail id={id}/>;}
