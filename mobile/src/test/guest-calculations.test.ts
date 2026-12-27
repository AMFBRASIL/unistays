import { describe,it,expect } from 'vitest';
import { cartTotal,itemTotal,nextStatus,type Product } from '@/components/unistays/guest/guest-data';
const picanha:Product={id:'1',name:'Picanha suína',description:'',price:22.9,category:'Espetinhos',image:''};
const suco:Product={id:'4',name:'Suco de laranja',description:'',price:4.9,category:'Sucos',image:''};
describe('Cálculos do pedido',()=>{
 it('calcula duas picanhas a R$ 22,90',()=>expect(itemTotal({product:picanha,quantity:2,notes:'',extra:false})).toBe(45.8));
 it('soma preços e quantidades do carrinho',()=>expect(cartTotal([{product:picanha,quantity:2,notes:'',extra:false},{product:suco,quantity:1,notes:'',extra:false}])).toBe(50.7));
 it('retorna zero para carrinho vazio',()=>expect(cartTotal([])).toBe(0));
 it('não cobra adicional fora do cardápio',()=>expect(itemTotal({product:picanha,quantity:2,notes:'',extra:true})).toBe(45.8));
 it('avança status e mantém pedido entregue',()=>{expect(nextStatus(2)).toBe(3);expect(nextStatus(5)).toBe(5)});
 it('mantém solicitação resolvida',()=>expect(nextStatus(2,2)).toBe(2));
});
