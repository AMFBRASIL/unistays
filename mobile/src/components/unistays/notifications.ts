import { requestFlow, formatTime, type CheckinRecord, type Review } from './data';
import { orderStatuses, type GuestOrder, type ServiceRequest, type StayMessage } from './guest/guest-data';
import type { ApiConversation } from './live';
export type NotificationKind = 'order'|'request'|'checkin'|'review'|'message';
export interface AppNotification { id:string; audience:'manager'|'guest'; kind:NotificationKind; title:string; text:string; time:string }
interface NotificationInput { orders:GuestOrder[]; requests:ServiceRequest[]; checkins:CheckinRecord[]; reviews:Review[]; messages:StayMessage[]; conversations?:ApiConversation[]; property:string }
export function buildNotifications({orders,requests,checkins,reviews,messages,conversations=[],property}:NotificationInput):AppNotification[] {
 const list:AppNotification[]=[];
 orders.filter(order=>!property||order.property===property).forEach(order=>{
  const status=order.cancelled?'Cancelado':order.paymentState==='pending'?'Aguardando PIX':orderStatuses[order.status]??'Em andamento';
  list.push({id:`manager-order-${order.id}-${status}`,audience:'manager',kind:'order',title:order.cancelled?`Pedido #${order.id} cancelado`:order.status===0?'Novo pedido recebido':`Pedido #${order.id} atualizado`,text:`${order.guest} · ${order.location} · ${status} · ${order.total.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}`,time:order.time});
  if(order.owner==='guest'||order.owner==='visitor')list.push({id:`guest-order-${order.id}-${status}`,audience:'guest',kind:'order',title:order.cancelled?'Seu pedido foi cancelado':order.status===5?'Seu pedido foi entregue':order.status===0?'Pedido recebido':'Atualização do seu pedido',text:`Pedido #${order.id} · ${status} · ${order.location}`,time:order.time});
 });
 requests.filter(request=>!property||request.property===property).forEach(request=>{
  const status=requestFlow[request.status]??'Recebido';
  list.push({id:`manager-request-${request.key??request.id}-${status}`,audience:'manager',kind:'request',title:request.status===0?'Nova solicitação de hóspede':`Solicitação #${request.id} atualizada`,text:`${request.category} · ${request.location} · ${status}`,time:request.time});
  list.push({id:`guest-request-${request.key??request.id}-${status}`,audience:'guest',kind:'request',title:request.status===2?'Solicitação resolvida':'Estamos cuidando da sua solicitação',text:`${request.category} · ${status} · ${request.location}`,time:request.time});
 });
 checkins.forEach(record=>{
  const label=record.type==='check-in'?'Check-in':'Check-out';
  list.push({id:`manager-checkin-${record.id}`,audience:'manager',kind:'checkin',title:`${label} assinado`,text:`${record.guest} · ${record.companions.length} acompanhante(s) · ${record.photoNames.length} foto(s)`,time:record.createdAt});
  list.push({id:`guest-checkin-${record.id}`,audience:'guest',kind:'checkin',title:`${label} concluído`,text:'Seu termo digital foi registrado.',time:record.createdAt});
 });
 reviews.forEach(review=>list.push({id:`manager-review-${review.id}`,audience:'manager',kind:'review',title:'Nova avaliação recebida',text:`${review.guest} · ${review.rating} de 5 estrelas · ${review.category}`,time:review.createdAt}));
 conversations.filter(conversation=>conversation.lastMessage?.sender==='guest').forEach(conversation=>{const message=conversation.lastMessage!;list.push({id:`manager-message-${message.id}`,audience:'manager',kind:'message',title:'Nova mensagem para a recepção',text:`${conversation.name}: ${message.text}`,time:formatTime(message.createdAt)});});
 const latestTeamMessage=messages.filter(message=>message.sender==='team').at(-1);
 if(latestTeamMessage)list.push({id:`guest-message-${latestTeamMessage.id}`,audience:'guest',kind:'message',title:'Nova mensagem da recepção',text:latestTeamMessage.text,time:latestTeamMessage.time});
 return list;
}
