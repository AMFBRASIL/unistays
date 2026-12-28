import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cartTotal, type CartItem, type GuestOrder, type Product, type ServiceRequest } from '@/components/unistays/guest/guest-data';
import { useUnistays } from '../store';
import { appApi, mapProduct } from '../live';
import { checkoutSchema, customerNameSchema, productLimit, productQuantity, changeProductQuantity, validCheckoutCart, repeatOrderItems } from './checkout';
export interface PlacedOrder { uuid:string; orderNumber:string; status:string; total:number; location:string; payment:string; pix:{provider:string;brCode:string;qrCodeDataUrl:string}|null }
export interface RequestExtras { serviceId?:number|undefined; quantity?:number|undefined; preferredTime?:string|undefined; photo?:File|null|undefined }
interface GuestState {
 cart: CartItem[]; orders: GuestOrder[]; requests: ServiceRequest[]; menu: Product[]; categories: string[]; menuLoading: boolean; menuError: string; pixAvailable: boolean; checkoutMethods: Array<{ id: number; name: string; type: string; mode?: 'immediate' | 'static' | 'manual' }>; paymentIntegrationName: string;
 add: (item: CartItem) => void; update: (index:number,delta:number) => void; clearCart: () => void;
 customerName: string; setCustomerName: (name:string) => void; changeProduct: (id:string,delta:number) => void;
 placeOrder: (location:string,payment:string) => Promise<PlacedOrder>; completeOrder: () => void;
 request: (category:string,description:string,location:string,extras?:RequestExtras) => Promise<void>;
 repeat: (order:GuestOrder) => boolean; cancelOrder: (order:GuestOrder,reason:string) => Promise<void>;
}
const Context = createContext<GuestState | null>(null);
function itemLine(item:CartItem){return `${item.quantity}× ${item.product.name}${item.preparation&&item.preparation!=='Padrão'?` (${item.preparation})`:''}${item.notes?` — ${item.notes}`:''}`;}
export function GuestProvider({children}:{children:ReactNode}) {
 const {profile,propertyId,orders:allOrders,serviceRequests:allRequests,refresh,name,stay,contextUnit}=useUnistays();
 const guestSide=profile==='guest'||profile==='visitor';
 const owner=profile==='visitor'?'visitor':'guest';
 const [cart,setCart]=useState<CartItem[]>([]);
 const [customerName,saveCustomerName]=useState('');
 const submitting=useRef(false);
 const menuQuery=useQuery({queryKey:['menu',propertyId??0],queryFn:()=>appApi.menu(propertyId??0),enabled:guestSide&&!!propertyId,staleTime:60_000,refetchInterval:120_000});
 const menu=useMemo(()=>(menuQuery.data?.products??[]).map(mapProduct),[menuQuery.data]);
 const categories=useMemo(()=>{const names=(menuQuery.data?.categories??[]).map(category=>category.name).filter((value,index,list)=>value&&list.indexOf(value)===index);const products=menuQuery.data?.products??[];return ['Todos',...(products.some(product=>product.isPromotion)?['Promoções']:[]),...(products.some(product=>product.isFeatured)?['Destaques']:[]),...names];},[menuQuery.data]);
 const setCustomerName=(value:string)=>{const parsed=customerNameSchema.safeParse(value);if(parsed.success)saveCustomerName(parsed.data)};
 const orders=guestSide?allOrders:[];
 const requests=guestSide?allRequests:[];
 useEffect(()=>{setCart([]);saveCustomerName('');submitting.current=false},[profile]);
 useEffect(()=>{if(profile==='guest'&&!customerName&&name&&name!=='Hóspede'){const parsed=customerNameSchema.safeParse(name);if(parsed.success)saveCustomerName(parsed.data);}},[profile,name,customerName]);
 useEffect(()=>{setCart([])},[propertyId]);
 const add=(item:CartItem)=>{setCart(prev=>{if(!Number.isInteger(item.quantity)||item.quantity<1||item.notes.length>300||productQuantity(prev,item.product.id)+item.quantity>productLimit(item.product))return prev;const index=prev.findIndex(i=>i.product.id===item.product.id&&i.notes===item.notes&&i.extra===item.extra&&i.preparation===item.preparation);return index<0?[...prev,item]:prev.map((i,n)=>n===index?{...i,quantity:i.quantity+item.quantity}:i)})};
 const update=(index:number,delta:number)=>setCart(prev=>{const item=prev[index];if(!item||(delta!==1&&delta!==-1)||(delta===1&&productQuantity(prev,item.product.id)>=productLimit(item.product)))return prev;return prev.map((i,n)=>n===index?{...i,quantity:Math.max(0,i.quantity+delta)}:i).filter(i=>i.quantity>0)});
 const changeProduct=(id:string,delta:number)=>setCart(prev=>changeProductQuantity(prev,id,delta));
 const clearCart=()=>setCart([]);
 const placeOrder=async(location:string,payment:string):Promise<PlacedOrder>=>{
  const details=checkoutSchema.safeParse({name:customerName,location,payment});
  if(!details.success||!validCheckoutCart(cart,menu))throw new Error('Confira seu nome, os itens e o local de entrega antes de confirmar.');
  if(owner==='visitor'&&payment==='Conta da hospedagem')throw new Error('Entre com sua conta de hóspede para lançar na conta da hospedagem.');
  if(!propertyId)throw new Error('Empreendimento não identificado. Atualize a página e tente novamente.');
  if(submitting.current)throw new Error('Estamos enviando seu pedido. Aguarde um instante.');
  submitting.current=true;
  try{
   const items=cart.map(item=>({productId:Number(item.product.id),quantity:item.quantity}));
   const appMeta={location:details.data.location,payment:details.data.payment,lines:cart.map(item=>({productId:Number(item.product.id),quantity:item.quantity,preparation:item.preparation??null,notes:item.notes||null}))};
   const notes=[`Local: ${details.data.location}`,`Pagamento: ${details.data.payment}`,...cart.map(itemLine)].join(' | ').slice(0,1000);
   const unitNumber=details.data.location.startsWith('Apartamento')?(stay?.unitNumber??contextUnit?.number??undefined):undefined;
   const base={propertyId,items,guestName:details.data.name,notes,appMeta,...(unitNumber?{unitNumber}:{})};
   if(payment==='Conta da hospedagem'){const result=await appApi.roomCharge(base);return {uuid:result.orderUuid,orderNumber:result.orderNumber,status:result.status,total:result.total,location:details.data.location,payment,pix:null};}
   const result=await appApi.createOrder({...base,...(payment==='Cartão'?{paymentMethod:'card'}:{})});
   return {uuid:result.orderUuid,orderNumber:result.orderNumber,status:result.status,total:result.total,location:details.data.location,payment,pix:result.pix?{provider:result.pix.provider,brCode:result.pix.brCode,qrCodeDataUrl:result.pix.qrCodeDataUrl}:null};
  }finally{submitting.current=false;}
 };
 const completeOrder=()=>{setCart([]);void refresh(['app','orders'],['menu']);};
 const repeat=(order:GuestOrder)=>{if(order.owner!==owner||(order.propertyId&&order.propertyId!==propertyId))return false;const items=repeatOrderItems(order.items,menu);if(!items.length)return false;setCart(items);if(!customerName)setCustomerName(order.guest);return true};
 const cancelOrder=async(order:GuestOrder,reason:string)=>{
  if(!order.uuid)throw new Error('Pedido não identificado. Atualize a página e tente novamente.');
  try{await appApi.cancelMyOrder(order.uuid,reason);}finally{await refresh(['app','orders'],['menu']);}
 };
 const request=async(category:string,description:string,location:string,extras:RequestExtras={})=>{
  const form=new FormData();form.append('category',category);form.append('description',description);form.append('location',location);
  if(propertyId)form.append('propertyId',String(propertyId));if(extras.serviceId)form.append('serviceId',String(extras.serviceId));if(extras.quantity)form.append('quantity',String(extras.quantity));if(extras.preferredTime)form.append('preferredTime',extras.preferredTime);
  if(customerName)form.append('requesterName',customerName);if(extras.photo)form.append('photo',extras.photo);
  await appApi.createRequest(form);await refresh(['app','requests']);
 };
 const listedMethods=menuQuery.data?.paymentOptions?.guestCheckoutMethods;
 const checkoutMethods=(listedMethods??(menuQuery.data?.pixAvailable?[{id:0,name:'PIX',type:'pix'}]:[])).filter(method=>method.type==='pix');
 const value:GuestState={cart,orders,requests,menu,categories,menuLoading:menuQuery.isLoading,menuError:menuQuery.error instanceof Error?menuQuery.error.message:'',pixAvailable:checkoutMethods.length>0,checkoutMethods,paymentIntegrationName:menuQuery.data?.paymentOptions?.integrationName??'',customerName,setCustomerName,changeProduct,add,update,clearCart,placeOrder,completeOrder,request,repeat,cancelOrder};
 return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useGuest(){const value=useContext(Context);if(!value)throw new Error('GuestProvider ausente');return value}
export { cartTotal };
