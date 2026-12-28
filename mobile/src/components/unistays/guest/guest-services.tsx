import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, CheckCircle2, ArrowRight, Minus, Plus, ConciergeBell, Clock, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { PageHeader, HelpCard } from './guest-shell';
import { WhatsAppLink } from './whatsapp-button';
import { serviceIcon, serviceEta, serviceHours } from './service-icons';
import { useGuest } from './guest-context';
import { useUnistays } from '../store';
import { appApi, type ApiGuestService } from '../live';
/** Lista mantida em Cadastros → Serviços do Hóspede. */
function useServices(){
 const {propertyId,profile}=useUnistays();
 const query=useQuery({queryKey:['guest-services',propertyId??0],queryFn:()=>appApi.services(propertyId??0),enabled:!!propertyId,staleTime:30_000,refetchInterval:120_000});
 return {services:(query.data??[]).filter(service=>service.audience==='all'||profile==='guest'),loading:query.isPending,failed:query.isError&&!query.data,retry:()=>void query.refetch(),refetch:query.refetch};
}
export function ServicesScreen(){
 const {request}=useGuest();const {guestUnit}=useUnistays();const {services,loading,failed,retry,refetch}=useServices();
 const places=[guestUnit||'Apartamento','Área da piscina','Restaurante','Recepção'];
 const [service,setService]=useState<ApiGuestService|null>(null),[description,setDescription]=useState(''),[quantity,setQuantity]=useState(1),[location,setLocation]=useState(places[0]??'Apartamento'),[unitDetail,setUnitDetail]=useState(''),[time,setTime]=useState(''),[photo,setPhoto]=useState<File|null>(null),[success,setSuccess]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const choose=(next:ApiGuestService)=>{setService(next);setDescription('');setQuantity(1);setTime('');setPhoto(null);setError('');setSuccess(false);setLocation(places[0]??'Apartamento');};
 const submit=async()=>{
  if(!service||busy)return;
  const place=location==='Apartamento'?(unitDetail.trim()?`Apartamento ${unitDetail.trim()}`:''):location;
  if(!place){setError('Informe o número do apartamento.');return;}
  if(service.requireDescription&&!description.trim()){setError('Conte para a gente o que você precisa.');return;}
  setBusy(true);setError('');
  try{await request(service.name,description.trim(),place,{serviceId:service.id,quantity:service.askQuantity?quantity:undefined,preferredTime:service.askTime&&time?time:undefined,photo:service.askPhoto?photo:null});setSuccess(true);}
  catch(err){setError(err instanceof Error?err.message:'Não foi possível enviar a solicitação.');void refetch();}
  finally{setBusy(false);}
 };
 const eta=serviceEta(service?.etaMinutes??null);
 return <><PageHeader title="Solicitar serviços"/><main className="page-content"><p className="page-intro">Pequenos cuidados que fazem toda a diferença.<br/>O que podemos fazer por você?</p>
  {loading&&[0,1,2,3].map(i=><div className="card service-row service-skeleton" key={i} aria-hidden="true"/>)}
  {failed&&<div className="empty-state"><RefreshCw size={36}/><h2>Não foi possível carregar os serviços</h2><p>Confira sua conexão e tente de novo.</p><button className="secondary-button" onClick={retry}>Tentar novamente</button></div>}
  {!loading&&!failed&&!services.length&&<div className="empty-state"><ConciergeBell size={40}/><h2>Nenhum serviço disponível agora</h2><p>Fale com a recepção, estamos por perto.</p></div>}
  {services.map(item=>{const Icon=serviceIcon(item.icon);const itemEta=serviceEta(item.etaMinutes);return <button className={'card service-row'+(item.availableNow?'':' service-closed')} key={item.id} disabled={!item.availableNow} onClick={()=>choose(item)}><Icon/><div><strong>{item.name}</strong>{item.description&&<p>{item.description}</p>}{item.availableNow?itemEta&&<small><Clock size={11}/>Prazo médio: {itemEta}</small>:<small><Clock size={11}/>Indisponível agora · {serviceHours(item)}</small>}</div><ChevronRight size={18}/></button>})}
  <Link to="/guest/solicitacoes" className="secondary-button">Minhas solicitações <ArrowRight size={16}/></Link><HelpCard/></main>
  <Dialog open={!!service} onOpenChange={v=>!v&&setService(null)}><DialogContent className="guest-theme dialog-panel"><DialogTitle>{success?'Solicitação recebida!':service?.name}</DialogTitle><DialogDescription>{success?`A equipe já foi avisada.${eta?` Prazo médio: ${eta}.`:''} Acompanhe o atendimento na central de solicitações.`:service?.description||'A equipe recebe seu pedido na hora.'}</DialogDescription>
   {success?<><div className="success-message"><CheckCircle2 size={22}/> Seu conforto é nossa prioridade.</div><Link to="/guest/solicitacoes" className="primary-button" onClick={()=>setService(null)}>Acompanhar solicitação</Link></>:service&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
    {service.askQuantity&&<div className="quantity-row"><label>Quantidade{service.maxQuantity<99&&<small className="field-note"> (até {service.maxQuantity})</small>}</label><div className="quantity"><button type="button" aria-label="Diminuir quantidade" disabled={quantity<=1} onClick={()=>setQuantity(Math.max(1,quantity-1))}><Minus size={15}/></button><strong>{quantity}</strong><button type="button" aria-label="Aumentar quantidade" disabled={quantity>=service.maxQuantity} onClick={()=>setQuantity(Math.min(service.maxQuantity,quantity+1))}><Plus size={15}/></button></div></div>}
    <div><label htmlFor="service-description">{service.requireDescription?'Descrição':'Observações (opcional)'}</label><textarea id="service-description" placeholder={service.descriptionPlaceholder||'Como podemos ajudar?'} required={service.requireDescription} maxLength={2000} value={description} onChange={e=>{setDescription(e.target.value);setError('');}}/></div>
    <div><label id="location-label">Local do atendimento</label><Select value={location} onValueChange={setLocation}><SelectTrigger aria-labelledby="location-label"><SelectValue/></SelectTrigger><SelectContent>{places.map(l=><SelectItem value={l} key={l}>{l}</SelectItem>)}</SelectContent></Select></div>
    {location==='Apartamento'&&<div><label htmlFor="service-unit">Número do apartamento</label><input id="service-unit" maxLength={20} placeholder="Ex.: 03" value={unitDetail} onChange={e=>{setUnitDetail(e.target.value);setError('');}}/></div>}
    {service.askTime&&<div><label htmlFor="desired-time">Horário desejado (opcional)</label><input id="desired-time" type="time" value={time} onChange={e=>setTime(e.target.value)}/></div>}
    {service.askPhoto&&<label className="file-label">{photo?`Foto anexada: ${photo.name}`:'Anexar uma fotografia (opcional)'}<input type="file" accept="image/*" onChange={e=>setPhoto(e.currentTarget.files?.[0]??null)}/></label>}
    {error&&<p className="checkout-error" role="alert">{error}</p>}
    <button className="primary-button" type="submit" disabled={busy}>{busy?'Enviando…':'Enviar solicitação'} <ArrowRight size={16}/></button>
   </form>}
  </DialogContent></Dialog></>;
}
export function RequestsScreen(){const {requests}=useGuest();const {name,profile}=useUnistays();const greeting=profile==='guest'?`Olá, ${name}!`:'Olá!';return <><PageHeader title="Minhas solicitações"/><main className="page-content"><div className="tabs"><Link to="/guest/pedidos">Pedidos</Link><Link to="/guest/solicitacoes" className="selected">Solicitações</Link></div>{!requests.length&&<div className="empty-state"><ConciergeBell size={40}/><h2>Nenhuma solicitação ainda</h2><p>Precisa de algo? A equipe está a um toque de distância.</p><WhatsAppLink topic={{kind:'help'}}/></div>}{requests.map(r=><div className="card" key={r.key??r.id}><div className="order-heading"><strong>{r.category} · #{r.id}</strong><span className="status-pill">{['Recebida','Em atendimento','Resolvida'][r.status]}</span></div><p className="page-intro" style={{marginTop:13,marginBottom:12}}>{r.description}</p><p className="meta-line">{r.location} · {r.time}{(r.quantity??0)>1?` · Quantidade: ${r.quantity}`:''}{r.preferredTime?` · Horário desejado: ${r.preferredTime}`:''}</p><div className="timeline">{['Solicitação recebida','Equipe em atendimento','Resolvida'].map((s,i)=><div className={'timeline-step '+(i<=r.status?'done':'')} key={s}><span className="timeline-dot">{i<=r.status&&<CheckCircle2 size={11}/>}</span>{s}</div>)}</div>{r.status>0&&<p className="success-message" style={{marginTop:12}}>{r.responsible&&r.responsible!=='Equipe'?`${r.responsible}: `:'Equipe: '}{r.status===2?'Atendimento concluído. Conte sempre com a gente!':`${greeting} Já estamos cuidando do seu pedido.`}</p>}</div>)}<Link to="/guest/servicos" className="primary-button">Nova solicitação <ConciergeBell size={17}/></Link></main></>}
