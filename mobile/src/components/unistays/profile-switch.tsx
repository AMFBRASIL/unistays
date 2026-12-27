import { Link } from '@tanstack/react-router';
import { LogIn, LogOut } from 'lucide-react';
import { useUnistays } from './store';

export function ProfileSwitch({guest=false}:{guest?:boolean}) {
 const {profile,logout}=useUnistays();
 const visitor=guest&&profile==='visitor';
 return <div className="profile-switch"><span>{visitor?'MODO VISITANTE · GUEST':guest?'PERFIL HÓSPEDE · GUEST':'PERFIL GESTOR · MANAGER'}</span><Link to="/acesso" onClick={()=>{if(!visitor)logout();}}>{visitor?<LogIn size={14}/>:<LogOut size={14}/>} {visitor?'Entrar':'Sair'}</Link></div>;
}
