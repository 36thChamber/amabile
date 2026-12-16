/** Piece counts are shared by every box size of a given brigadeiro flavour.
 * The catalog remains the source of truth for sellable products and names.
 */
import { products, normalise } from '../cardapio/catalog.mjs';

function words(value) {
  return normalise(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map(word => ({brownies:'brownie', brigadeiros:'brigadeiro', tradicionais:'tradicional', bombas:'bomba', bombons:'bombom'})[word] ?? word)
    .join(' ');
}

const items = [];
const aliases = new Map();

function indexItem(item, names) {
  items.push(item);
  for (const name of [item.sku, item.label, ...names]) {
    const key = words(name);
    if (!key) continue;
    if (!aliases.has(key)) aliases.set(key, new Set());
    aliases.get(key).add(item);
  }
}

for (const product of products) {
  if (!product.flavours) {
    const short = product.name.replace(/^(brownie|bomba|bombom) (de )?/i, '');
    indexItem({sku:product.id, productId:product.id, flavour:'', label:product.name}, [short]);
    continue;
  }
  for (const flavour of product.flavours) {
    const sku = product.id + ':' + words(flavour).replaceAll(' ', '-');
    const label = product.name + ' · ' + flavour;
    const mainName = flavour.replace(/\s*\(.+\)$/, '');
    const nickname = flavour.match(/\((.+)\)$/)?.[1];
    const names = [flavour, mainName, nickname].filter(Boolean).flatMap(name =>
      [name, 'brigadeiro ' + name, product.name + ' ' + name]
    );
    indexItem({sku, productId:product.id, flavour, label}, names);
  }
}

class CommandError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function findItem(name) {
  const matches = [...(aliases.get(words(name)) ?? [])];
  if (!matches.length) {
    throw new CommandError('Produto ou sabor não encontrado. Use o nome que aparece no painel de estoque.');
  }
  if (matches.length !== 1) {
    throw new CommandError('Qual doce? Especifique o nome completo: ' + matches.map(item => item.label).join(' ou ') + '.');
  }
  return matches[0];
}

const syntax = 'Use “estoque brownie tradicional 20”, “produzi brownie tradicional 5”, “vendi brownie tradicional 2” ou “saldo brownie tradicional”.';

function parse(command) {
  if (typeof command !== 'string' || command.length > 320 || /[\r\n]/.test(command)) {
    throw new CommandError(syntax);
  }
  const prefix = /^#?(estoque|produzi|vendi|saldo)\s+(.+)$/i.exec(command.trim());
  if (!prefix) throw new CommandError(syntax);
  const operation = prefix[1].toLowerCase();
  const rest = prefix[2].trim();
  if (operation === 'saldo') return {operation, item:findItem(rest)};

  // Accept quantity either after the product or at the start of a phrase like
  // "produzi mais 5 brownies tradicionais". A box is never a count unit here.
  const trailing = /^(.+?)(?:\s*[:=]\s*|\s+)(\d+)$/.exec(rest);
  const leading = /^(?:mais\s+)?(\d+)\s+(.+)$/i.exec(rest);
  if ((!trailing && !leading) || /(?:^|\s)[+-]\s*\d+\s*$/.test(rest)) throw new CommandError(syntax);
  const digits = trailing ? trailing[2] : leading[1];
  const name = trailing ? trailing[1] : leading[2];
  const units = Number(digits);
  if (!Number.isSafeInteger(units) || (operation !== 'estoque' && units === 0)) {
    throw new CommandError('Informe uma quantidade inteira de doces. Para zerar um saldo, use “estoque”.');
  }
  return {operation, units, item:findItem(name)};
}

const bySku = new Map(items.map(item => [item.sku, item]));
const lastQuantity = "SELECT quantity FROM stock_movements WHERE sku = ? AND result = 'ok' ORDER BY sequence DESC LIMIT 1";

// SQLite serializes the read of the last balance and the insertion within this
// single write. The second statement in the D1 batch returns the original
// durable result on a duplicate id, including an earlier rejected sale.
const writeCommand = [
  'WITH previous AS (SELECT (' + lastQuantity + ') AS qty),',
  'args AS (SELECT ? AS op, ? AS units),',
  'movement AS (SELECT qty, op, units,',
  "  CASE op WHEN 'estoque' THEN units WHEN 'produzi' THEN qty + units ELSE qty - units END AS next",
  '  FROM previous CROSS JOIN args)',
  'INSERT INTO stock_movements(request_id, sku, operation, units, previous_quantity, quantity, result)',
  'SELECT ?, ?, op, units, qty, CASE WHEN next BETWEEN 0 AND 9007199254740991 THEN next END,',
  "  CASE WHEN next IS NULL THEN 'unknown' WHEN next < 0 THEN 'insufficient'",
  "       WHEN next > 9007199254740991 THEN 'overflow' ELSE 'ok' END",
  'FROM movement WHERE 1 ON CONFLICT(request_id) DO NOTHING'
].join('\n');

function messageFor(item, quantity) {
  if (quantity == null) return item.label + ' ainda está sem contagem.';
  return item.label + ' · ' + quantity + (quantity === 1 ? ' unidade.' : ' unidades.');
}

async function apply(db, input) {
  const {operation, units, item} = parse(input.command);
  if (operation === 'saldo') {
    const row = await db.prepare(lastQuantity).bind(item.sku).first();
    const quantity = row?.quantity ?? null;
    return {sku:item.sku, quantity, message:messageFor(item, quantity)};
  }
  if (typeof input.id !== 'string' || !/^[A-Za-z0-9_:@.-]{1,256}$/.test(input.id)) {
    throw new CommandError('A atualização precisa de um identificador válido.');
  }
  const [, lookup] = await db.batch([
    db.prepare(writeCommand).bind(item.sku, operation, units, input.id, item.sku),
    db.prepare('SELECT * FROM stock_movements WHERE request_id = ?').bind(input.id)
  ]);
  const row = lookup.results[0];
  if (row.sku !== item.sku || row.operation !== operation || row.units !== units) {
    throw new CommandError('Este identificador já foi usado para outra atualização.', 409);
  }
  if (row.result === 'unknown') {
    throw new CommandError('Faça a contagem inicial com “estoque ' + item.label + ' QUANTIDADE”.', 409);
  }
  if (row.result === 'insufficient') {
    throw new CommandError('Saldo insuficiente para essa venda. Saldo na tentativa: ' + row.previous_quantity + '.', 409);
  }
  if (row.result === 'overflow') throw new CommandError('O saldo ultrapassaria o limite numérico.', 409);
  return {sku:item.sku, quantity:row.quantity, message:'Estoque atualizado. ' + messageFor(item, row.quantity)};
}

async function readStock(db) {
  // At most one indexed lookup per current SKU, including items not counted yet.
  const marks = items.map(() => '(?)').join(', ');
  const sql = 'WITH catalog(sku) AS (VALUES ' + marks + ') SELECT catalog.sku, (' +
    "SELECT quantity FROM stock_movements s WHERE s.sku = catalog.sku AND s.result = 'ok' ORDER BY sequence DESC LIMIT 1" +
    ') AS quantity FROM catalog';
  const {results} = await db.prepare(sql).bind(...items.map(item => item.sku)).all();
  const quantities = new Map(results.map(row => [row.sku, row.quantity]));
  return {items:items.map(item => ({...item, quantity:quantities.get(item.sku) ?? null}))};
}

// Only the fixed catalog presentations can be checked in public. Arbitrary
// order quantities would let a visitor work out the private balance.
const servingSizes = new Map(products.map(product => [
  product.id, product.sizes?.map(size => Number.parseInt(size.label, 10)) ?? [1]
]));

async function readAvailability(db) {
  const stock = await readStock(db);
  return {items:stock.items.map(({productId, flavour, quantity}) => ({
    productId, flavour,
    available:servingSizes.get(productId).map(units => quantity === null ? null : quantity >= units)
  }))};
}

async function history(db) {
  const {results} = await db.prepare(
    "SELECT sku, operation, units, quantity, quantity - previous_quantity AS delta, created_at AS createdAt " +
    "FROM stock_movements WHERE result = 'ok' ORDER BY sequence DESC LIMIT 50"
  ).all();
  return {movements:results.map(row => ({...row, label:bySku.get(row.sku)?.label ?? row.sku}))};
}

export function adminAccessStatus(request, env) {
  // These headers must come from Sites dispatch; a local gateway must remove
  // client-supplied identity headers before injecting its own trusted identity.
  const id = request.headers.get('oai-authenticated-user-id');
  if (env.STOCK_ADMIN_ID && id === env.STOCK_ADMIN_ID) return 200;
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  // Keep each authorized email in its own secret so adding or revoking one
  // stock administrator does not require replacing the other account.
  const adminEmails = [env.STOCK_ADMIN_EMAIL, env.STOCK_ADMIN_SECOND_EMAIL];
  if (email && adminEmails.some(entry => entry?.trim().toLowerCase() === email)) return 200;
  return id || email || request.headers.has('authorization') ? 403 : 401;
}

function json(value, status = 200) {
  return Response.json(value, {status, headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
}

async function readCommand(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    throw new CommandError('Origem da atualização não permitida.', 403);
  }
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new CommandError('Envie a atualização como JSON.', 415);
  if (Number(request.headers.get('content-length')) > 4096) throw new CommandError('Comando longo demais.', 413);
  const body = await request.text();
  if (body.length > 4096) throw new CommandError('Comando longo demais.', 413);
  let input;
  try { input = JSON.parse(body); } catch { throw new CommandError('JSON inválido.'); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new CommandError('Comando inválido.');
  return input;
}

export async function handleInventory(request, env) {
  try {
    const path = new URL(request.url).pathname;
    if (path === '/api/availability' && request.method === 'GET') return json(await readAvailability(env.DB));
    if ((path === '/api/stock' || path === '/api/stock/history') && request.method === 'GET') {
      const status = adminAccessStatus(request, env);
      if (status !== 200) throw new CommandError('Acesso restrito à gestão da Amabile.', status);
      return json(path === '/api/stock' ? await readStock(env.DB) : await history(env.DB));
    }
    if (path === '/api/stock/command' && request.method === 'POST') {
      const service = env.STOCK_BRIDGE_KEY && request.headers.get('authorization') === 'Bearer ' + env.STOCK_BRIDGE_KEY;
      if (!service && adminAccessStatus(request, env) !== 200) throw new CommandError('Acesso restrito à gestão da Amabile.', 403);
      return json(await apply(env.DB, await readCommand(request)));
    }
    throw new CommandError('Rota de estoque não encontrada.', 404);
  } catch (error) {
    const known = error instanceof CommandError;
    const message = known ? error.message : 'O estoque está temporariamente indisponível. Tente novamente.';
    return json({error:message, message}, known ? error.status : 503);
  }
}
