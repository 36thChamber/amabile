/** Guard the owner's real prices and the order summary sent for confirmation.
 * Test catalog calculations directly; browser presentation is checked separately.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { products, restoreCart, unitPrice, cartTotal, orderMessage } from '../cardapio/catalog.mjs';

test('the menu offers nine brownies by the unit and the original brigadeiro choices', () => {
  const brownies = products.filter(product => product.category === 'brownies');
  assert.equal(brownies.length, 9);
  for (const brownie of brownies) {
    assert.equal(brownie.price, 1500, brownie.name);
    assert.equal(brownie.unit, 'unidade', brownie.name);
  }
  for (const id of ['brownie-blondie', 'brownie-brookie', 'brownie-confete']) {
    assert.ok(brownies.some(product => product.id === id), id);
  }
  const traditional = products.find(product => product.id === 'brigadeiro-tradicional');
  const gourmet = products.find(product => product.id === 'brigadeiro-gourmet');
  assert.deepEqual(traditional.sizes.map(size => size.price), [12000, 24000]);
  assert.deepEqual(gourmet.sizes.map(size => size.price), [18000, 36000]);
  assert.equal(traditional.flavours.length, 7);
  assert.equal(gourmet.flavours.length, 12);
  assert.ok(traditional.flavours.includes('Nesquick (bicho de pé)'));
  assert.ok(gourmet.flavours.includes('Romeu e Julieta'));
  assert.equal(products.find(product => product.id === 'bombom-morango').price, 1000);
  assert.equal(products.find(product => product.id === 'bomba-ninho').price, 2200);
});

test('a 100-unit gourmet box is priced as a box, using integer centavos', () => {
  const cart = restoreCart([{ id: 'brigadeiro-gourmet', flavour: 'Pistache', size: 1, quantity: 2 }, { id: 'brownie-nutella', quantity: 3 }]);
  assert.equal(unitPrice(cart[0]), 36000);
  assert.equal(cartTotal(cart), 76500);
  assert.equal(Number.isInteger(cartTotal(cart)), true);
});

test('restoration ignores manipulated stored prices and rejects unrecognised offers', () => {
  const cart = restoreCart([
    { id: 'brigadeiro-gourmet', flavour: 'Preço fictício', size: 88, quantity: 2.8, price: 1, note: 'a'.repeat(400) },
    { id: 'bombom-morango', quantity: 10000, price: -1000 },
    { id: 'produto-inventado', quantity: 1 }, null
  ]);
  assert.equal(cart.length, 2);
  assert.equal(cart[0].size, 0);
  assert.equal(cart[0].flavour, 'Ferrero Rocher');
  assert.equal(cart[0].quantity, 2);
  assert.equal(cart[0].note.length, 300);
  assert.equal(unitPrice(cart[0]), 18000);
  assert.equal(cart[1].quantity, 99);
  assert.equal(cartTotal(cart), 135000);
  assert.deepEqual(restoreCart({ id: 'brownie-tradicional' }), []);
});

test('WhatsApp summary carries choices and notes, leaving delivery and payment to confirmation', () => {
  const cart = restoreCart([{ id: 'brigadeiro-gourmet', flavour: 'Pistache', size: 1, quantity: 1, note: 'Para presente' }, { id: 'bombom-morango', quantity: 2 }]);
  const message = orderMessage(cart, '  Retirada na sexta  ');
  assert.match(message, /1 × Brigadeiros gourmet \(100 unidades · Pistache\)/);
  assert.match(message, /Observação: Para presente/);
  assert.match(message, /Subtotal dos produtos: R\$\s380,00/);
  assert.match(message, /Observações: Retirada na sexta/);
  assert.match(message, /confirmar disponibilidade, prazo, entrega ou retirada e pagamento/);
  assert.doesNotMatch(message, /frete grátis|taxa de entrega|pedido confirmado|pagamento aprovado/i);
});
