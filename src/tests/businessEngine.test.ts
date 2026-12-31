import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDefaultSettings, CURRENT_SCHEMA_VERSION } from '../data/seedData';
import {
  addExpense,
  addProduct,
  adjustProductStock,
  calculateFinancialReport,
  deleteExpense,
  deleteProductSafely,
  processSaleCheckout,
  reverseSale,
  setProductArchived,
  updateExpense,
  updateProduct,
} from '../services/businessEngine';
import { StorageBackend, StorageRepository } from '../services/storageRepository';
import { DukaanStoreData } from '../types';
import {
  calculateLineAmountPaise,
  validateIndianMobileNumber,
  validateQuantity,
} from '../utils/moneyAndQuantity';
import { buildWhatsAppShareUrl } from '../utils/receiptAndExport';

function createEmptyStoreState(): DukaanStoreData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    products: [],
    stockAdjustments: [],
    sales: [],
    expenses: [],
    settings: createDefaultSettings(),
  };
}

class MockStorage implements StorageBackend {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe('DukaanDesk Business Engine & Integrity Suite', () => {
  it('1. Enforces fractional quantity rules for kg/litre and whole numbers for piece/packet/box', () => {
    // Discrete units reject decimals
    const pktDecimal = validateQuantity(1.5, 'packet');
    assert.equal(pktDecimal.valid, false);

    const pcWhole = validateQuantity(3, 'piece');
    assert.equal(pcWhole.valid, true);
    assert.equal(pcWhole.normalized, 3);

    // Weight & liquid units accept up to 3 decimal places
    const kgQuarter = validateQuantity(0.25, 'kg');
    assert.equal(kgQuarter.valid, true);
    assert.equal(kgQuarter.normalized, 0.25);

    const litreMilli = validateQuantity(1.125, 'litre');
    assert.equal(litreMilli.valid, true);
    assert.equal(litreMilli.normalized, 1.125);

    // Reject more than 3 decimal places
    const kgTooManyDecimals = validateQuantity(0.1256, 'kg');
    assert.equal(kgTooManyDecimals.valid, false);

    // Verify integer paise line calculation for fractional kg (0.25 kg @ ₹156.00/kg = ₹39.00 = 3900 paise)
    assert.equal(calculateLineAmountPaise(15600, 0.25), 3900);
  });

  it('2. Rejects duplicate SKUs (case-insensitive) and negative prices', () => {
    let state = createEmptyStoreState();
    const first = addProduct(state, {
      name: 'Tata Salt 1kg',
      sku: 'KIR-SALT-1K',
      category: 'Cooking Oil & Spices',
      unit: 'packet',
      costPaise: 2200,
      pricePaise: 2800,
      stock: 20,
      lowStockThreshold: 5,
    });
    assert.equal(first.success, true);
    state = first.data!.state;

    // Duplicate SKU with different casing must fail
    const dup = addProduct(state, {
      name: 'Other Salt',
      sku: 'kir-salt-1k',
      category: 'Cooking Oil & Spices',
      unit: 'packet',
      costPaise: 2000,
      pricePaise: 2500,
      stock: 10,
      lowStockThreshold: 5,
    });
    assert.equal(dup.success, false);
    assert.match(dup.error || '', /already assigned/i);

    // Negative price must fail
    const neg = addProduct(state, {
      name: 'Invalid Item',
      category: 'Snacks & Beverages',
      unit: 'packet',
      costPaise: 1000,
      pricePaise: -500,
      stock: 5,
      lowStockThreshold: 2,
    });
    assert.equal(neg.success, false);
  });

  it('3. Prevents overselling and leaves inventory completely untouched on failed multi-item checkout', () => {
    let state = createEmptyStoreState();
    const p1 = addProduct(state, {
      name: 'Loose Sugar',
      sku: 'SUGR-KG',
      category: 'Grains & Pulses',
      unit: 'kg',
      costPaise: 3800,
      pricePaise: 4400,
      stock: 5.5,
      lowStockThreshold: 2,
    });
    state = p1.data!.state;
    const sugarId = p1.data!.product.id;

    const p2 = addProduct(state, {
      name: 'Maggi 70g',
      sku: 'MAGG-70',
      category: 'Snacks & Beverages',
      unit: 'packet',
      costPaise: 1200,
      pricePaise: 1400,
      stock: 10,
      lowStockThreshold: 3,
    });
    state = p2.data!.state;
    const maggiId = p2.data!.product.id;

    // Attempt checkout where item 1 is valid (2.25 kg) but item 2 exceeds stock (12 packets > 10)
    const failedCheckout = processSaleCheckout(state, {
      paymentMethod: 'UPI',
      items: [
        { productId: sugarId, quantity: 2.25 },
        { productId: maggiId, quantity: 12 },
      ],
    });

    assert.equal(failedCheckout.success, false);
    assert.match(failedCheckout.error || '', /Insufficient stock/i);
    // Sugar stock in state must still be 5.5
    assert.equal(state.products.find((p) => p.id === sugarId)?.stock, 5.5);
  });

  it('4. Executes multi-item atomic checkout with fractional & discrete quantities and preserves historical cost', () => {
    let state = createEmptyStoreState();
    const saleDate = new Date('2026-10-19T10:00:00.000Z');

    const pSugar = addProduct(
      state,
      {
        name: 'Loose Sugar',
        category: 'Grains & Pulses',
        unit: 'kg',
        costPaise: 4000, // ₹40/kg
        pricePaise: 5000, // ₹50/kg
        stock: 10.0,
        lowStockThreshold: 2,
      },
      saleDate
    );
    state = pSugar.data!.state;
    const sugarId = pSugar.data!.product.id;

    const pTea = addProduct(
      state,
      {
        name: 'Red Label Tea',
        category: 'Snacks & Beverages',
        unit: 'packet',
        costPaise: 10000, // ₹100/pkt
        pricePaise: 13000, // ₹130/pkt
        stock: 8,
        lowStockThreshold: 2,
      },
      saleDate
    );
    state = pTea.data!.state;
    const teaId = pTea.data!.product.id;

    // Sell 1.25 kg Sugar (Rev: ₹62.50 = 6250p, Cost: ₹50.00 = 5000p) + 2 pkt Tea (Rev: ₹260 = 26000p, Cost: ₹200 = 20000p)
    const checkout = processSaleCheckout(
      state,
      {
        paymentMethod: 'UPI',
        customerPhone: '+91 9876543210',
        items: [
          { productId: sugarId, quantity: 1.25 },
          { productId: teaId, quantity: 2 },
        ],
      },
      saleDate
    );

    assert.equal(checkout.success, true);
    state = checkout.data!.state;

    // Verify exact stock deductions
    assert.equal(state.products.find((p) => p.id === sugarId)?.stock, 8.75);
    assert.equal(state.products.find((p) => p.id === teaId)?.stock, 6);

    // Verify revenue, COGS, and gross profit on sale record
    const completedSale = checkout.data!.sale;
    assert.equal(completedSale.totalRevenuePaise, 32250);
    assert.equal(completedSale.totalCogsPaise, 25000);
    assert.equal(completedSale.grossProfitPaise, 7250);

    // Now edit Sugar's purchase cost to ₹48.00 (4800p) and verify historical COGS does NOT change!
    const updatedSugar = updateProduct(state, sugarId, {
      name: 'Loose Sugar',
      category: 'Grains & Pulses',
      unit: 'kg',
      costPaise: 4800,
      pricePaise: 5500,
      lowStockThreshold: 2,
    });
    assert.equal(updatedSugar.success, true);
    state = updatedSugar.data!.state;

    const report = calculateFinancialReport(state, '2026-10-01', '2026-10-31');
    assert.equal(report.salesRevenuePaise, 32250);
    assert.equal(report.costOfGoodsSoldPaise, 25000); // Still 25000 paise from historical snapshot
    assert.equal(report.grossProfitPaise, 7250);
  });

  it('5. Safely reverses a sale, restores fractional & integer stock, and updates financial reports', () => {
    let state = createEmptyStoreState();
    const now = new Date('2026-10-19T12:00:00.000Z');
    const pOil = addProduct(
      state,
      {
        name: 'Mustard Oil Refill',
        category: 'Cooking Oil & Spices',
        unit: 'litre',
        costPaise: 12000,
        pricePaise: 15000,
        stock: 5.0,
        lowStockThreshold: 1.5,
      },
      now
    );
    state = pOil.data!.state;
    const oilId = pOil.data!.product.id;

    const saleRes = processSaleCheckout(
      state,
      {
        paymentMethod: 'Cash',
        items: [{ productId: oilId, quantity: 1.75 }],
      },
      now
    );
    assert.equal(saleRes.success, true);
    state = saleRes.data!.state;
    assert.equal(state.products.find((p) => p.id === oilId)?.stock, 3.25);

    // Reverse the sale
    const revRes = reverseSale(state, saleRes.data!.sale.id, 'Customer returned unopened bottle', now);
    assert.equal(revRes.success, true);
    state = revRes.data!.state;

    // Stock restored back to 5.0 L
    assert.equal(state.products.find((p) => p.id === oilId)?.stock, 5.0);
    assert.equal(revRes.data!.sale.status, 'REVERSED');

    // Report should show 0 revenue and 1 reversed sale
    const report = calculateFinancialReport(state, '2026-10-01', '2026-10-31');
    assert.equal(report.salesRevenuePaise, 0);
    assert.equal(report.completedSaleCount, 0);
    assert.equal(report.reversedSaleCount, 1);
  });

  it('6. Blocks permanent deletion of products with sales/adjustment history and supports archiving', () => {
    let state = createEmptyStoreState();
    const pUsed = addProduct(state, {
      name: 'Used Product',
      category: 'Dairy & Bakery',
      unit: 'packet',
      costPaise: 2500,
      pricePaise: 3000,
      stock: 10,
      lowStockThreshold: 2,
    });
    state = pUsed.data!.state;
    const usedId = pUsed.data!.product.id;

    const pUnused = addProduct(state, {
      name: 'Unused Product',
      category: 'Stationery & Misc',
      unit: 'piece',
      costPaise: 1000,
      pricePaise: 1500,
      stock: 0,
      lowStockThreshold: 2,
    });
    state = pUnused.data!.state;
    const unusedId = pUnused.data!.product.id;

    // Record a sale for pUsed
    const sale = processSaleCheckout(state, {
      paymentMethod: 'Cash',
      items: [{ productId: usedId, quantity: 1 }],
    });
    state = sale.data!.state;

    // Permanent delete on pUsed must be blocked
    const delUsed = deleteProductSafely(state, usedId);
    assert.equal(delUsed.success, false);
    assert.match(delUsed.error || '', /archive it instead/i);

    // Archiving pUsed succeeds and blocks it from new POS checkout
    const archived = setProductArchived(state, usedId, true);
    assert.equal(archived.success, true);
    state = archived.data!.state;

    const posOnArchived = processSaleCheckout(state, {
      paymentMethod: 'Cash',
      items: [{ productId: usedId, quantity: 1 }],
    });
    assert.equal(posOnArchived.success, false);
    assert.match(posOnArchived.error || '', /archived/i);

    // Permanent delete on unused product succeeds
    const delUnused = deleteProductSafely(state, unusedId);
    assert.equal(delUnused.success, true);
  });

  it('7. Updates Estimated Net Operating Profit across expense additions, edits, deletions, and date ranges', () => {
    let state = createEmptyStoreState();
    const saleDate = new Date(2026, 9, 15, 11, 0, 0); // 2026-10-15 local time

    const pItem = addProduct(
      state,
      {
        name: 'Basmati Rice',
        category: 'Grains & Pulses',
        unit: 'kg',
        costPaise: 8000,
        pricePaise: 10000,
        stock: 20,
        lowStockThreshold: 5,
      },
      saleDate
    );
    state = pItem.data!.state;

    // Sell 5 kg -> Revenue ₹500 (50000p), COGS ₹400 (40000p), Gross Profit ₹100 (10000p)
    const sale = processSaleCheckout(
      state,
      {
        paymentMethod: 'UPI',
        items: [{ productId: pItem.data!.product.id, quantity: 5 }],
      },
      saleDate
    );
    state = sale.data!.state;

    // Add an expense on 2026-10-15 of ₹40 (4000p) and another on 2026-09-10 of ₹200 (20000p)
    const exp1 = addExpense(state, {
      title: 'Mandi Transport',
      category: 'Transport',
      amountPaise: 4000,
      expenseDate: '2026-10-15',
    });
    state = exp1.data!.state;

    const expSept = addExpense(state, {
      title: 'Sept Rent',
      category: 'Rent',
      amountPaise: 20000,
      expenseDate: '2026-09-10',
    });
    state = expSept.data!.state;

    // October report should include only October's ₹40 expense -> Net Profit = 10000 - 4000 = 6000p
    const octReport = calculateFinancialReport(state, '2026-10-01', '2026-10-31');
    assert.equal(octReport.grossProfitPaise, 10000);
    assert.equal(octReport.recordedExpensesPaise, 4000);
    assert.equal(octReport.estimatedNetProfitPaise, 6000);

    // Edit October expense to ₹65 (6500p) -> Net Profit becomes 3500p
    const edited = updateExpense(state, exp1.data!.expense.id, {
      title: 'Mandi Transport Updated',
      category: 'Transport',
      amountPaise: 6500,
      expenseDate: '2026-10-15',
    });
    state = edited.data!.state;

    const octReportAfterEdit = calculateFinancialReport(state, '2026-10-01', '2026-10-31');
    assert.equal(octReportAfterEdit.recordedExpensesPaise, 6500);
    assert.equal(octReportAfterEdit.estimatedNetProfitPaise, 3500);

    // Delete October expense -> Net Profit returns to 10000p
    const deleted = deleteExpense(state, exp1.data!.expense.id);
    state = deleted.data!;
    const octReportAfterDelete = calculateFinancialReport(state, '2026-10-01', '2026-10-31');
    assert.equal(octReportAfterDelete.recordedExpensesPaise, 0);
    assert.equal(octReportAfterDelete.estimatedNetProfitPaise, 10000);
  });

  it('8. Initializes a clean empty store state without fake data, strips legacy auto-seeded records, and recovers safely from malformed storage', () => {
    const mockBackend = new MockStorage();
    const repo = new StorageRepository(mockBackend, 'test_dukaan_key');

    // 1. First launch initializes clean empty store data (no fake products, sales, or expenses)
    const initial = repo.loadOrInitialize();
    assert.equal(initial.products.length, 0);
    assert.equal(initial.sales.length, 0);
    assert.equal(initial.expenses.length, 0);
    assert.equal(repo.lastRecoveryWarning, null);

    // 2. Modify shop name and save; subsequent load preserves user changes
    initial.settings.shopName = 'Sharma General Store';
    repo.save(initial);
    const reloaded = repo.loadOrInitialize();
    assert.equal(reloaded.settings.shopName, 'Sharma General Store');

    // 3. Explicit demo reset loads sample catalog, and loadOrInitialize strips untouched legacy seed
    const seeded = repo.resetToDemoSeed();
    assert.ok(seeded.products.length > 0);
    const stripped = repo.loadOrInitialize();
    assert.equal(stripped.products.length, 0);

    // 4. Corrupt storage with invalid JSON; loadOrInitialize recovers safely without throwing
    mockBackend.setItem('test_dukaan_key', '{corrupted_json: true');
    const recovered = repo.loadOrInitialize();
    assert.ok(Array.isArray(recovered.products));
    assert.equal(recovered.products.length, 0);
    assert.ok(repo.lastRecoveryWarning !== null);
  });

  it('9. Generates URL-encoded WhatsApp receipt URLs, validates Indian mobile numbers, and labels Non-GST', () => {
    let state = createEmptyStoreState();
    const prod = addProduct(state, {
      name: 'Loose Toor Dal',
      category: 'Grains & Pulses',
      unit: 'kg',
      costPaise: 13000,
      pricePaise: 15000,
      stock: 10,
      lowStockThreshold: 2,
    });
    state = prod.data!.state;

    const sale = processSaleCheckout(state, {
      paymentMethod: 'UPI',
      items: [{ productId: prod.data!.product.id, quantity: 0.5 }],
    }).data!.sale;

    // Valid 10-digit Indian mobile
    const validShare = buildWhatsAppShareUrl(sale, state.settings, '98765 43210');
    assert.equal(validShare.valid, true);
    assert.equal(validShare.cleanedPhone, '9876543210');
    assert.ok(validShare.url.startsWith('https://wa.me/919876543210?text='));
    assert.match(validShare.messageText, /Non-GST/i);

    // Invalid Indian mobile (starts with 1 or wrong length)
    const invalidShare = buildWhatsAppShareUrl(sale, state.settings, '12345');
    assert.equal(invalidShare.valid, false);
    assert.equal(validateIndianMobileNumber('1234567890').valid, false);
  });

  it('10. Validates stock adjustments, split-line cart oversell protection, collision-free invoice IDs, and CSV exports', async () => {
    const {
      generateExpensesCsv,
      generateInventoryCsv,
      generateSalesReportCsv,
    } = await import('../utils/receiptAndExport');

    let state = createEmptyStoreState();
    const now = new Date('2026-10-19T14:00:00.000Z');

    const prod = addProduct(
      state,
      {
        name: 'Loose Basmati Rice',
        sku: 'RICE-01',
        category: 'Grains & Pulses',
        unit: 'kg',
        costPaise: 7500,
        pricePaise: 9000,
        stock: 4.0,
        lowStockThreshold: 2.0,
      },
      now
    );
    state = prod.data!.state;
    const riceId = prod.data!.product.id;

    // Adjust stock with a required reason (+1.25 kg -> 5.25 kg)
    const adj = adjustProductStock(
      state,
      {
        productId: riceId,
        newStock: 5.25,
        reason: 'Supplier Delivery',
        notes: 'Added loose sack',
      },
      now
    );
    assert.equal(adj.success, true);
    state = adj.data!.state;
    assert.equal(state.products.find((p) => p.id === riceId)?.stock, 5.25);

    // Split-line cart attempting to oversell (3.0 kg + 2.5 kg = 5.5 kg > 5.25 kg) must fail
    const splitOversell = processSaleCheckout(
      state,
      {
        paymentMethod: 'Cash',
        items: [
          { productId: riceId, quantity: 3.0 },
          { productId: riceId, quantity: 2.5 },
        ],
      },
      now
    );
    assert.equal(splitOversell.success, false);
    assert.equal(state.products.find((p) => p.id === riceId)?.stock, 5.25);

    // Split-line cart with negative line must fail immediately
    const splitNegative = processSaleCheckout(
      state,
      {
        paymentMethod: 'Cash',
        items: [
          { productId: riceId, quantity: 6.0 },
          { productId: riceId, quantity: -2.0 },
        ],
      },
      now
    );
    assert.equal(splitNegative.success, false);

    // Valid sale 1 and sale 2 produce distinct sequential invoice IDs
    const s1 = processSaleCheckout(
      state,
      { paymentMethod: 'Cash', items: [{ productId: riceId, quantity: 1.25 }] },
      now
    );
    assert.equal(s1.success, true);
    state = s1.data!.state;

    const s2 = processSaleCheckout(
      state,
      { paymentMethod: 'UPI', items: [{ productId: riceId, quantity: 0.5 }] },
      now
    );
    assert.equal(s2.success, true);
    state = s2.data!.state;
    assert.notEqual(s1.data!.sale.id, s2.data!.sale.id);
    assert.equal(state.products.find((p) => p.id === riceId)?.stock, 3.5);

    // Verify CSV exports contain headers and expected rows
    const report = calculateFinancialReport(state, '2026-10-01', '2026-10-31');
    const salesCsv = generateSalesReportCsv(state.sales, report);
    const invCsv = generateInventoryCsv(state.products);
    const expCsv = generateExpensesCsv(state.expenses);

    assert.match(salesCsv, /Receipt ID,Date & Time,Status,Payment Method/);
    assert.match(salesCsv, /Loose Basmati Rice/);
    assert.match(invCsv, /Product ID,Product Name,SKU \/ Barcode/);
    assert.match(invCsv, /RICE-01/);
    assert.match(expCsv, /Expense ID,Date,Title,Category,Amount \(INR\),Notes/);
  });
});
