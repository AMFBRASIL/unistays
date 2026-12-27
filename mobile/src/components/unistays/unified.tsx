import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, UserRound, UserRoundPlus, LogIn, Eye, EyeOff, House, ShieldCheck, LoaderCircle } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useUnistays } from './store';
import { AppShell } from './shared';
import { canPreviewScreen } from './profiles';
import { GuestShell } from './guest/guest-shell';
import resort from '@/assets/unistays-resort.asset.json';

export function AccessScreen({initialLogin=false}:{initialLogin?:boolean}) {
 const {ready,login,enterVisitor}=useUnistays();
 const navigate=useNavigate();
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [show,setShow]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [loginOpen,setLoginOpen]=useState(initialLogin);
 const submit=async()=>{if(busy)return;setBusy(true);setError('');try{const profile=await login(email,password);setPassword('');void navigate({to:profile==='manager'?'/':'/guest'});}catch(err){const message=err instanceof Error?err.message:'';setError(/credenciais/i.test(message)?'E-mail ou senha incorretos. Confira os dados e tente novamente.':message||'Não foi possível entrar agora. Tente novamente.');}finally{setBusy(false);}};
 return <div className="app-stage"><main className={'mobile-app no-nav access-screen'+(loginOpen?'':' access-welcome')} data-testid={ready?'app-ready':'app-loading'}>
  <section className="access-cover"><img src={resort.url} alt="Piscina do resort ao entardecer" width={1200} height={800} fetchPriority="high"/><div className="access-shade"/><div className="access-brand"><House size={35}/><strong>Unistays<span>.</span><small>UMA EXPERIÊNCIA. DOIS OLHARES.</small></strong></div><div className="access-intro"><span>HOSPEDAGEM INTELIGENTE</span><h1>Seu lugar.<br/>Sua experiência.</h1><p>Da gestão ao descanso, tudo conectado.</p></div></section>
  {!loginOpen&&<section className="access-content"><span className="access-eyebrow">BEM-VINDO AO UNISTAYS</span><h2>Como deseja continuar?</h2><p>Explore sem conta ou entre para acessar sua hospedagem ou gestão.</p>
  <section className="access-entry-options" aria-label="Como deseja acessar">
   <button type="button" className="access-entry-card access-entry-guest" onClick={()=>{enterVisitor();void navigate({to:'/guest'});}}><span className="access-entry-icon"><UserRound size={26}/></span><span className="access-entry-copy"><strong>Continuar como convidado</strong><small>Sem conta · explore o cardápio e os serviços</small></span><ArrowRight size={20}/></button>
   <button type="button" className="access-entry-card access-entry-client" onClick={()=>{setLoginOpen(true);window.scrollTo(0,0);}}><span className="access-entry-icon"><LogIn size={26}/></span><span className="access-entry-copy"><strong>Já sou cliente</strong><small>Entre com login e senha para acessar sua conta</small></span><ArrowRight size={20}/></button>
   <Link to="/cadastro" className="access-entry-card access-entry-client"><span className="access-entry-icon"><UserRoundPlus size={26}/></span><span className="access-entry-copy"><strong>Não sou cliente</strong><small>Cadastro · crie seu acesso ao portal</small></span><ArrowRight size={20}/></Link>
  </section></section>}
  {loginOpen&&<section className="access-content" id="access-login"><button className="access-back" type="button" onClick={()=>setLoginOpen(false)}><ArrowLeft size={16}/>Voltar às opções</button><span className="access-eyebrow">BEM-VINDO AO UNISTAYS</span><h2>Que bom ter você de volta.</h2><p>Entre com sua conta. Seu perfil define sua experiência.</p>
   <form className="unified-login-form" onSubmit={e=>{e.preventDefault();void submit();}}>
    <label className="form-label" htmlFor="unified-email">E-mail<input id="unified-email" type="email" autoComplete="username" required placeholder="seu@email.com" value={email} onChange={e=>{setEmail(e.target.value);setError('');}}/></label>
    <label className="form-label" htmlFor="unified-password">Senha</label><div className="unified-password"><input id="unified-password" type={show?'text':'password'} autoComplete="current-password" required placeholder="Sua senha" value={password} onChange={e=>{setPassword(e.target.value);setError('');}}/><button type="button" aria-label={show?'Ocultar senha':'Mostrar senha'} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
    {error&&<p className="unified-login-error" role="alert">{error}</p>}
    <button className="primary-button" type="submit" disabled={busy}>{busy?<>Entrando… <LoaderCircle className="pix-spinner" size={17}/></>:<>Entrar <ArrowRight size={17}/></>}</button>
   </form>
   <div className="access-note"><ShieldCheck size={18}/><p>Equipe: use o mesmo acesso do sistema de gestão.<br/>Hóspede: use o e-mail e a senha do portal do hóspede.</p></div>
  </section>}<p className="access-footer">Unistays · Hospedagem inteligente</p>
 </main></div>;
}

function LoadingScreen({text}:{text:string}){return <div className="app-stage"><main className="mobile-app no-nav access-screen" data-testid="app-loading"><p className="helper-text" style={{padding:40}}>{text}</p></main></div>;}

export function UnifiedShell({pathname,children}:{pathname:string;children:ReactNode}) {
 const {ready,profile,enterVisitor,setQr,qr}=useUnistays();
 const search=useSearch({strict:false}) as {unidade?:string;empreendimento?:string};
 const navigate=useNavigate();
 const qrEntry=pathname==='/guest'&&!!search.unidade;
 const home=profile==='manager'&&pathname==='/guest'&&!qrEntry?'/':(profile==='guest'||profile==='visitor')&&pathname==='/'?'/guest':null;
 useEffect(()=>{if(!ready||!qrEntry)return;const propertyId=Number(search.empreendimento)||null;if(qr.unit!==search.unidade||qr.propertyId!==propertyId)setQr({unit:search.unidade??'',propertyId});if(profile===null)enterVisitor();},[ready,qrEntry,search.unidade,search.empreendimento,profile,qr,setQr,enterVisitor]);
 useEffect(()=>{if(ready&&home)void navigate({to:home,replace:true});},[ready,home,navigate]);
 if(!ready||home)return <LoadingScreen text="Carregando o Unistays…"/>;
 if(qrEntry&&profile===null)return <LoadingScreen text="Abrindo a experiência Guest do apartamento…"/>;
 if(pathname==='/cadastro') return children;
 if(pathname==='/acesso'||pathname==='/login'||!canPreviewScreen(profile,pathname)) return <AccessScreen initialLogin={pathname==='/login'}/>;
 if(profile==='guest'||profile==='visitor') return <div className="guest-theme app-stage"><GuestShell>{children}</GuestShell></div>;
 return <AppShell pathname={pathname}>{children}</AppShell>;
}
