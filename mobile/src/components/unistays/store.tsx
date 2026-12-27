import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSession, setSession, subscribeSession, sessionProfile, visitorToken } from '@/lib/session';
import { ApiError } from '@/lib/api';
import { appApi, mapReservation, mapHousekeeping, mapMaintenance, mapOrder, mapRequest, mapMessage, mapReview, mapTerm, mapProperty } from './live';
import { todayISO, isoDate, toDate, stageStatus, normalizeGuestUnit, type PropertySummary } from './data';
import type { OrderOwner } from './guest/guest-data';
const PROPERTY_KEY='unistays-app-property',READ_KEY='unistays-app-read',DARK_KEY='unistays-app-dark',QR_KEY='unistays-app-qr';
function load<T>(key:string,fallback:T):T{try{const raw=typeof window==='undefined'?null:window.localStorage.getItem(key);return raw?JSON.parse(raw) as T:fallback;}catch{return fallback;}}
function save(key:string,value:unknown){try{window.localStorage.setItem(key,JSON.stringify(value));}catch{/* armazenamento indisponível */}}
const shift=(iso:string,days:number)=>{const date=toDate(iso)??new Date();date.setDate(date.getDate()+days);return isoDate(date);};
export type QrEntry={unit:string;propertyId:number|null};
function useStoreState() {
 const session=useSyncExternalStore(subscribeSession,getSession,()=>null);
 const queryClient=useQueryClient();
 const [ready,setReady]=useState(false);
 const [dark,setDarkState]=useState(false); const [read,setReadState]=useState<string[]>([]); const [qr,setQrState]=useState<QrEntry>({unit:'',propertyId:null});
 const [staffPropertyId,setStaffPropertyId]=useState<number|null>(null); const [date,setDate]=useState(todayISO());
 useEffect(()=>{setDarkState(load(DARK_KEY,false));setReadState(load(READ_KEY,[]));setQrState(load(QR_KEY,{unit:'',propertyId:null}));setStaffPropertyId(load(PROPERTY_KEY,null));setReady(true);},[]);
 const profile=ready?sessionProfile(session):null;
 const manager=profile==='manager',guest=profile==='guest',visitor=profile==='visitor',guestSide=guest||visitor;
 const owner:OrderOwner=visitor?'visitor':'guest';
 const actorKey=session?.kind==='guest'?`g${session.guest.id}`:session?.kind==='visitor'?`v${session.visitorToken}`:session?.kind==='staff'?`s${session.user.id}`:'';
 const setDark=useCallback((value:boolean)=>{setDarkState(value);save(DARK_KEY,value);},[]);
 const setRead=useCallback((update:string[]|((prev:string[])=>string[]))=>setReadState(prev=>{const next=(typeof update==='function'?update(prev):update).slice(-500);save(READ_KEY,next);return next;}),[]);
 const setQr=useCallback((entry:QrEntry)=>{setQrState(entry);save(QR_KEY,entry);},[]);

 const propertiesQuery=useQuery({queryKey:['staff','properties',actorKey],queryFn:appApi.staffProperties,enabled:manager,staleTime:60_000,refetchInterval:120_000});
 const properties:PropertySummary[]=useMemo(()=>(propertiesQuery.data??[]).map(mapProperty),[propertiesQuery.data]);
 const meQuery=useQuery({queryKey:['app','me',actorKey],queryFn:appApi.me,enabled:guest,refetchInterval:60_000});
 const stay=meQuery.data?.stay??null;
 const contextPropertyId=guest?(stay?.propertyId??qr.propertyId??undefined):(qr.propertyId??undefined);
 const contextQuery=useQuery({queryKey:['app','context',contextPropertyId??0,qr.unit],queryFn:()=>appApi.context({propertyId:contextPropertyId,unit:qr.unit||undefined}),enabled:visitor||(guest&&meQuery.isFetched),staleTime:300_000});
 const staffProperty=properties.find(item=>item.id===staffPropertyId)??properties[0]??null;
 const propertyId=manager?staffProperty?.id??null:contextQuery.data?.property.id??null;
 const property=manager?staffProperty?.name??'':contextQuery.data?.property.name??stay?.propertyName??'';
 const setProperty=useCallback((name:string)=>{const found=properties.find(item=>item.name===name);if(found){setStaffPropertyId(found.id);save(PROPERTY_KEY,found.id);}},[properties]);
 const pid=propertyId??0; const staffOn=manager&&!!propertyId;

 const bookingsQuery=useQuery({queryKey:['staff','reservations',pid,date],queryFn:()=>appApi.reservations(pid,shift(date,-30),shift(date,90)),enabled:staffOn,refetchInterval:60_000});
 const tasksQuery=useQuery({queryKey:['staff','housekeeping',pid],queryFn:()=>appApi.housekeeping(pid),enabled:staffOn,refetchInterval:30_000});
 const repairsQuery=useQuery({queryKey:['staff','maintenance',pid],queryFn:()=>appApi.maintenance(pid),enabled:staffOn,refetchInterval:30_000});
 const staffOrdersQuery=useQuery({queryKey:['staff','orders',pid],queryFn:()=>appApi.staffOrders(pid),enabled:staffOn,refetchInterval:15_000});
 const staffRequestsQuery=useQuery({queryKey:['staff','requests',pid],queryFn:()=>appApi.staffRequests(pid),enabled:staffOn,refetchInterval:15_000});
 const conversationsQuery=useQuery({queryKey:['staff','conversations',pid],queryFn:()=>appApi.conversations(pid),enabled:staffOn,refetchInterval:15_000});
 const staffReviewsQuery=useQuery({queryKey:['staff','reviews',pid],queryFn:()=>appApi.staffReviews(pid),enabled:staffOn,refetchInterval:60_000});
 const staffTermsQuery=useQuery({queryKey:['staff','terms',pid],queryFn:()=>appApi.staffTerms(pid),enabled:staffOn,refetchInterval:60_000});
 const guestOrdersQuery=useQuery({queryKey:['app','orders',actorKey],queryFn:appApi.orders,enabled:guestSide,refetchInterval:10_000});
 const guestRequestsQuery=useQuery({queryKey:['app','requests',actorKey],queryFn:appApi.requests,enabled:guestSide,refetchInterval:15_000});
 const guestMessagesQuery=useQuery({queryKey:['app','messages',actorKey,pid],queryFn:()=>appApi.messages(pid),enabled:guestSide&&!!propertyId,refetchInterval:10_000});
 const myReviewsQuery=useQuery({queryKey:['app','reviews',actorKey],queryFn:appApi.myReviews,enabled:guest});
 const myTermsQuery=useQuery({queryKey:['app','terms',actorKey],queryFn:appApi.myTerms,enabled:guest});

 const bookings=useMemo(()=>(bookingsQuery.data??[]).map(mapReservation),[bookingsQuery.data]);
 const tasks=useMemo(()=>(tasksQuery.data??[]).map(mapHousekeeping),[tasksQuery.data]);
 const repairs=useMemo(()=>(repairsQuery.data??[]).map(mapMaintenance),[repairsQuery.data]);
 const orders=useMemo(()=>manager?(staffOrdersQuery.data??[]).map(order=>mapOrder(order)):(guestOrdersQuery.data??[]).map(order=>mapOrder(order,owner)),[manager,owner,staffOrdersQuery.data,guestOrdersQuery.data]);
 const serviceRequests=useMemo(()=>manager?(staffRequestsQuery.data??[]).map(request=>mapRequest(request,property)):(guestRequestsQuery.data??[]).map(request=>mapRequest(request,property,owner)),[manager,owner,property,staffRequestsQuery.data,guestRequestsQuery.data]);
 const messages=useMemo(()=>(guestMessagesQuery.data??[]).map(message=>mapMessage(message,owner,property)),[guestMessagesQuery.data,owner,property]);
 const conversations=conversationsQuery.data??[];
 const reviews=useMemo(()=>((manager?staffReviewsQuery.data:myReviewsQuery.data)??[]).map(mapReview),[manager,staffReviewsQuery.data,myReviewsQuery.data]);
 const checkins=useMemo(()=>((manager?staffTermsQuery.data:myTermsQuery.data)??[]).map(mapTerm),[manager,staffTermsQuery.data,myTermsQuery.data]);
 const guestStayStatus=stay?stageStatus(stay.stage):'Sem hospedagem';
 const guestUnit=stay?.unitNumber?normalizeGuestUnit(stay.unitNumber):contextQuery.data?.unit?normalizeGuestUnit(contextQuery.data.unit.number):qr.unit?normalizeGuestUnit(qr.unit):'';
 const guestProfile=meQuery.data?.guest??null;
 const name=session?.kind==='staff'?session.user.name:session?.kind==='guest'?(guestProfile?.firstName||session.guest.firstName||'Hóspede'):'Visitante';
 const fullName=session?.kind==='staff'?session.user.name:session?.kind==='guest'?`${guestProfile?.firstName??session.guest.firstName??''} ${guestProfile?.lastName??session.guest.lastName??''}`.trim()||'Hóspede':'Visitante';
 const loading=!ready||(manager&&propertiesQuery.isLoading)||(guest&&meQuery.isLoading)||(guestSide&&contextQuery.isLoading);

 const refresh=useCallback((...keys:string[][])=>Promise.all(keys.map(queryKey=>queryClient.invalidateQueries({queryKey}))),[queryClient]);
 const login=useCallback(async(email:string,password:string):Promise<'manager'|'guest'>=>{
  const credentials=[email.trim().toLowerCase(),password] as const;
  try{const result=await appApi.staffLogin(...credentials);queryClient.clear();setSession({kind:'staff',token:result.token,user:{id:Number(result.user.id),name:String(result.user.name||'Equipe'),email:String(result.user.email||''),avatar:result.user.avatar??null,group:result.user.group?{name:result.user.group.name}:null,properties:(result.user.properties??[]).map((item:{id:number;name:string})=>({id:item.id,name:item.name}))}});return 'manager';}
  catch(error){if(!(error instanceof ApiError)||![400,401,404].includes(error.status))throw error;}
  const result=await appApi.guestLogin(...credentials);queryClient.clear();setSession({kind:'guest',token:result.token,guest:{id:Number(result.guest.id),firstName:result.guest.firstName??null,lastName:result.guest.lastName??null,email:result.guest.email??null,phone:result.guest.phone??null}});return 'guest';
 },[queryClient]);
 const loginReservation=useCallback(async(code:string,lastName:string,checkInDate:string)=>{const result=await appApi.reservationLogin(code.trim(),lastName.trim(),checkInDate);queryClient.clear();setSession({kind:'guest',token:result.token,guest:{id:Number(result.guest.id),firstName:result.guest.firstName??null,lastName:result.guest.lastName??null,email:result.guest.email??null,phone:result.guest.phone??null}});},[queryClient]);
 const enterVisitor=useCallback(()=>{queryClient.clear();setSession({kind:'visitor',visitorToken:visitorToken()});},[queryClient]);
 const logout=useCallback(()=>{queryClient.clear();setSession(null);},[queryClient]);
 return {ready,loading,session,profile,login,loginReservation,enterVisitor,logout,refresh,property,propertyId,setProperty,properties,dark,setDark,date,setDate,bookings,tasks,repairs,orders,serviceRequests,messages,conversations,reviews,checkins,stay,stays:meQuery.data?.stays??[],guestProfile,guestStayStatus,guestUnit,qr,setQr,read,setRead,name,fullName,contextUnit:contextQuery.data?.unit??null};
}
const Store=createContext<ReturnType<typeof useStoreState>|null>(null);
export function UnistaysProvider({children}:{children:ReactNode}) { const store=useStoreState(); return <Store.Provider value={store}>{children}</Store.Provider>; }
export function useUnistays(){const store=useContext(Store);if(!store)throw new Error('UnistaysProvider required');return store;}
