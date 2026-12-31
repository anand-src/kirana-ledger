import assert from 'node:assert/strict';
import test from 'node:test';
import { createWriteLock, checkQuote, checkProduct } from '../services/writeSafety';
import { createSeedData } from '../data/seedData';
import { processSaleCheckout } from '../services/businessEngine';

test('pending checkout blocks a second click until the original save settles', async () => {
  const run = createWriteLock();
  const changes: boolean[] = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const first = run(async () => {
    await pending;
    return { success: true, data: 'server-invoice' };
  }, (value) => changes.push(value));
  const second = await run(async () => assert.fail('duplicate submitted'), () => assert.fail());
  assert.equal(second.success, false);
  assert.deepEqual(changes, [true]);
  release();
  assert.equal((await first).data, 'server-invoice');
  assert.deepEqual(changes, [true, false]);
});

test('failed writes release the lock and allow a deliberate retry', async () => {
  const run = createWriteLock();
  const changes: boolean[] = [];
  const notify = (value: boolean) => changes.push(value);
  await assert.rejects(run(async () => { throw new Error('offline'); }, notify), /offline/);
  assert.equal((await run(async () => ({ success: false }), notify)).success, false);
  assert.equal((await run(async () => ({ success: true }), notify)).success, true);
  assert.deepEqual(changes, [true, false, true, false, true, false]);
});

test('inventory changes cannot overwrite concurrent stock or version changes', () => {
  const product = createSeedData().products[0];
  const current = { stock: product.stock, updatedAtIso: product.updatedAt };
  checkProduct(current, product);
  assert.throws(() => checkProduct(undefined, product));
  assert.throws(() => checkProduct({ ...current, stock: product.stock - 1 }, product));
  assert.throws(() => checkProduct({ ...current, updatedAtIso: 'different' }, product));
});

test('checkout rejects missing items and changed prices or units', () => {
  const state = createSeedData();
  const product = state.products.find((p) => !p.isArchived && p.stock >= 1)!;
  const items = processSaleCheckout(state, {
    items: [{ productId: product.id, quantity: 1 }], paymentMethod: 'Cash',
  }).data!.sale.items;
  checkQuote(product, items);
  assert.throws(() => checkQuote(product, []));
  assert.throws(() => checkQuote({ ...product, pricePaise: product.pricePaise + 1 }, items));
  assert.throws(() => checkQuote(product, [{ ...items[0], unit: product.unit === 'kg' ? 'litre' : 'kg' }]));
});
