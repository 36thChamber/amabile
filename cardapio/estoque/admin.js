/** Stock is counted in individual sweets. The server authorizes every edit,
 * and the same submission ID is reused if its response gets lost in transit.
 */
const $ = id => document.getElementById(id);
const formatNumber = new Intl.NumberFormat('pt-BR');
const formatDate = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
});
let items = [];
let loading = false;
let submitting = false;
let pending = null;

function amountText(amount) {
  if (amount === null) return 'Sem contagem';
  return amount === 1 ? '1 unidade' : `${formatNumber.format(amount)} unidades`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {cache: 'no-store', ...options});
  // A sign-in redirect can produce HTML with status 200 instead of API JSON.
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.error || 'Não foi possível consultar o servidor.');
    error.status = response.redirected && !data ? 401 : response.status;
    throw error;
  }
  return data;
}

function feedback(text, isError = false) {
  $('feedback').textContent = text;
  $('feedback').classList.toggle('error', isError);
}

function showAccessError(status) {
  $('workspace').hidden = true;
  $('access').hidden = false;
  $('login').hidden = status !== 401;
  $('access-message').textContent = status === 401
    ? 'Entre com a conta responsável pelo estoque da Amabile.'
    : status === 403
      ? 'Este estoque é restrito à conta autorizada pela Amabile.'
      : 'Estoque indisponível no momento. Tente atualizar os saldos.';
}

function updateSelection() {
  const item = items.find(row => row.sku === $('item').value);
  $('balance').textContent = item ? amountText(item.quantity) : '—';
}

function renderItems() {
  const selected = $('item').value;
  $('item').replaceChildren(...items.map(item => new Option(item.label, item.sku)));
  if (items.some(item => item.sku === selected)) $('item').value = selected;
  updateSelection();
  renderBalances();
}

const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function renderBalances() {
  const query = normalize($('search').value.trim());
  const matches = items.filter(item => normalize(item.label).includes(query));
  const list = document.createDocumentFragment();
  for (const item of matches) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.sku = item.sku;
    const label = document.createElement('span');
    label.textContent = item.label;
    const amount = document.createElement('strong');
    amount.textContent = amountText(item.quantity);
    if (item.quantity === null) amount.className = 'muted';
    button.append(label, amount);
    li.append(button);
    list.append(li);
  }
  $('balances').replaceChildren(list);
  $('no-matches').hidden = matches.length > 0;
}

function renderHistory(movements) {
  const list = document.createDocumentFragment();
  for (const move of movements) {
    const li = document.createElement('li');
    const description = document.createElement('div');
    description.textContent = move.label;
    const time = document.createElement('small');
    const date = new Date(move.createdAt);
    const dateLabel = Number.isNaN(date.getTime()) ? '' : formatDate.format(date);
    const adjustment = move.delta === null ? 'Contagem inicial'
      : move.delta === 0 ? 'Saldo conferido' : `${move.delta > 0 ? '+' : '−'}${formatNumber.format(Math.abs(move.delta))} un.`;
    time.textContent = [dateLabel, adjustment].filter(Boolean).join(' · ');
    description.append(time);
    const total = document.createElement('strong');
    total.textContent = amountText(move.quantity);
    li.append(description, total);
    list.append(li);
  }
  $('movements').replaceChildren(list);
  $('empty-history').hidden = movements.length > 0;
}

async function reload() {
  if (loading) return;
  loading = true;
  $('reload').disabled = true;
  try {
    const [stock, history] = await Promise.all([
      api('/api/stock'), api('/api/stock/history')
    ]);
    if (!Array.isArray(stock.items) || !Array.isArray(history.movements)) {
      throw new Error('Formato de estoque inesperado.');
    }
    items = stock.items;
    renderItems();
    renderHistory(history.movements);
    $('workspace').hidden = false;
    $('access').hidden = true;
  } catch (error) {
    showAccessError(error.status);
  } finally {
    loading = false;
    $('loading').hidden = true;
    $('reload').disabled = false;
    $('reload').hidden = false;
  }
}

$('item').addEventListener('change', updateSelection);
$('operation').addEventListener('change', () => {
  const mode = $('operation').value;
  $('quantity').min = mode === 'estoque' ? '0' : '1';
  $('quantity-label').textContent = {
    estoque: 'Novo saldo em unidades', produzi: 'Unidades produzidas', vendi: 'Unidades vendidas'
  }[mode];
});
$('balances').addEventListener('click', event => {
  const button = event.target.closest('button[data-sku]');
  if (!button) return;
  $('item').value = button.dataset.sku;
  updateSelection();
  $('quantity').focus();
});
$('search').addEventListener('input', renderBalances);
$('reload').addEventListener('click', reload);
window.addEventListener('focus', () => { if (!submitting) reload(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !submitting) reload(); });

$('stock-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting || loading) return;
  const quantity = $('quantity').valueAsNumber;
  if (!Number.isSafeInteger(quantity) || quantity < Number($('quantity').min)) {
    feedback('Informe uma quantidade inteira válida.', true);
    return;
  }
  const command = [ $('operation').value, $('item').value, quantity ].join(' ');
  if (pending?.command !== command) pending = {id: crypto.randomUUID(), command};
  submitting = true;
  $('save').disabled = true;
  $('reload').disabled = true;
  try {
    const data = await api('/api/stock/command', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(pending)
    });
    feedback(data.message);
    pending = null;
    $('quantity').value = '';
    await reload();
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      showAccessError(error.status);
    } else if (error.status >= 400 && error.status < 500) {
      feedback(error.message, true);
      pending = null;
    } else {
      feedback('O servidor não confirmou o movimento. Tente salvar a mesma operação novamente.', true);
    }
  } finally {
    submitting = false;
    $('save').disabled = false;
    $('reload').disabled = false;
  }
});

reload();
