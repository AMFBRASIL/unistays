import { createFileRoute } from '@tanstack/react-router';
import { DailySummary } from '@/components/unistays/manager-tools';
export const Route=createFileRoute('/resumo')({head:()=>({meta:[{title:'Resumo do dia | Unistays Manager'},{name:'description',content:'Chegadas, saídas, unidades prontas e pendências da operação.'},{property:'og:title',content:'Resumo do dia | Unistays Manager'},{property:'og:description',content:'A operação do dia em uma tela.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:DailySummary});
