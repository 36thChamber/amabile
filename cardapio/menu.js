/** Browser-only menu and shopping bag. Nothing is submitted automatically:
 * checkout opens a prefilled WhatsApp message for the visitor to review/send.
 * The shared inventory describes availability. The bag stays on this device.
 */
import {WHATSAPP,categories,products,formatMoney,normalise,restoreCart,unitPrice,cartTotal,orderMessage} from './catalog.mjs';
const $ = selector => document.querySelector(selector);
const icons={
  bag:'<path d="M6 7h12l1 13H5L6 7Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  heart:'<path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 6l-1.1-1.2a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  chat:'<path d="M21 11.5a9 9 0 0 1-13.2 8L3 21l1.5-4.8A9 9 0 1 1 21 11.5Z"/><path d="M8 8c1 4 3 6 7 7l2-2-3-2-1 1-2-2 1-1-2-3-2 2Z"/>',
  gift:'<path d="M4 10h16v4H4zM6 14v7h12v-7M12 10v11"/><path d="M12 10S4 9 6 5c2-3 6 5 6 5Zm0 0s8-1 6-5c-2-3-6 5-6 5Z"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m5 12 4 4L19 6"/>'
};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const escapeHTML=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let cart=[];
try {cart=restoreCart(JSON.parse(localStorage.getItem('amabile-bag-v1')||'[]'));}catch{/* Private mode or corrupt local storage starts an empty, usable bag. */}
let selectedCategory='todos',activeProduct=null,selectedSize=0,selectedFlavour='',quantity=1,toastTimer;
let availabilityItems = [];
let stockRequest = null;

function optionAvailability(product, flavour, sizeIndex) {
  const item = availabilityItems.find(entry => entry.productId === product.id && entry.flavour === flavour);
  return item?.available?.[sizeIndex] ?? null;
}

function cardAvailability(product) {
  // The card summarises the smallest orderable option for each flavour.
  const statuses = (product.flavours || ['']).map(flavour => optionAvailability(product, flavour, 0));
  if (statuses.includes(true)) {
    return product.flavours ? 'Pronta entrega por sabor' : 'Pronta entrega';
  }
  return statuses.every(status => status === false) ? 'Sem pronta entrega' : 'Consulte a disponibilidade';
}

function updateStockLabels() {
  document.querySelectorAll('[data-stock-label]').forEach(element => {
    const product = products.find(item => item.id === element.dataset.stockLabel);
    const label = cardAvailability(product);
    element.textContent = label;
    element.hidden = !label;
  });
  if ($('#product-dialog').open) updateDialog();
}

async function refreshStock() {
  if (stockRequest) return;
  try {
    stockRequest = fetch('/api/availability', {cache: 'no-store'});
    const response = await stockRequest;
    if (!response.ok) throw new Error('Estoque indisponível');
    const data = await response.json();
    availabilityItems = Array.isArray(data.items) ? data.items : [];
  } catch {
    // Request confirmation when the status service cannot be reached.
    availabilityItems = [];
  } finally {
    stockRequest = null;
    updateStockLabels();
  }
}
function imageMarkup(p,cls='') {
  // Use the shop's logo for flavours awaiting their own product photo.
  if(!p.image)return `<img class="${cls}" src="../assets/images/logo-amabile.jpg" alt="Amabile Doces Artesanais" loading="lazy" width="400" height="400">`;
  if (p.imageCrop) {
    const {x, y, size, sourceWidth, sourceHeight} = p.imageCrop;
    // The inner viewport clips the group photo; the outer one fits that square
    // in both the portrait thumbnail and the wide product dialog.
    return `<svg width="100%" height="100%" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHTML(p.imageLabel || p.name)}">
      <svg width="${size}" height="${size}" overflow="hidden">
        <image x="${-x}" y="${-y}" width="${sourceWidth}" height="${sourceHeight}" href="../assets/images/${p.image}"/>
      </svg>
    </svg>`;
  }
  return `<img class="${p.imageFit==='contain'?'photo-contained ':''}${cls}" src="../assets/images/${p.image}" alt="${escapeHTML(p.imageLabel||p.name)}" loading="lazy" width="400" height="400">`;
}
function card(p,featured=false){
  const availability = cardAvailability(p);
  const stockLabel = `<p class="availability" data-stock-label="${p.id}" ${availability ? '' : 'hidden'}>${availability}</p>`;
  return featured?`<article class="featured-card"><button class="product-image" data-product="${p.id}" aria-label="Ver ${escapeHTML(p.name)}">${imageMarkup(p)}<span class="product-tag">${p.tag}</span></button><div class="product-body"><h3 class="product-name"><button data-product="${p.id}">${p.name}</button></h3><p class="product-description">${p.unit==='unidade'?'Unidade':p.unit}</p>${stockLabel}<div class="product-bottom"><span class="price">${p.sizes?'<small>A partir de </small>':''}${formatMoney(p.price)}</span><button class="add-button" data-product="${p.id}" aria-label="Adicionar ${escapeHTML(p.name)}">${icon('plus')}</button></div></div></article>`:
  `<article class="product-card"><div class="product-info"><h3 class="product-name"><button data-product="${p.id}">${p.name}</button></h3><p class="product-description">${p.description}</p>${stockLabel}<div class="product-bottom"><div class="price">${p.sizes?'<small>A partir de </small>':''}${formatMoney(p.price)}<small>${p.unit}</small></div><button class="add-button" data-product="${p.id}" aria-label="Adicionar ${escapeHTML(p.name)}">${icon('plus')}</button></div></div><button class="product-thumb" data-product="${p.id}" aria-label="Ver ${escapeHTML(p.name)}">${imageMarkup(p)}</button></article>`;
}
function renderMenu(){
  const query=normalise($('#menu-search').value.trim());
  const filtered=products.filter(p=>(selectedCategory==='todos'||p.category===selectedCategory)&&normalise([p.name,p.description,...p.flavours||[]].join(' ')).includes(query));
  let html='';
  if(!query&&selectedCategory==='todos')html=`<section class="menu-section" aria-labelledby="featured-title"><div class="section-header"><h3 id="featured-title">Um doce para cada vontade</h3><span>Qual vai ser o seu?</span></div><div class="featured-grid">${products.filter(p=>p.featured).map(p=>card(p,true)).join('')}</div></section>`;
  for(const [id,name] of Object.entries(categories)){
    const items=filtered.filter(p=>p.category===id);if(!items.length)continue;
    const sectionNote = id==='brownies' ? `${items.length} ${items.length===1?'sabor':'sabores'} · ${formatMoney(items[0].price)} a unidade`
      : id==='brigadeiros' ? 'Caixas de 50 ou 100 unidades' : 'Pequenas doses de felicidade';
    html+=`<section class="menu-section" aria-labelledby="section-${id}"><div class="section-header"><h3 id="section-${id}">${name}</h3><span>${sectionNote}</span></div><div class="product-grid">${items.map(p=>card(p)).join('')}</div></section>`;
  }
  $('#menu-results').innerHTML=html||'<div class="empty-cart"><span class="empty-icon">'+icon('search')+'</span><h3>Não encontramos esse docinho</h3><p>Tente outro sabor ou escolha outra categoria.</p><button id="clear-search" class="quiet-link">Limpar busca e ver todos</button></div>';
}
function updateDialog(){
  const price=activeProduct.sizes?.[selectedSize]?.price??activeProduct.price;
  $('#dialog-price').textContent=formatMoney(price)+(activeProduct.sizes?' por caixa':' por unidade');
  $('#dialog-quantity').textContent=quantity;
  $('#dialog-total').textContent=formatMoney(price*quantity);
  const available = optionAvailability(activeProduct, selectedFlavour, selectedSize);
  let status = 'Consulte a disponibilidade pelo WhatsApp.';
  if (available === true) status = 'Pronta entrega. Confirme a quantidade desejada pelo WhatsApp.';
  if (available === false) status = 'Sem pronta entrega. Consulte a Amabile sobre encomendas.';
  $('#dialog-stock').textContent = status;
  $('#quantity-minus').disabled=quantity===1;$('#quantity-plus').disabled=quantity===99;
}
function openProduct(id){
  activeProduct=products.find(p=>p.id===id);if(!activeProduct)return;
  selectedSize=0;selectedFlavour=activeProduct.flavours?.[0]||'';quantity=1;
  $('#dialog-title').textContent=activeProduct.name;$('#dialog-description').textContent=activeProduct.description;
  $('#dialog-category').textContent=categories[activeProduct.category];$('#dialog-photo').innerHTML=imageMarkup(activeProduct);
  $('#dialog-photo').classList.toggle('has-contained-photo',activeProduct.imageFit==='contain');
  if(activeProduct.image)$('#dialog-photo').insertAdjacentHTML('beforeend',`<span class="image-note">${escapeHTML(activeProduct.imageNote||'Foto da produção Amabile. A apresentação pode variar.')}</span>`);
  $('#item-note').value='';$('#dialog-error').hidden=true;
  $('#dialog-options').innerHTML=(activeProduct.sizes?`<fieldset><legend class="field-label">Escolha sua caixa</legend><div class="option-grid">${activeProduct.sizes.map((s,i)=>`<button class="option-button" type="button" data-size="${i}" aria-pressed="${i===0}">${s.label}<small>${formatMoney(s.price)}</small></button>`).join('')}</div></fieldset>`:'')+(activeProduct.flavours?`<fieldset><legend class="field-label">Escolha o sabor</legend><div class="option-grid flavours">${activeProduct.flavours.map((f,i)=>`<button class="option-button" type="button" data-flavour="${escapeHTML(f)}" aria-pressed="${i===0}">${f}</button>`).join('')}</div><p class="option-help">Quer combinar sabores? Deixe uma observação para confirmar com a Amabile.</p></fieldset>`:'');
  updateDialog();$('#product-dialog').showModal();document.body.classList.add('dialog-open');
}
function renderCart(){
  const count=cart.reduce((n,l)=>n+l.quantity,0);
  document.querySelectorAll('[data-cart-count]').forEach(el=>el.textContent=count);
  document.querySelector('.bag-button').setAttribute('aria-label',`Abrir sacola, ${count} ${count===1?'item':'itens'}`);
  $('#cart-content').innerHTML=cart.length?`<div class="cart-lines">${cart.map((line,i)=>{const p=products.find(p=>p.id===line.id);return `<div class="cart-line"><div class="line-name">${p.name}<button class="remove-line" data-remove="${i}" aria-label="Remover ${escapeHTML(p.name)}">${icon('close')}</button></div><p class="line-meta">${escapeHTML([p.sizes?.[line.size]?.label||'Unidade',line.flavour].filter(Boolean).join(' · '))}</p>${line.note?`<p class="line-meta line-note">${escapeHTML(line.note)}</p>`:''}<div class="line-bottom"><div class="stepper"><button data-change="${i}" data-delta="-1" aria-label="Diminuir quantidade de ${escapeHTML(p.name)}">−</button><output>${line.quantity}</output><button data-change="${i}" data-delta="1" ${line.quantity>=99?'disabled':''} aria-label="Aumentar quantidade de ${escapeHTML(p.name)}">+</button></div><strong>${formatMoney(unitPrice(line)*line.quantity)}</strong></div></div>`;}).join('')}</div>`:`<div class="empty-cart"><span class="empty-icon">${icon('bag')}</span><h3>Uma sacola de coisas boas</h3><p>Escolha seus docinhos favoritos.<br>O primeiro carinho começa aqui.</p><span class="empty-heart">♡</span></div>`;
  $('#cart-footer').hidden=!cart.length;$('.mobile-cart-bar').hidden=!cart.length;
  $('#cart-total').textContent=formatMoney(cartTotal(cart));$('#mobile-total').textContent=formatMoney(cartTotal(cart));
  updateCheckout();
  try{localStorage.setItem('amabile-bag-v1',JSON.stringify(cart));}catch{/* The menu remains usable if browser storage is unavailable. */}
}
function updateCheckout(){
  $('#checkout').href=cart.length?`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(orderMessage(cart,$('#order-note').value))}`:'#';
}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3000);}
function closeCart(){$('.cart-panel').classList.remove('mobile-open');document.body.classList.remove('cart-open');$('.cart-panel').removeAttribute('role');$('.cart-panel').removeAttribute('aria-modal');}
document.addEventListener('click',event=>{
  const productButton=event.target.closest('[data-product]');if(productButton){openProduct(productButton.dataset.product);return;}
  const category=event.target.closest('[data-category]');if(category){selectedCategory=category.dataset.category;document.querySelectorAll('[data-category]').forEach(b=>{b.classList.toggle('active',b===category);b.setAttribute('aria-pressed',String(b===category));});renderMenu();return;}
  if(event.target.closest('#clear-search')){$('#menu-search').value='';selectedCategory='todos';document.querySelectorAll('[data-category]').forEach(b=>{const selected=b.dataset.category==='todos';b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));});renderMenu();return;}
  const size=event.target.closest('[data-size]');if(size){selectedSize=Number(size.dataset.size);document.querySelectorAll('[data-size]').forEach(b=>b.setAttribute('aria-pressed',String(b===size)));updateDialog();return;}
  const flavour=event.target.closest('[data-flavour]');if(flavour){selectedFlavour=flavour.dataset.flavour;document.querySelectorAll('[data-flavour]').forEach(b=>b.setAttribute('aria-pressed',String(b===flavour)));updateDialog();return;}
  const remove=event.target.closest('[data-remove]');if(remove){cart.splice(Number(remove.dataset.remove),1);renderCart();return;}
  const change=event.target.closest('[data-change]');if(change){const i=Number(change.dataset.change);cart[i].quantity+=Number(change.dataset.delta);if(cart[i].quantity<=0)cart.splice(i,1);renderCart();return;}
  if(event.target.closest('[data-open-cart]')){if(matchMedia('(max-width: 900px)').matches){$('.cart-panel').classList.add('mobile-open');document.body.classList.add('cart-open');$('.cart-panel').setAttribute('role','dialog');$('.cart-panel').setAttribute('aria-modal','true');$('.cart-close').focus();}else{$('.cart-panel').scrollIntoView({behavior:'smooth',block:'start'});}return;}
  if(event.target.closest('[data-close-cart]'))closeCart();
});
$('#menu-search').addEventListener('input',renderMenu);$('#order-note').addEventListener('input',updateCheckout);
$('#quantity-minus').addEventListener('click',()=>{quantity=Math.max(1,quantity-1);updateDialog();});
$('#quantity-plus').addEventListener('click',()=>{quantity=Math.min(99,quantity+1);updateDialog();});
$('.dialog-close').addEventListener('click',()=>$('#product-dialog').close());
$('#product-dialog').addEventListener('close',()=>document.body.classList.remove('dialog-open'));
$('#product-dialog').addEventListener('click',event=>{if(event.target===$('#product-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
$('#product-form').addEventListener('submit',event=>{
  event.preventDefault();const note=$('#item-note').value.trim();
  const existing=cart.find(l=>l.id===activeProduct.id&&l.size===selectedSize&&l.flavour===selectedFlavour&&l.note===note);
  if(existing&&existing.quantity+quantity>99){$('#dialog-error').textContent='Para quantidades acima de 99, combine a encomenda pelo WhatsApp.';$('#dialog-error').hidden=false;return;}
  if(existing)existing.quantity+=quantity;else cart.push({id:activeProduct.id,size:selectedSize,flavour:selectedFlavour,quantity,note});
  renderCart();$('#product-dialog').close();toast('Um doce carinho adicionado à sacola.');
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')closeCart();
  if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)&&!$('#product-dialog').open){event.preventDefault();$('#menu-search').focus();}
  // Keep keyboard focus in the mobile bag while it is presented as a dialog.
  if(event.key==='Tab'&&$('.cart-panel').classList.contains('mobile-open')&&!$('#product-dialog').open){
    const focusable=[...$('.cart-panel').querySelectorAll('button:not([disabled]),a[href],textarea')].filter(el=>el.getClientRects().length);
    const first=focusable[0],last=focusable.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
});
matchMedia('(max-width: 900px)').addEventListener('change',event=>{if(!event.matches)closeCart();});
renderMenu();renderCart();
refreshStock();
window.addEventListener('focus', refreshStock);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshStock(); });
// Pick up production and sales recorded while a customer is browsing.
window.setInterval(() => { if (!document.hidden) refreshStock(); }, 30000);
