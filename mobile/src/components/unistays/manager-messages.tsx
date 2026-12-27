import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Send, User } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, PropertyPicker, Loading } from './shared';
import { useUnistays } from './store';
import { formatTime } from './data';
import { appApi } from './live';
export function ManagerMessages(){
 const {conversations,propertyId,refresh}=useUnistays();
 const [picked,setPicked]=useState('');
 const [text,setText]=useState('');
 const [sending,setSending]=useState(false);
 const selected=conversations.find(thread=>thread.key===picked)??conversations[0];
 const key=selected?.key??'';
 const thread=useQuery({queryKey:['staff','messages',propertyId??0,key],queryFn:()=>appApi.staffMessages(propertyId??0,key),enabled:!!propertyId&&!!key,refetchInterval:8_000});
 const conversation=thread.data??[];
 const send=async()=>{const trimmed=text.trim();if(!trimmed||!propertyId||!key||sending)return;setSending(true);try{await appApi.staffReply(propertyId,key,trimmed);setText('');await refresh(['staff','messages'],['staff','conversations']);}catch(error){toast.error(error instanceof Error?error.message:'Não foi possível enviar agora.');}finally{setSending(false);}};
 return <><PageHeader title="Atendimento" subtitle="A conversa do hóspede também chega à equipe."/><main className="page-content"><PropertyPicker/><div className="manager-thread-list">{conversations.map(item=><button key={item.key} className={'card manager-thread '+(selected?.key===item.key?'selected':'')} onClick={()=>setPicked(item.key)}><span className="icon-box purple"><User size={19}/></span><div><strong>{item.name}{item.unread>0?` · ${item.unread} nova${item.unread===1?'':'s'}`:''}</strong><p>{item.detail}</p></div><ArrowRight size={16}/></button>)}</div>{!conversations.length?<p className="helper-text">Nenhuma conversa com hóspedes ou visitantes ainda.</p>:<><section className="card manager-conversation"><div className="section-title"><h2>{selected?.name}</h2>{selected?.reservationId&&<Link to="/reserva/$id" params={{id:String(selected.reservationId)}}>Ver reserva <ArrowRight size={13}/></Link>}</div>{thread.isLoading?<Loading/>:conversation.map(message=><div className={'manager-message '+(message.sender==='team'?'team':'')} key={message.id}><p>{message.text}</p><small>{message.sender==='team'?(message.authorName||'Equipe'):selected?.visitor?'Visitante':'Hóspede'} · {formatTime(message.createdAt)}</small></div>)}{!thread.isLoading&&!conversation.length&&<p className="helper-text">Nenhuma mensagem nesta conversa.</p>}</section><form className="manager-reply" onSubmit={event=>{event.preventDefault();void send();}}><input aria-label="Resposta da recepção" placeholder="Escreva uma resposta para o hóspede…" maxLength={2000} value={text} onChange={event=>setText(event.target.value)}/><button className="primary-button" type="submit" disabled={sending||!text.trim()} aria-label="Enviar resposta"><Send size={17}/></button></form></>}</main></>;
}
