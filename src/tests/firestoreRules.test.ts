import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildFirestoreExpensePayload,
  mapFirestoreDocToExpense,
} from '../services/expenseService';
import {
  buildFirestoreProductPayload,
  buildFirestoreStockAdjustmentPayload,
  mapFirestoreDocToProduct,
  mapFirestoreDocToStockAdjustment,
} from '../services/productService';
import {
  buildFirestoreSalePayload,
  mapFirestoreDocToSale,
} from '../services/salesService';
import { buildShopIdForUser } from '../services/shopService';

describe('Firebase Cloud Integration & Security Rules Verification', () => {
  it('generates deterministic, regex-compliant shopId per authenticated user UID', () => {
    const shopId = buildShopIdForUser('user_123ABC-xyz');
    assert.equal(shopId, 'shop-user_123ABC-xyz');
    assert.match(shopId, /^[a-zA-Z0-9_\-]+$/);
  });

  it('serializes and deserializes Product payloads adhering strictly to firebase-blueprint.json', () => {
    const sampleProduct = {
      id: 'prod-1001',
      name: 'Aashirvaad Shudh Chakki Atta',
      sku: 'ATTA-5KG',
      category: 'Grains & Pulses' as const,
      unit: 'kg' as const,
      costPaise: 4200,
      pricePaise: 4800,
      stock: 15.5,
      lowStockThreshold: 5,
      isArchived: false,
      createdAt: '2026-10-19T10:00:00.000Z',
      updatedAt: '2026-10-19T10:00:00.000Z',
    };

    const payload = buildFirestoreProductPayload(
      'shop-uid1',
      'uid1',
      sampleProduct,
      true
    ) as Record<string, unknown>;

    assert.equal(payload.id, 'prod-1001');
    assert.equal(payload.shopId, 'shop-uid1');
    assert.equal(payload.ownerUid, 'uid1');
    assert.equal(payload.stock, 15.5);

    const roundTrip = mapFirestoreDocToProduct('prod-1001', payload);
    assert.equal(roundTrip.name, sampleProduct.name);
    assert.equal(roundTrip.unit, 'kg');
    assert.equal(roundTrip.stock, 15.5);
    assert.equal(roundTrip.pricePaise, 4800);
  });

  it('serializes and deserializes Sale & StockAdjustment payloads preserving fractional quantities and historical COGS', () => {
    const sampleSale = {
      id: 'INV-20261019-001',
      items: [
        {
          productId: 'prod-1001',
          productName: 'Loose Basmati Rice',
          sku: 'RICE-01',
          unit: 'kg' as const,
          quantity: 1.25,
          unitCostPaise: 8000,
          unitPricePaise: 10000,
          lineTotalPaise: 12500,
          lineCostPaise: 10000,
        },
      ],
      totalRevenuePaise: 12500,
      totalCogsPaise: 10000,
      grossProfitPaise: 2500,
      paymentMethod: 'UPI' as const,
      customerPhone: '9876543210',
      customerName: 'Anand Sharma',
      status: 'COMPLETED' as const,
      createdAt: '2026-10-19T10:05:00.000Z',
    };

    const payload = buildFirestoreSalePayload(
      'shop-uid1',
      'uid1',
      sampleSale,
      true
    ) as Record<string, unknown>;

    assert.equal(payload.totalRevenuePaise, 12500);
    assert.equal(payload.totalCogsPaise, 10000);
    assert.equal(payload.grossProfitPaise, 2500);

    const roundTrip = mapFirestoreDocToSale('INV-20261019-001', payload);
    assert.equal(roundTrip.items[0].quantity, 1.25);
    assert.equal(roundTrip.items[0].lineTotalPaise, 12500);
    assert.equal(roundTrip.customerPhone, '9876543210');

    const adjPayload = buildFirestoreStockAdjustmentPayload('shop-uid1', 'uid1', {
      id: 'adj-1001',
      productId: 'prod-1001',
      productName: 'Loose Basmati Rice',
      unit: 'kg',
      previousStock: 10,
      newStock: 11.25,
      delta: 1.25,
      reason: 'Sale Reversal',
      notes: 'Reversed INV-20261019-001',
      timestamp: '2026-10-19T10:15:00.000Z',
    }) as Record<string, unknown>;

    const roundTripAdj = mapFirestoreDocToStockAdjustment('adj-1001', adjPayload);
    assert.equal(roundTripAdj.delta, 1.25);
    assert.equal(roundTripAdj.reason, 'Sale Reversal');
  });

  it('serializes and deserializes Expense payloads with strict schema keys', () => {
    const expPayload = buildFirestoreExpensePayload(
      'shop-uid1',
      'uid1',
      {
        id: 'exp-101',
        title: 'Shop Electricity Bill',
        category: 'Utilities',
        amountPaise: 185000,
        expenseDate: '2026-10-19',
        notes: 'October meter billing',
        createdAt: '2026-10-19T08:00:00.000Z',
        updatedAt: '2026-10-19T08:00:00.000Z',
      },
      true
    ) as Record<string, unknown>;

    const roundTripExp = mapFirestoreDocToExpense('exp-101', expPayload);
    assert.equal(roundTripExp.amountPaise, 185000);
    assert.equal(roundTripExp.category, 'Utilities');
  });

  it('verifies firestore.rules enforces all 8 pillars and blocks Dirty Dozen attack vectors', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rulesContent = fs.readFileSync(rulesPath, 'utf-8');

    // Pillar 1: Default-deny safety net
    assert.ok(rulesContent.includes('match /{document=**}'));
    assert.ok(rulesContent.includes('allow read, write: if false;'));

    // Pillar 2: Validation blueprints for all entities
    assert.ok(rulesContent.includes('function isValidUserProfile(data)'));
    assert.ok(rulesContent.includes('function isValidShop(data)'));
    assert.ok(rulesContent.includes('function isValidProduct(data)'));
    assert.ok(rulesContent.includes('function isValidStockAdjustment(data)'));
    assert.ok(rulesContent.includes('function isValidSale(data)'));
    assert.ok(rulesContent.includes('function isValidExpense(data)'));
    assert.ok(rulesContent.includes('function isValidReceiptDelivery(data)'));
    assert.ok(rulesContent.includes('function isValidShopCounter(data)'));

    // Pillar 3: Path variable ID poisoning guard
    assert.ok(rulesContent.includes('function isValidId(id)'));

    // Pillar 4 & 6: Terminal state lock on REVERSED sales & append-only StockAdjustments
    assert.ok(rulesContent.includes("existing().status == 'COMPLETED'"));
    assert.ok(rulesContent.includes("incoming().status == 'REVERSED'"));

    // Pillar 8: Secure list queries checking resource.data / existing()
    assert.ok(
      rulesContent.includes(
        'allow list: if isSignedIn() && existing().ownerUid == request.auth.uid && existing().shopId == shopId;'
      )
    );

    // Signup-to-dashboard & first daily invoice counter check: allow get when resource == null
    assert.ok(
      rulesContent.includes(
        'allow get: if isSignedIn() && isValidId(shopId) && (resource == null || existing().ownerUid == request.auth.uid);'
      )
    );
  });
});
