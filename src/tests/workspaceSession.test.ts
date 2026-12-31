import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedData, isLegacyAutoSeededStore } from '../data/seedData';
import { processSaleCheckout } from '../services/businessEngine';
import { parseDraft, resolveRoute, routes, sessionKey } from '../services/workspaceSession';

test('all page links, history and trailing slashes resolve consistently', () => {
  for (const [page, path] of Object.entries(routes)) {
    assert.deepEqual(resolveRoute(path + '/'), { page, path, history: false });
  }
  assert.equal(resolveRoute('/pos/history').history, true);
  assert.equal(resolveRoute('/unknown').path, '/dashboard');
});

test('draft keys separate users, shops and local data', () => {
  const keys = [sessionKey('one', 'user'), sessionKey('two', 'user'),
    sessionKey('one', 'another'), sessionKey(null, null)];
  assert.equal(new Set(keys).size, keys.length);
});

const draft = {
  cart: [{ productId: 'rice', rawInput: '0.250', quantity: 0.25 }],
  paymentMethod: 'Cash', phone: '', pending: true,
};

test('fractional quantities and pending checkout flag survive reload', () => {
  assert.deepEqual(parseDraft(JSON.stringify(draft)), draft);
});

test('unreadable, mismatched and duplicate bill lines are rejected', () => {
  assert.equal(parseDraft('{'), null);
  assert.equal(parseDraft(JSON.stringify({ ...draft, paymentMethod: 'unknown' })), null);
  assert.equal(parseDraft(JSON.stringify({ ...draft, cart: [...draft.cart, ...draft.cart] })), null);
  assert.equal(parseDraft(JSON.stringify({ ...draft, cart: [{ ...draft.cart[0], quantity: 10 }] })), null);
});

test('normal invoice IDs and edited sample catalogs are never automatically discarded', () => {
  const state = createSeedData();
  assert.equal(isLegacyAutoSeededStore(state), true);
  const product = state.products.find((entry) => entry.stock >= 1)!;
  product.id = 'shop-product';
  assert.equal(isLegacyAutoSeededStore(state), false);
  state.products = [product];
  const sale = processSaleCheckout(state, {
    items: [{ productId: product.id, quantity: 1 }], paymentMethod: 'Cash',
  }, new Date(2026, 11, 31));
  assert.match(sale.data!.sale.id, /^INV-2026/);
  assert.equal(isLegacyAutoSeededStore(sale.data!.state), false);
});
