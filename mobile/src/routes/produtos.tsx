import { createFileRoute } from "@tanstack/react-router";
import { ProductsScreen } from "@/components/unistays/products";
export const Route = createFileRoute("/produtos")({
 head: () => ({meta:[{title:"Produtos | Unistays Manager"},{name:"description",content:"Produtos — Gestão de hospedagem inteligente."},{property:"og:title",content:"Produtos | Unistays Manager"},{property:"og:description",content:"Gestão de hospedagem inteligente."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
 component: Page,
});
function Page(){ return <ProductsScreen/>; }
