import { Link, useLocation } from '@tanstack/react-router';
import { BedDouble, Bell, ChevronLeft, Compass, Headphones, Home, House, LogIn, ShoppingBag, ShoppingCart, Wallet, ConciergeBell } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useGuest } from './guest-context';
import { ProfileSwitch } from '../profile-switch';
import { useUnistays } from '../store';
import { stayStage, formatShortDay } from '../data';
import { useNotifications } from '../use-notifications';
import { WHATSAPP_CONTACT } from './whatsapp';
import { WhatsAppIcon, WhatsAppLink } from './whatsapp-button';
const nav=[{to:'/guest',label:'Início',icon:Home},{to:'/guest/pedidos',label:'Pedidos',icon:ShoppingBag},{to:'/guest/servicos',label:'Serviços',icon:ConciergeBell},{to:'/guest/mensagens',label:'Atendimento',icon:WhatsAppIcon},{to:'/guest/conta',label:'Minha conta',icon:Wallet}] as const;
export function Brand(){return <span className="brand"><House size={37} strokeWidth={1.7}/><span>Unistays<small>GUESTS</small></span></span>}
export function GuestShell({children}:{children:ReactNode}){
 const path=useLocation().pathname;
 const {profile}=useUnistays();
 const visitor=profile==='visitor';
 const [ready,setReady]=useState(false);
 useEffect(()=>setReady(true),[]);
 useEffect(()=>{window.scrollTo(0,0)},[path]);
 return <div className="app-frame" data-testid={ready?'app-ready':'app-loading'}><ProfileSwitch guest/>{children}<nav className="bottom-nav" aria-label="Navegação principal">{nav.map(({to,label,icon:Icon})=>{const account=to==='/guest/conta';return <Link key={to} to={visitor&&account?'/acesso':to} activeOptions={{exact:true}} className={path===to||(to==='/guest/servicos'&&path==='/guest/solicitacoes')?'nav-item active':'nav-item'}><span>{visitor&&account?<LogIn size={21}/>:<Icon size={21}/>}</span>{visitor&&account?'Entrar':label}</Link>})}</nav></div>
}
export function PageHeader({title,cart=false}:{title:string;cart?:boolean}){const {cart:items}=useGuest();const {profile,read}=useUnistays();const notifications=useNotifications('guest');const visitor=profile==='visitor';const unread=notifications.filter(notification=>!read.includes(notification.id)).length;return <header className="page-header"><Link to="/guest" aria-label="Voltar ao início" className="icon-button"><ChevronLeft size={23}/></Link><h1>{title}</h1>{cart?<Link to="/guest/carrinho" aria-label="Abrir carrinho" className="icon-button"><ShoppingCart size={22}/>{items.length>0&&<i>{items.reduce((n,i)=>n+i.quantity,0)}</i>}</Link>:<Link to={visitor?'/acesso':'/guest/notificacoes'} aria-label={visitor?'Entrar para acessar sua hospedagem':'Notificações'} className="icon-button">{visitor?<LogIn size={21}/>:<><Bell size={21}/>{unread>0&&<i>{unread}</i>}</>}</Link>}</header>}
export function HelpCard(){return <div className="help-card"><Headphones size={35}/><div><strong>Estamos aqui para você</strong><p>Fale com o {WHATSAPP_CONTACT} da recepção pelo WhatsApp, a qualquer momento.</p></div><WhatsAppLink className="primary-button help-whatsapp">Falar no WhatsApp</WhatsAppLink></div>}
export function StayCard(){const {stay,guestStayStatus,guestUnit}=useUnistays();const stage=stayStage(guestStayStatus);const unit=guestUnit||'Hospedagem';if(!stay)return <Link to="/guest/hospedagem" className="stay-card"><span className="stay-icon"><BedDouble size={26}/></span><div><small>SUA HOSPEDAGEM</small><strong>Nenhuma reserva encontrada</strong></div><ChevronLeft className="chevron-right" size={20}/></Link>;return <Link to="/guest/hospedagem" className="stay-card"><span className="stay-icon"><BedDouble size={26}/></span><div><small>{stage==='finished'?'HOSPEDAGEM ENCERRADA · ATÉ LOGO':`SUA HOSPEDAGEM · ${unit.toUpperCase()}`}</small><strong>{stage==='finished'?'Obrigado por ficar com a gente':<>{formatShortDay(stay.checkIn)} <span>—</span> {formatShortDay(stay.checkOut)} <em>{stage==='future'?'Em breve':`${stay.nights} diária${stay.nights===1?'':'s'}`}</em></>}</strong></div><ChevronLeft className="chevron-right" size={20}/></Link>}
export function VisitorCard(){const {property}=useUnistays();return <Link to="/guest/informacoes" className="stay-card visitor-card"><span className="stay-icon"><Compass size={26}/></span><div><small>MODO VISITANTE · SEM LOGIN</small><strong>Explore o {property||'resort'}</strong></div><ChevronLeft className="chevron-right" size={20}/></Link>}
export function SectionTitle({title,children}:{title:string;children?:ReactNode}){return <div className="section-title"><h2>{title}</h2>{children}</div>}
