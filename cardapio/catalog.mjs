/** Public menu supplied by the owner in the Amabile planning chat.
 * Prices are integer centavos. Never infer selling prices from recipe costs.
 * Photos were supplied or selected by the owner for the public menu;
 * the exact flavour/presentation is confirmed in the WhatsApp conversation.
 */
import { menuPhotoFiles } from './photos.mjs';
export const WHATSAPP = '5551999596080';
export const categories = {brownies:'Brownies', brigadeiros:'Brigadeiros', bombons:'Bombons & delícias'};
const traditional = ['Brigadeiro (negrinho)','Leite Ninho (branquinho)','Casadinho','Beijinho','Paçoca','Nesquick (bicho de pé)','Café'];
const gourmet = ['Ferrero Rocher','Ninho com Nutella','Brigadeiro com Nutella','Pistache','Prestígio','Churros com doce de leite','Stikadinho','Oreo','Confetes','Romeu e Julieta','Bombom de brigadeiro','Bombom de ninho'];
const brownie = (id,name,description,image) => ({id,name,description,category:'brownies',price:1500,unit:'unidade',image});
export const products = [
  {...brownie('brownie-tradicional','Brownie tradicional','Nosso clássico de chocolate: uma pausa doce para qualquer momento.',menuPhotoFiles.traditional),featured:true,tag:'O clássico da casa'},
  brownie('brownie-chocolate','Brownie chocolate 50%','A massa de chocolate da Amabile com pedaços de chocolate 50%.',menuPhotoFiles.chocolate),
  brownie('brownie-caju','Brownie de castanha de caju','Chocolate e castanha de caju na combinação de maciez e crocância.',menuPhotoFiles.caju),
  brownie('brownie-pistache','Brownie de pistache','O sabor do chocolate encontra o toque especial do pistache.',menuPhotoFiles.pistache),
  brownie('brownie-red-velvet','Brownie red velvet','Massa red velvet com baunilha e creme de cream cheese.',menuPhotoFiles.redVelvet),
  brownie('brownie-nutella','Brownie de Nutella','A massa de brownie artesanal com o sabor de Nutella.',menuPhotoFiles.nutella),
  {
    ...brownie('brownie-blondie','Blondie','A versão dourada do brownie da Amabile.',menuPhotoFiles.blondie),
    // The owner identified the wrapped square at the lower right of the group photo.
    imageCrop:{x:190, y:360, size:184, sourceWidth:405, sourceHeight:720},
    imageLabel:'Blondie dourado embalado com o selo da Amabile'
  },
  brownie('brownie-brookie','Brookie','Brownie de chocolate com uma camada de cookie com gotas de chocolate.',menuPhotoFiles.brookie),
  brownie('brownie-confete','Brownie de confete','Brownie de chocolate com confetes coloridos.',menuPhotoFiles.confete),
  // The second owner-supplied photo illustrates the traditional brigadeiro assortment.
  {id:'brigadeiro-tradicional',name:'Brigadeiros tradicionais',description:'Os sabores que abraçam. Escolha o seu favorito e o tamanho da caixa.',category:'brigadeiros',price:12000,unit:'caixa com 50',image:'brigadeiros-tradicionais.jpg',imageLabel:'Brigadeiros de chocolate e doces brancos em forminhas',flavours:traditional,sizes:[{label:'50 unidades',price:12000},{label:'100 unidades',price:24000}]},
  {id:'brigadeiro-gourmet',name:'Brigadeiros gourmet',description:'Sabores especiais para presentear, celebrar ou deixar a mesa ainda mais gostosa.',category:'brigadeiros',price:18000,unit:'caixa com 50',image:'brigadeiros.jpg',flavours:gourmet,sizes:[{label:'50 unidades',price:18000},{label:'100 unidades',price:36000}],featured:true,tag:'Para celebrar'},
  {id:'bombom-morango',name:'Bombom de morango',description:'Um morango envolvido em doçura. Um carinho em forma de bombom.',category:'bombons',price:1000,unit:'unidade',image:'bombons-morango.jpg',featured:true,tag:'Doce encontro'},
  // The first supplied photo stays fully visible, including both filled halves.
  {id:'bomba-ninho',name:'Bomba de Ninho com Nutella',description:'Uma combinação de Ninho e Nutella para quem adora um doce caprichado.',category:'bombons',price:2200,unit:'unidade',image:'bomba-ninho-nutella.jpg',imageLabel:'Bomba de Ninho cortada ao meio com recheio de Nutella',imageFit:'contain'}
];
export const formatMoney = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
export const normalise = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

/** Restore only recognised product/option combinations; stored prices are ignored. */
export function restoreCart(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0,100).flatMap(line => {
    const product = products.find(p => p.id === line?.id);
    if (!product) return [];
    const flavour = product.flavours?.includes(line.flavour) ? line.flavour : product.flavours?.[0] || '';
    const size = Number.isInteger(line.size) && product.sizes?.[line.size] ? line.size : 0;
    const quantity = Math.min(99,Math.max(1,Math.floor(Number(line.quantity)||1)));
    return [{id:product.id,flavour,size,quantity,note:typeof line.note==='string'?line.note.slice(0,300):''}];
  });
}
export const unitPrice = line => {const p=products.find(p=>p.id===line.id);return p.sizes?.[line.size]?.price??p.price;};
export const cartTotal = cart => cart.reduce((total,line)=>total+unitPrice(line)*line.quantity,0);
export function orderMessage(cart,note='') {
  const lines = cart.map(line => {
    const p=products.find(p=>p.id===line.id);
    const choice=[p.sizes?.[line.size]?.label,line.flavour].filter(Boolean).join(' · ');
    return `${line.quantity} × ${p.name}${choice?` (${choice})`:''} — ${formatMoney(unitPrice(line)*line.quantity)}${line.note?`\n   Observação: ${line.note}`:''}`;
  });
  return `Oi, Amabile! Gostaria de consultar este pedido:\n\n${lines.join('\n\n')}\n\nSubtotal dos produtos: ${formatMoney(cartTotal(cart))}${note.trim()?`\n\nObservações: ${note.trim()}`:''}\n\nPodemos confirmar disponibilidade, prazo, entrega ou retirada e pagamento?`;
}
