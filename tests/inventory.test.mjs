/** Exercise Worker entry points against the real migration and SQLite SQL.
 * Node's in-memory database models D1's transactional batch semantics.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {products} from '../cardapio/catalog.mjs';
import worker from '../dist/server/index.js';

const migration = readFileSync(new URL('../drizzle/0000_stock_movements.sql', import.meta.url), 'utf8');
const origin = 'https://example.test';
const admin = {'oai-authenticated-user-id':'test-owner'};
const customer = {'oai-authenticated-user-id':'test-customer'};
const bridge = {authorization:'Bearer test-bridge'};

function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(migration);
  t.after(() => sqlite.close());

  function prepared(sql, bindings = []) {
    const statement = sqlite.prepare(sql);
    return {
      bind: (...values) => prepared(sql, values),
      first: () => statement.get(...bindings) ?? null,
      all: () => ({results:statement.all(...bindings)})
    };
  }
  return {
    prepare:prepared,
    batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const replies = statements.map(statement => statement.all());
        sqlite.exec('COMMIT');
        return replies;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

function fixture(t, settings = {}) {
  const env = {DB:database(t), STOCK_ADMIN_ID:'test-owner', STOCK_ADMIN_EMAIL:'owner@example.test', STOCK_BRIDGE_KEY:'test-bridge', ...settings};
  const request = (path, init) => worker.fetch(new Request(origin + path, init), env);
  async function run(command, id = crypto.randomUUID(), auth = admin, extra = {}) {
    const response = await request('/api/stock/command', {
      method:'POST',
      headers:{'content-type':'application/json', ...auth, ...extra},
      body:JSON.stringify({id, command})
    });
    return {status:response.status, ...await response.json()};
  }
  return {request, run};
}

test('counts begin unknown, are independent per flavour and come from one ledger for both box sizes', async t => {
  const {request,run} = fixture(t);
  const first = await (await request('/api/stock', {headers:admin})).json();
  assert.equal(first.items.length, 30);
  assert.ok(first.items.every(item => item.quantity === null));
  const chocolate = first.items.find(item => item.flavour === 'Brigadeiro (negrinho)');
  const pistachio = first.items.find(item => item.flavour === 'Pistache');
  assert.equal((await run('saldo ' + chocolate.sku)).quantity, null);
  assert.equal((await run('produzi ' + chocolate.sku + ' 25')).status, 409);
  assert.equal((await run('estoque negrinho 60')).quantity, 60);
  assert.equal((await run('vendi ' + chocolate.sku + ' 50')).quantity, 10);
  assert.equal((await run('saldo ' + pistachio.sku)).quantity, null);
  assert.equal((await run('estoque brownie tradicional 0')).quantity, 0);
  assert.equal((await run('produzi mais 10 brownies tradicionais')).quantity, 10);
  const end = await (await request('/api/stock', {headers:admin})).json();
  assert.equal(end.items.find(item => item.sku === chocolate.sku).quantity, 10);
});

test('the new brownie names select their own stock entries in WhatsApp commands', async t => {
  const {run} = fixture(t);
  for (const [name, sku] of [
    ['Blondie', 'brownie-blondie'],
    ['Brookie', 'brownie-brookie'],
    ['Brownie de confete', 'brownie-confete']
  ]) {
    const count = await run('estoque ' + name + ' 4', 'count-' + sku, bridge);
    assert.equal(count.status, 200, name);
    assert.equal(count.sku, sku, name);
    assert.equal(count.quantity, 4);
  }
  // The existing gourmet brigadeiro with a similar name keeps its own balance.
  const brigadeiro = await run('saldo brigadeiro confetes');
  assert.equal(brigadeiro.sku, 'brigadeiro-gourmet:confetes');
  assert.equal(brigadeiro.quantity, null);
});

test('duplicate messages preserve their original outcome, even after later movements', async t => {
  const {run,request} = fixture(t);
  await run('estoque brownie tradicional 10', 'opening');
  await run('vendi brownie tradicional 3', 'sale-1', bridge);
  const missing = await run('vendi brownie tradicional 9', 'sale-2', bridge);
  assert.equal(missing.status, 409);
  await run('produzi brownie tradicional 10', 'more');
  const replay = await run('vendi brownie tradicional 3', 'sale-1', bridge);
  assert.equal(replay.quantity, 7);
  assert.deepEqual(await run('vendi brownie tradicional 9', 'sale-2', bridge), missing);
  assert.equal((await run('vendi brownie tradicional 2', 'sale-1', bridge)).status, 409);
  assert.equal((await run('saldo brownie tradicional')).quantity, 17);
  const {movements} = await (await request('/api/stock/history', {headers:admin})).json();
  assert.deepEqual(movements.map(row => row.delta), [10,-3,null]);
});

test('only trusted administrators or the bridge can write and cross-origin browser writes are refused', async t => {
  const {run} = fixture(t);
  assert.equal((await run('estoque brownie tradicional 10', '1', {})).status, 403);
  assert.equal((await run('estoque brownie tradicional 10', '1', admin, {origin:'https://other.example'})).status, 403);
  assert.equal((await run('estoque brownie tradicional 10', '1', admin, {'content-type':'text/plain'})).status, 415);
  assert.equal((await run('estoque brownie tradicional 10', '1', {}, {'oai-authenticated-user-email':'OWNER@EXAMPLE.TEST', origin})).status, 200);
  assert.equal((await run('saldo brownie tradicional', '2', customer)).status, 403);
  assert.equal((await run('vendi brownie tradicional 1', '3', customer)).status, 403);
  assert.equal((await run('saldo brownie tradicional')).quantity, 10);
});

test('a second authorized email shares the stock panel with the original administrator', async t => {
  // All email headers here model the identity supplied by the Sites gateway.
  const original = {'oai-authenticated-user-email':'owner@example.test'};
  const second = {'oai-authenticated-user-email':'STORE@EXAMPLE.TEST'};
  const other = {'oai-authenticated-user-email':'bookstore@example.test'};
  const singleAdmin = fixture(t);
  assert.equal((await singleAdmin.request('/estoque/', {headers:second})).status, 403);

  const {request, run} = fixture(t, {STOCK_ADMIN_SECOND_EMAIL:'store@example.test'});
  assert.equal((await run('estoque brownie tradicional 8', 'count', original)).status, 200);
  assert.equal((await run('vendi brownie tradicional 2', 'sale', second)).status, 200);
  assert.equal((await run('vendi brownie tradicional 1', 'other-sale', other)).status, 403);
  for (const headers of [original, second]) {
    assert.equal((await request('/estoque/', {headers})).status, 200);
    const balances = await request('/api/stock', {headers});
    assert.equal(balances.status, 200);
    const {items} = await balances.json();
    assert.equal(items.find(item => item.sku === 'brownie-tradicional').quantity, 6);
    const history = await request('/api/stock/history', {headers});
    assert.equal(history.status, 200);
    assert.deepEqual((await history.json()).movements.map(move => move.quantity), [6,8]);
  }
});

test('unknown or ambiguous products and invalid counts never change any balance', async t => {
  const {run,request} = fixture(t);
  for (const cmd of [
    'estoque pistache 10', 'estoque brownie tradicional 2,5', 'estoque brownie tradicional -3',
    'vendi brownie tradicional 0', 'estoque brownie tradicional - 3', 'estoque brownie tradicional 9e8', 'estoque bolo 5',
    'estoque brownie tradicional 9007199254740992', 'estoque brownie tradicional 4\nvendi brownie tradicional 2'
  ]) {
    assert.equal((await run(cmd)).status, 400, cmd);
  }
  assert.equal((await run('estoque brownie tradicional 5', '')).status, 400);
  assert.ok((await (await request('/api/stock', {headers:admin})).json()).items.every(item => item.quantity === null));
});

test('anonymous visitors can load the menu and receive only availability for the fixed catalog offers', async t => {
  const {request,run} = fixture(t);
  assert.equal((await request('/')).status, 200);
  const availability = async () => {
    const response = await request('/api/availability');
    assert.equal(response.status, 200);
    return response.json();
  };
  const initial = await availability();
  assert.deepEqual(Object.keys(initial), ['items']);
  // An explicit response shape catches added balance, SKU or history fields.
  const catalogRows = products.flatMap(product => (product.flavours ?? ['']).map(flavour => ({
    productId:product.id, flavour, available:Array(product.sizes?.length ?? 1).fill(null)
  })));
  assert.deepEqual(initial.items, catalogRows);
  const brownie = rows => rows.find(item => item.productId === 'brownie-tradicional').available;
  const box = (rows, flavour) => rows.find(item => item.flavour === flavour).available;
  for (const [quantity, expected] of [[0,false],[1,true],[80,true]]) {
    assert.equal((await run('estoque brownie tradicional ' + quantity)).status, 200);
    assert.deepEqual(brownie((await availability()).items), [expected]);
  }
  for (const [quantity, expected] of [
    [0,[false,false]], [49,[false,false]], [50,[true,false]], [99,[true,false]], [100,[true,true]]
  ]) {
    assert.equal((await run('estoque negrinho ' + quantity)).status, 200);
    const {items} = await availability();
    assert.deepEqual(box(items, 'Brigadeiro (negrinho)'), expected);
    assert.deepEqual(box(items, 'Beijinho'), [null,null]);
  }
  // Counts within the same commercial band produce the very same public data.
  const previous = await availability();
  await run('produzi negrinho 840');
  await run('vendi brownie tradicional 79');
  assert.deepEqual(await availability(), previous);
});

test('only administration can read exact balances and movements', async t => {
  const {request,run} = fixture(t);
  await run('estoque brownie tradicional 16', 'opening', bridge);
  for (const path of ['/api/stock', '/api/stock/history']) {
    for (const [headers, status] of [[{},401],[customer,403],[bridge,403],[{authorization:'Bearer invalid'},403]]) {
      const response = await request(path, {headers});
      assert.equal(response.status, status, path);
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
      const data = await response.json();
      assert.ok(!('items' in data || 'movements' in data || 'quantity' in data));
    }
    assert.equal((await request(path, {headers:admin})).status, 200);
  }
  const {movements} = await (await request('/api/stock/history', {headers:admin})).json();
  assert.equal(movements[0].quantity, 16);
});

test('the Worker requires an administrator session for the dashboard and its files', async t => {
  const {request} = fixture(t);
  for (const path of ['/estoque','/estoque/','/estoque/index.html']) {
    const anonymous = await request(path);
    assert.equal(anonymous.status, 302, path);
    const login = new URL(anonymous.headers.get('location'), origin);
    assert.equal(login.origin, origin);
    assert.equal(login.pathname, '/signin-with-chatgpt');
    assert.equal(login.searchParams.get('return_to'), '/estoque/');
    assert.match(anonymous.headers.get('cache-control') ?? '', /no-store/);
    assert.equal((await request(path, {headers:customer})).status, 403);
  }
  for (const path of ['/estoque/admin.css','/estoque/admin.js']) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, {headers:customer})).status, 403);
    const asset = await request(path, {headers:admin});
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('cache-control') ?? '', /no-store/);
  }
  const dashboard = await request('/estoque/', {headers:admin});
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /id="stock-form"/);
  assert.match(dashboard.headers.get('cache-control') ?? '', /no-store/);
});
