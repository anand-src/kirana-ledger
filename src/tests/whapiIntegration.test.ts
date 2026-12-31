import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isSeededDemoSaleId,
  normalizeIndianWhatsAppRecipient,
  validateSaleAndSettingsServerSide,
  WHAPI_TEXT_ENDPOINT,
  WhapiReceiptGateway,
} from '../server/whapiService';
import { Sale, ShopSettings } from '../types';
import { buildPlainTextReceipt } from '../utils/receiptAndExport';

const sampleSettings: ShopSettings = {
  shopName: 'Shree Ganesh Kirana & General Store',
  shopPhone: '+91 98201 12345',
  shopAddress: 'Shop 4, Tilak Road, Pune',
  currency: 'INR',
  defaultLowStockThreshold: 5,
  receiptFooterNote: 'Dhanyawad! Visit Again.',
  enableLowStockHighlight: true,
  defaultPaymentMethod: 'UPI',
  schemaVersion: 1,
};

const sampleSale: Sale = {
  id: 'INV-20261019-9001',
  items: [
    {
      productId: 'p-atta',
      productName: 'Aashirvaad Shudh Chakki Atta (5 kg)',
      sku: 'GRN-001',
      unit: 'packet',
      quantity: 2,
      unitCostPaise: 23500,
      unitPricePaise: 27000,
      lineTotalPaise: 54000,
      lineCostPaise: 47000,
    },
    {
      productId: 'p-rice',
      productName: 'Loose Kolam Rice',
      sku: 'GRN-002',
      unit: 'kg',
      quantity: 1.5,
      unitCostPaise: 4800,
      unitPricePaise: 6000,
      lineTotalPaise: 9000,
      lineCostPaise: 7200,
    },
  ],
  totalRevenuePaise: 63000,
  totalCogsPaise: 54200,
  grossProfitPaise: 8800,
  paymentMethod: 'UPI',
  customerPhone: '9876543210',
  status: 'COMPLETED',
  createdAt: '2026-10-19T08:30:00.000Z',
};

test('1. Valid 10-digit Indian phone and WHAPI_API_URL normalization for Whapi.Cloud', () => {
  const res = normalizeIndianWhatsAppRecipient('9876543210');
  assert.equal(res.valid, true);
  assert.equal(res.cleaned10Digit, '9876543210');
  assert.equal(res.whapiRecipient, '919876543210');
  assert.equal(WHAPI_TEXT_ENDPOINT, 'https://gate.whapi.cloud/messages/text');
});

test('2. +919876543210 and 919876543210 normalization for Whapi.Cloud', () => {
  const withPlus = normalizeIndianWhatsAppRecipient('+91 98765-43210');
  assert.equal(withPlus.valid, true);
  assert.equal(withPlus.cleaned10Digit, '9876543210');
  assert.equal(withPlus.whapiRecipient, '919876543210');

  const withCountryCode = normalizeIndianWhatsAppRecipient('919876543210');
  assert.equal(withCountryCode.valid, true);
  assert.equal(withCountryCode.cleaned10Digit, '9876543210');
  assert.equal(withCountryCode.whapiRecipient, '919876543210');
});

test('3. Invalid phone rejection on backend', () => {
  const empty = normalizeIndianWhatsAppRecipient('   ');
  assert.equal(empty.valid, false);

  const tooShort = normalizeIndianWhatsAppRecipient('987654321');
  assert.equal(tooShort.valid, false);

  const invalidStart = normalizeIndianWhatsAppRecipient('5123456789');
  assert.equal(invalidStart.valid, false);

  const nonNumeric = normalizeIndianWhatsAppRecipient('98765abcde');
  assert.equal(nonNumeric.valid, false);
});

test('4. Receipt message formatting contains all required retail fields', () => {
  const formatted = buildPlainTextReceipt(sampleSale, sampleSettings);

  assert.ok(formatted.includes('*Shree Ganesh Kirana & General Store*'));
  assert.ok(formatted.includes('Receipt No: INV-20261019-9001'));
  assert.ok(formatted.includes('Aashirvaad Shudh Chakki Atta (5 kg)'));
  assert.ok(formatted.includes('2 pkt x ₹270 = *₹540*'));
  assert.ok(formatted.includes('Loose Kolam Rice'));
  assert.ok(formatted.includes('1.5 kg x ₹60 = *₹90*'));
  assert.ok(formatted.includes('*TOTAL AMOUNT: ₹630*'));
  assert.ok(formatted.includes('Payment: UPI'));
  assert.ok(formatted.includes('Dhanyawad! Visit Again.'));
});

test('5. Server-side validation rejects tampered totals and seeded demo sales', () => {
  const tamperedLine: Sale = {
    ...sampleSale,
    items: [
      {
        ...sampleSale.items[0],
        lineTotalPaise: 100, // tampered!
      },
    ],
  };
  const check1 = validateSaleAndSettingsServerSide(tamperedLine, sampleSettings);
  assert.equal(check1.valid, false);
  assert.equal(check1.errorCode, 'TAMPERED_LINE_TOTAL');

  const tamperedTotal: Sale = {
    ...sampleSale,
    totalRevenuePaise: 1000, // does not match sum of lines (63000)
  };
  const check2 = validateSaleAndSettingsServerSide(tamperedTotal, sampleSettings);
  assert.equal(check2.valid, false);
  assert.equal(check2.errorCode, 'TAMPERED_SALE_TOTAL');

  assert.equal(isSeededDemoSaleId('INV-20250512-1001'), true);
  const seededCheck = validateSaleAndSettingsServerSide(
    { ...sampleSale, id: 'INV-20250512-1001' },
    sampleSettings
  );
  assert.equal(seededCheck.valid, false);
  assert.equal(seededCheck.errorCode, 'SEEDED_DEMO_SALE_BLOCKED');
});

test('6. Whapi request payload structure and successful response handling', async () => {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;

  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(
      JSON.stringify({
        sent: true,
        message: {
          id: 'whapi-msg-12345',
          status: 'sent',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const gateway = new WhapiReceiptGateway({
    getApiToken: () => 'test-secret-whapi-token',
    fetchFn: mockFetch,
  });

  // Register trusted sale first
  const reg = gateway.registerTrustedSale(sampleSale, sampleSettings);
  assert.equal(reg.success, true);

  const sendRes = await gateway.sendTextReceipt({
    saleId: sampleSale.id,
    recipientPhone: '+91 98765 43210',
  });

  assert.equal(sendRes.success, true);
  assert.equal(sendRes.httpStatus, 200);
  assert.equal(capturedUrl, WHAPI_TEXT_ENDPOINT);
  assert.ok(capturedInit);

  const headers = capturedInit.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer test-secret-whapi-token');
  assert.equal(headers['Content-Type'], 'application/json');

  const parsedBody = JSON.parse(String(capturedInit.body));
  assert.equal(parsedBody.to, '919876543210');
  assert.ok(parsedBody.body.includes('INV-20261019-9001'));
  assert.ok(parsedBody.body.includes('*TOTAL AMOUNT: ₹630*'));

  // Status must be 'accepted' (NOT 'delivered') when Whapi accepts the request
  assert.equal(sendRes.deliveryRecord?.status, 'accepted');
  assert.equal(sendRes.deliveryRecord?.whapiMessageId, 'whapi-msg-12345');

  // Webhook can later transition 'accepted' -> 'delivered'
  const wh = gateway.handleWebhookStatuses({
    statuses: [{ id: 'whapi-msg-12345', status: 'delivered' }],
  });
  assert.equal(wh.updatedCount, 1);
  assert.equal(gateway.getDeliveryRecord(sampleSale.id)?.status, 'delivered');
});

test('7. Failed Whapi response handling and safe retry without duplicating sale', async () => {
  let callCount = 0;
  const mockFetch: typeof fetch = async () => {
    callCount += 1;
    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          error: { code: 401, message: 'Unauthorized token' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        sent: true,
        message: { id: 'whapi-msg-retry-ok', status: 'pending' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const gateway = new WhapiReceiptGateway({
    getApiToken: () => 'token-123',
    fetchFn: mockFetch,
  });

  // First attempt fails with 401
  const firstAttempt = await gateway.sendTextReceipt({
    saleId: sampleSale.id,
    recipientPhone: '9876543210',
    sale: sampleSale,
    settings: sampleSettings,
  });

  assert.equal(firstAttempt.success, false);
  assert.equal(firstAttempt.httpStatus, 401);
  assert.equal(firstAttempt.errorCode, 'WHAPI_AUTH_FAILED');
  assert.equal(firstAttempt.deliveryRecord?.status, 'failed');
  assert.equal(firstAttempt.deliveryRecord?.attemptCount, 1);

  // Second attempt (retry) succeeds using the already-registered trusted sale
  const retryAttempt = await gateway.sendTextReceipt({
    saleId: sampleSale.id,
    recipientPhone: '9876543210',
    isRetry: true,
  });

  assert.equal(retryAttempt.success, true);
  assert.equal(retryAttempt.deliveryRecord?.status, 'accepted');
  assert.equal(retryAttempt.deliveryRecord?.attemptCount, 2);
});

test('8. Duplicate send prevention while a request is in flight or already accepted', async () => {
  let resolveFetch!: (value: Response) => void;
  const slowFetch: typeof fetch = () =>
    new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

  const gateway = new WhapiReceiptGateway({
    getApiToken: () => 'token-123',
    fetchFn: slowFetch,
  });

  gateway.registerTrustedSale(sampleSale, sampleSettings);

  // Start first send (remains in-flight)
  const firstPromise = gateway.sendTextReceipt({
    saleId: sampleSale.id,
    recipientPhone: '9876543210',
  });

  // Concurrent duplicate send for the same saleId is blocked immediately
  const duplicateWhileInFlight = await gateway.sendTextReceipt({
    saleId: sampleSale.id,
    recipientPhone: '9876543210',
  });

  assert.equal(duplicateWhileInFlight.success, false);
  assert.equal(duplicateWhileInFlight.httpStatus, 409);
  assert.equal(duplicateWhileInFlight.errorCode, 'DUPLICATE_SEND_IN_PROGRESS');

  // Complete first send
  resolveFetch(
    new Response(
      JSON.stringify({ sent: true, message: { id: 'msg-999', status: 'sent' } }),
      { status: 200 }
    )
  );
  const firstResult = await firstPromise;
  assert.equal(firstResult.success, true);

  // Accidental non-retry duplicate send to same number after acceptance is blocked
  const duplicateAfterSuccess = await gateway.sendTextReceipt({
    saleId: sampleSale.id,
    recipientPhone: '9876543210',
    isRetry: false,
  });
  assert.equal(duplicateAfterSuccess.success, false);
  assert.equal(duplicateAfterSuccess.httpStatus, 409);
  assert.equal(duplicateAfterSuccess.errorCode, 'ALREADY_SENT');
});

test('9. Netlify Function handler responds to /api/whatsapp/status and /api/sales/register', async () => {
  const { default: netlifyHandler } = await import('../../netlify/functions/api.ts');

  // Test GET /api/whatsapp/status
  const statusReq = new Request('https://kirana-ledger1.netlify.app/api/whatsapp/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const statusRes = await netlifyHandler(statusReq);
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(typeof statusData.configured, 'boolean');
  assert.equal(statusData.provider, 'whapi.cloud');

  // Test POST /api/sales/register
  const registerReq = new Request('https://kirana-ledger1.netlify.app/api/sales/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sale: sampleSale, settings: sampleSettings }),
  });
  const registerRes = await netlifyHandler(registerReq);
  assert.equal(registerRes.status, 200);
  const registerData = await registerRes.json();
  assert.equal(registerData.success, true);
  assert.equal(registerData.saleId, sampleSale.id);

  // Test CORS OPTIONS
  const optionsReq = new Request('https://kirana-ledger1.netlify.app/api/whatsapp/status', {
    method: 'OPTIONS',
  });
  const optionsRes = await netlifyHandler(optionsReq);
  assert.equal(optionsRes.status, 204);
});

