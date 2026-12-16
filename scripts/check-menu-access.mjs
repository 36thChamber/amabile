/** Check the deployed customer experience without a browser session or stock edits.
 * On a private rollout, Sites service access reaches the Worker without a user identity.
 */
import assert from 'node:assert/strict';
import { products } from '../cardapio/catalog.mjs';

const site = new URL(process.env.AMABILE_SITE_URL);
assert.ok(site.protocol === 'https:' && !site.username && !site.password, 'Informe a origem HTTPS do site.');
const headers = new Headers();
if (process.argv.includes('--service-access')) {
  assert.ok(site.hostname.endsWith('.chatgpt.site') && process.env.OAI_SITES_TOKEN, 'Confira a origem do Sites e a credencial de serviço.');
  headers.set('OAI-Sites-Authorization', 'Bearer ' + process.env.OAI_SITES_TOKEN);
}

function request(path, options) {
  return fetch(new URL(path, site), {headers, redirect:'manual', signal:AbortSignal.timeout(15000), ...options});
}

const menu = await request('/');
assert.equal(menu.status, 200, 'Abertura do cardápio');
assert.match(await menu.text(), /Amabile/);
const availability = await request('/api/availability');
assert.equal(availability.status, 200, 'Consulta pública de disponibilidade');
const data = await availability.json();
assert.deepEqual(Object.keys(data), ['items']);
const expectedItems = products.flatMap(product => (product.flavours ?? ['']).map(flavour => ({
  productId:product.id, flavour, options:product.sizes?.length ?? 1
})));
assert.equal(data.items.length, expectedItems.length);
for (const [index, item] of data.items.entries()) {
  const expected = expectedItems[index];
  assert.deepEqual(Object.keys(item).sort(), ['available','flavour','productId']);
  assert.equal(item.productId, expected.productId);
  assert.equal(item.flavour, expected.flavour);
  assert.ok(Array.isArray(item.available) && item.available.length === expected.options);
  assert.ok(item.available.every(flag => flag === null || typeof flag === 'boolean'));
}

const panel = await request('/estoque/');
assert.equal(panel.status, 302, 'Login da administração');
assert.equal(new URL(panel.headers.get('location'), site).href, new URL('/signin-with-chatgpt?return_to=%2Festoque%2F', site).href);
for (const path of ['/api/stock','/api/stock/history','/estoque/admin.js']) {
  assert.equal((await request(path)).status, 401, path);
}
// A balance inquiry exercises the same authorization as edits without changing stock.
const commandHeaders = new Headers(headers);
commandHeaders.set('Content-Type', 'application/json');
const command = await request('/api/stock/command', {
  method:'POST', headers:commandHeaders, body:JSON.stringify({command:'saldo brownie tradicional'})
});
assert.equal(command.status, 403, 'Comandos de estoque exigem autorização');
console.log('Cardápio e disponibilidade acessíveis. Painel, saldos, histórico e comandos protegidos.');
