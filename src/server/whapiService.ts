import { PAYMENT_METHODS, PRODUCT_UNITS, ReceiptDeliveryRecord, Sale, ShopSettings, WhapiDeliveryStatus } from '../types';
import { calculateLineAmountPaise, validateIndianMobileNumber, validateQuantity } from '../utils/moneyAndQuantity';
import { buildPlainTextReceipt, isSeededDemoSaleId } from '../utils/receiptAndExport';

export function resolveWhapiBaseUrl(rawUrl?: string): string {
  const envUrl = typeof process !== 'undefined' && process?.env ? process.env.WHAPI_API_URL : undefined;
  const base = (rawUrl || envUrl || 'https://gate.whapi.cloud').trim();
  return base.replace(/\/+$/, '');
}

export const WHAPI_BASE_URL = resolveWhapiBaseUrl();
export const WHAPI_TEXT_ENDPOINT = `${WHAPI_BASE_URL}/messages/text`;

export { isSeededDemoSaleId };

/**
 * Validates and normalizes an Indian mobile number for Whapi.Cloud.
 * Whapi.Cloud requires the recipient `to` field in international format WITHOUT a leading plus sign
 * (e.g. "919876543210").
 */
export function normalizeIndianWhatsAppRecipient(rawPhone: string): {
  valid: boolean;
  cleaned10Digit: string;
  whapiRecipient: string;
  error?: string;
} {
  if (typeof rawPhone !== 'string' || !rawPhone.trim()) {
    return {
      valid: false,
      cleaned10Digit: '',
      whapiRecipient: '',
      error: 'Customer WhatsApp mobile number is required.',
    };
  }

  const check = validateIndianMobileNumber(rawPhone);
  if (!check.valid || !check.cleaned10Digit) {
    return {
      valid: false,
      cleaned10Digit: '',
      whapiRecipient: '',
      error:
        check.error ||
        'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    };
  }

  return {
    valid: true,
    cleaned10Digit: check.cleaned10Digit,
    whapiRecipient: `91${check.cleaned10Digit}`,
  };
}

export interface ServerReceiptPayload {
  saleId: string;
  recipientPhone: string;
  isRetry?: boolean;
  sale?: Sale;
  settings?: ShopSettings;
}

export interface ValidatedReceiptData {
  sale: Sale;
  settings: ShopSettings;
  cleaned10Digit: string;
  whapiRecipient: string;
  receiptBody: string;
}

/**
 * Validates and sanitizes a Sale and ShopSettings object on the server,
 * recomputing line-item totals and grand total in integer paise so client-supplied
 * totals are never blindly trusted.
 */
export function validateSaleAndSettingsServerSide(
  rawSale: unknown,
  rawSettings: unknown
): { valid: boolean; sale?: Sale; settings?: ShopSettings; error?: string; errorCode?: string } {
  if (!rawSale || typeof rawSale !== 'object') {
    return {
      valid: false,
      error: 'Trusted sale record is required to generate a receipt.',
      errorCode: 'MISSING_SALE_RECORD',
    };
  }

  const s = rawSale as Record<string, unknown>;
  const saleId = typeof s.id === 'string' ? s.id.trim() : '';
  if (!saleId || saleId.length > 64) {
    return {
      valid: false,
      error: 'Invalid invoice ID.',
      errorCode: 'INVALID_SALE_ID',
    };
  }

  if (isSeededDemoSaleId(saleId)) {
    return {
      valid: false,
      error:
        'Pre-loaded demo transactions cannot trigger live WhatsApp API messages. Create a new sale in POS to send a live receipt.',
      errorCode: 'SEEDED_DEMO_SALE_BLOCKED',
    };
  }

  if (s.status !== 'COMPLETED') {
    return {
      valid: false,
      error: 'Receipts can only be sent for completed sales. Reversed or failed sales cannot be sent.',
      errorCode: 'SALE_NOT_COMPLETED',
    };
  }

  const paymentMethod = s.paymentMethod as Sale['paymentMethod'];
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    return {
      valid: false,
      error: 'Invalid payment method on sale record.',
      errorCode: 'INVALID_PAYMENT_METHOD',
    };
  }

  if (!Array.isArray(s.items) || s.items.length === 0 || s.items.length > 100) {
    return {
      valid: false,
      error: 'Sale must contain at least one valid line item.',
      errorCode: 'INVALID_SALE_ITEMS',
    };
  }

  const validUnits = new Set(PRODUCT_UNITS.map((u) => u.value));
  let recomputedTotalRevenuePaise = 0;
  let recomputedTotalCogsPaise = 0;
  const validatedItems: Sale['items'] = [];

  for (const rawItem of s.items) {
    if (!rawItem || typeof rawItem !== 'object') {
      return {
        valid: false,
        error: 'Malformed sale line item.',
        errorCode: 'INVALID_SALE_ITEMS',
      };
    }
    const item = rawItem as Record<string, unknown>;
    const productName = typeof item.productName === 'string' ? item.productName.trim() : '';
    const unit = item.unit as Sale['items'][number]['unit'];
    if (!productName || !validUnits.has(unit)) {
      return {
        valid: false,
        error: 'Each sale item must have a valid product name and unit.',
        errorCode: 'INVALID_SALE_ITEMS',
      };
    }

    const qtyCheck = validateQuantity(Number(item.quantity), unit, {
      allowZero: false,
      fieldName: productName,
    });
    if (!qtyCheck.valid) {
      return {
        valid: false,
        error: qtyCheck.error || `Invalid quantity for ${productName}.`,
        errorCode: 'INVALID_ITEM_QUANTITY',
      };
    }

    const unitPricePaise = Number(item.unitPricePaise);
    const unitCostPaise = Number.isFinite(Number(item.unitCostPaise))
      ? Math.round(Number(item.unitCostPaise))
      : 0;
    if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
      return {
        valid: false,
        error: `Invalid unit price for ${productName}.`,
        errorCode: 'INVALID_ITEM_PRICE',
      };
    }

    const expectedLineTotalPaise = calculateLineAmountPaise(unitPricePaise, qtyCheck.normalized);
    const suppliedLineTotalPaise = Number(item.lineTotalPaise);

    if (
      !Number.isInteger(suppliedLineTotalPaise) ||
      suppliedLineTotalPaise !== expectedLineTotalPaise
    ) {
      return {
        valid: false,
        error: `Line total mismatch detected for "${productName}". Expected ${expectedLineTotalPaise} paise.`,
        errorCode: 'TAMPERED_LINE_TOTAL',
      };
    }

    const expectedLineCostPaise = calculateLineAmountPaise(unitCostPaise, qtyCheck.normalized);
    recomputedTotalRevenuePaise += expectedLineTotalPaise;
    recomputedTotalCogsPaise += expectedLineCostPaise;

    validatedItems.push({
      productId: typeof item.productId === 'string' ? item.productId : 'item',
      productName,
      sku: typeof item.sku === 'string' ? item.sku : undefined,
      unit,
      quantity: qtyCheck.normalized,
      unitCostPaise,
      unitPricePaise,
      lineTotalPaise: expectedLineTotalPaise,
      lineCostPaise: expectedLineCostPaise,
    });
  }

  const suppliedTotalRevenuePaise = Number(s.totalRevenuePaise);
  if (
    !Number.isInteger(suppliedTotalRevenuePaise) ||
    suppliedTotalRevenuePaise !== recomputedTotalRevenuePaise ||
    recomputedTotalRevenuePaise <= 0
  ) {
    return {
      valid: false,
      error: 'Sale total revenue does not match the sum of verified line items.',
      errorCode: 'TAMPERED_SALE_TOTAL',
    };
  }

  const rawShop =
    rawSettings && typeof rawSettings === 'object'
      ? (rawSettings as Record<string, unknown>)
      : {};

  const validatedSettings: ShopSettings = {
    shopName:
      typeof rawShop.shopName === 'string' && rawShop.shopName.trim()
        ? rawShop.shopName.trim().slice(0, 80)
        : 'Kirana Ledger Store',
    shopPhone:
      typeof rawShop.shopPhone === 'string' ? rawShop.shopPhone.trim().slice(0, 25) : '',
    shopAddress:
      typeof rawShop.shopAddress === 'string' ? rawShop.shopAddress.trim().slice(0, 140) : '',
    currency: 'INR',
    defaultLowStockThreshold: 5,
    receiptFooterNote:
      typeof rawShop.receiptFooterNote === 'string' && rawShop.receiptFooterNote.trim()
        ? rawShop.receiptFooterNote.trim().slice(0, 140)
        : 'Thank you for shopping with us!',
    enableLowStockHighlight: true,
    defaultPaymentMethod: 'UPI',
    schemaVersion: 1,
  };

  const validatedSale: Sale = {
    id: saleId,
    items: validatedItems,
    totalRevenuePaise: recomputedTotalRevenuePaise,
    totalCogsPaise: recomputedTotalCogsPaise,
    grossProfitPaise: recomputedTotalRevenuePaise - recomputedTotalCogsPaise,
    paymentMethod,
    customerPhone: typeof s.customerPhone === 'string' ? s.customerPhone : undefined,
    status: 'COMPLETED',
    createdAt:
      typeof s.createdAt === 'string' && !Number.isNaN(new Date(s.createdAt).getTime())
        ? s.createdAt
        : new Date().toISOString(),
  };

  return {
    valid: true,
    sale: validatedSale,
    settings: validatedSettings,
  };
}

export interface WhapiSendResult {
  httpStatus: number;
  success: boolean;
  deliveryRecord?: ReceiptDeliveryRecord;
  error?: string;
  errorCode?: string;
}

export interface WhapiGatewayOptions {
  getApiToken?: () => string | undefined;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  rateLimitMaxPerMinute?: number;
}

/**
 * Modular server-side gateway for Whapi.Cloud receipt delivery.
 * Supports text receipts via POST https://gate.whapi.cloud/messages/text and
 * defines a clean extension point for future PDF document receipts.
 */
export class WhapiReceiptGateway {
  private trustedSales = new Map<string, { sale: Sale; settings: ShopSettings }>();
  private deliveryRecords = new Map<string, ReceiptDeliveryRecord>();
  private inFlightSaleIds = new Set<string>();
  private ipRequestTimestamps = new Map<string, number[]>();

  private getApiToken: () => string | undefined;
  private fetchFn: typeof fetch;
  private timeoutMs: number;
  private rateLimitMaxPerMinute: number;

  constructor(options: WhapiGatewayOptions = {}) {
    this.getApiToken =
      options.getApiToken ||
      (() => {
        const token = typeof process !== 'undefined' && process?.env ? process.env.WHAPI_API_TOKEN : undefined;
        return token && token.trim().length > 0 ? token.trim() : undefined;
      });
    this.fetchFn = options.fetchFn || globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 12000;
    this.rateLimitMaxPerMinute = options.rateLimitMaxPerMinute ?? 20;
  }

  public isConfigured(): boolean {
    const token = this.getApiToken();
    return Boolean(token && token.length > 0);
  }

  /**
   * Registers a completed sale in the server's trusted sale store so subsequent
   * receipt sends can load the verified sale record by saleId.
   */
  public registerTrustedSale(
    rawSale: unknown,
    rawSettings: unknown
  ): { success: boolean; saleId?: string; error?: string; errorCode?: string } {
    const check = validateSaleAndSettingsServerSide(rawSale, rawSettings);
    if (!check.valid || !check.sale || !check.settings) {
      return {
        success: false,
        error: check.error,
        errorCode: check.errorCode,
      };
    }
    this.trustedSales.set(check.sale.id, {
      sale: check.sale,
      settings: check.settings,
    });
    return { success: true, saleId: check.sale.id };
  }

  public getDeliveryRecord(saleId: string): ReceiptDeliveryRecord | undefined {
    return this.deliveryRecords.get(saleId);
  }

  private checkRateLimit(clientKey: string): boolean {
    const now = Date.now();
    const windowStart = now - 60_000;
    const recent = (this.ipRequestTimestamps.get(clientKey) || []).filter(
      (ts) => ts > windowStart
    );
    if (recent.length >= this.rateLimitMaxPerMinute) {
      this.ipRequestTimestamps.set(clientKey, recent);
      return false;
    }
    recent.push(now);
    this.ipRequestTimestamps.set(clientKey, recent);
    return true;
  }

  /**
   * Sends an itemized plain-text receipt via Whapi.Cloud POST /messages/text.
   */
  public async sendTextReceipt(
    payload: ServerReceiptPayload,
    clientIp = 'local'
  ): Promise<WhapiSendResult> {
    // 1. Check rate limit
    if (!this.checkRateLimit(clientIp)) {
      return {
        httpStatus: 429,
        success: false,
        error: 'Too many WhatsApp receipt requests. Please wait a minute before trying again.',
        errorCode: 'RATE_LIMITED',
      };
    }

    const saleId = typeof payload?.saleId === 'string' ? payload.saleId.trim() : '';
    if (!saleId) {
      return {
        httpStatus: 400,
        success: false,
        error: 'Sale ID is required.',
        errorCode: 'MISSING_SALE_ID',
      };
    }

    if (isSeededDemoSaleId(saleId)) {
      return {
        httpStatus: 400,
        success: false,
        error:
          'Pre-loaded demo transactions cannot send live WhatsApp messages. Record a new sale in POS to send a live receipt.',
        errorCode: 'SEEDED_DEMO_SALE_BLOCKED',
      };
    }

    // 2. Check concurrent duplicate in-flight lock
    if (this.inFlightSaleIds.has(saleId)) {
      return {
        httpStatus: 409,
        success: false,
        error: `A WhatsApp receipt request for ${saleId} is already in progress.`,
        errorCode: 'DUPLICATE_SEND_IN_PROGRESS',
      };
    }

    // 3. Validate & normalize Indian mobile number on the backend
    const phoneCheck = normalizeIndianWhatsAppRecipient(payload.recipientPhone);
    if (!phoneCheck.valid) {
      return {
        httpStatus: 400,
        success: false,
        error: phoneCheck.error,
        errorCode: 'INVALID_PHONE_NUMBER',
      };
    }

    // 4. Prevent accidental duplicate sends to the same number when already accepted/delivered
    const existingRecord = this.deliveryRecords.get(saleId);
    if (
      existingRecord &&
      (existingRecord.status === 'accepted' || existingRecord.status === 'delivered') &&
      existingRecord.normalizedRecipient === phoneCheck.whapiRecipient &&
      !payload.isRetry
    ) {
      return {
        httpStatus: 409,
        success: false,
        deliveryRecord: existingRecord,
        error: `Receipt for ${saleId} was already accepted by WhatsApp Gateway for +91 ${phoneCheck.cleaned10Digit}.`,
        errorCode: 'ALREADY_SENT',
      };
    }

    // 5. Load trusted sale from server memory first; otherwise validate & register payload
    let trusted = this.trustedSales.get(saleId);
    if (!trusted) {
      const validation = validateSaleAndSettingsServerSide(payload.sale, payload.settings);
      if (!validation.valid || !validation.sale || !validation.settings) {
        return {
          httpStatus: 400,
          success: false,
          error: validation.error || 'Invalid sale receipt data.',
          errorCode: validation.errorCode || 'INVALID_SALE_DATA',
        };
      }
      if (validation.sale.id !== saleId) {
        return {
          httpStatus: 400,
          success: false,
          error: 'Sale ID mismatch in request payload.',
          errorCode: 'SALE_ID_MISMATCH',
        };
      }
      trusted = { sale: validation.sale, settings: validation.settings };
      this.trustedSales.set(saleId, trusted);
    }

    // 6. Verify server-side secret configuration
    const token = this.getApiToken();
    if (!token) {
      return {
        httpStatus: 503,
        success: false,
        error:
          'Whapi.Cloud API token (WHAPI_API_TOKEN) is not configured on the server. Configure WHAPI_API_TOKEN in the backend environment to enable direct WhatsApp sending.',
        errorCode: 'WHAPI_NOT_CONFIGURED',
      };
    }

    // 7. Build canonical receipt body on the server
    const receiptBody = buildPlainTextReceipt(trusted.sale, trusted.settings);
    const attemptCount = (existingRecord?.attemptCount || 0) + 1;
    const nowIso = new Date().toISOString();

    this.inFlightSaleIds.add(saleId);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const endpointUrl = `${resolveWhapiBaseUrl()}/messages/text`;
      const response = await this.fetchFn(endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: phoneCheck.whapiRecipient,
          body: receiptBody,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      let responseData: Record<string, unknown> = {};
      try {
        responseData = (await response.json()) as Record<string, unknown>;
      } catch {
        responseData = {};
      }

      if (!response.ok) {
        const apiErrorObj =
          responseData.error && typeof responseData.error === 'object'
            ? (responseData.error as Record<string, unknown>)
            : null;
        const upstreamMsg =
          (apiErrorObj && typeof apiErrorObj.message === 'string' && apiErrorObj.message) ||
          (typeof responseData.message === 'string' && responseData.message) ||
          '';

        let errorCode = 'WHAPI_HTTP_ERROR';
        let userMessage = 'Failed to send receipt via Whapi.Cloud.';

        if (response.status === 401 || response.status === 403) {
          errorCode = 'WHAPI_AUTH_FAILED';
          userMessage =
            'Whapi.Cloud authentication failed. Verify that WHAPI_API_TOKEN on the server is valid and your Whapi channel is authorized.';
        } else if (response.status === 429) {
          errorCode = 'WHAPI_RATE_LIMIT';
          userMessage =
            'Whapi.Cloud rate limit reached. Please wait a moment before retrying.';
        } else if (response.status === 400 || response.status === 404 || response.status === 422) {
          errorCode = 'WHAPI_INVALID_RECIPIENT';
          userMessage = upstreamMsg
            ? `Whapi.Cloud rejected the recipient or request: ${upstreamMsg}`
            : 'Whapi.Cloud rejected the recipient number. Check that the number is registered on WhatsApp.';
        } else {
          userMessage = upstreamMsg
            ? `Whapi.Cloud error (${response.status}): ${upstreamMsg}`
            : `Whapi.Cloud returned HTTP ${response.status}.`;
        }

        const failedRecord: ReceiptDeliveryRecord = {
          saleId,
          recipientPhone: phoneCheck.cleaned10Digit,
          normalizedRecipient: phoneCheck.whapiRecipient,
          status: 'failed',
          attemptCount,
          lastAttemptAt: nowIso,
          errorMessage: userMessage,
          errorCode,
        };
        this.deliveryRecords.set(saleId, failedRecord);

        return {
          httpStatus: response.status >= 400 && response.status < 600 ? response.status : 502,
          success: false,
          deliveryRecord: failedRecord,
          error: userMessage,
          errorCode,
        };
      }

      // Extract message ID and delivery status from Whapi response
      const messageObj =
        responseData.message && typeof responseData.message === 'object'
          ? (responseData.message as Record<string, unknown>)
          : null;
      const whapiMessageId =
        (messageObj && typeof messageObj.id === 'string' && messageObj.id) ||
        (typeof responseData.id === 'string' && responseData.id) ||
        undefined;
      const rawStatus =
        (messageObj && typeof messageObj.status === 'string' && messageObj.status.toLowerCase()) ||
        (typeof responseData.status === 'string' && responseData.status.toLowerCase()) ||
        '';

      // CRITICAL: Do not mark as 'delivered' merely because the API accepted the request.
      // Only mark 'delivered' if Whapi explicitly reports status === 'delivered' or 'read'.
      const mappedStatus: WhapiDeliveryStatus =
        rawStatus === 'delivered' || rawStatus === 'read' ? 'delivered' : 'accepted';

      const successRecord: ReceiptDeliveryRecord = {
        saleId,
        recipientPhone: phoneCheck.cleaned10Digit,
        normalizedRecipient: phoneCheck.whapiRecipient,
        status: mappedStatus,
        whapiMessageId,
        attemptCount,
        lastAttemptAt: nowIso,
      };
      this.deliveryRecords.set(saleId, successRecord);

      return {
        httpStatus: 200,
        success: true,
        deliveryRecord: successRecord,
      };
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const isAbort =
        err instanceof Error && (err.name === 'AbortError' || err.message.includes('abort'));
      const errorCode = isAbort ? 'WHAPI_TIMEOUT' : 'WHAPI_NETWORK_ERROR';
      const userMessage = isAbort
        ? 'Request to Whapi.Cloud timed out. Check connection or retry.'
        : 'Network error while connecting to Whapi.Cloud gateway.';

      const failedRecord: ReceiptDeliveryRecord = {
        saleId,
        recipientPhone: phoneCheck.cleaned10Digit,
        normalizedRecipient: phoneCheck.whapiRecipient,
        status: 'failed',
        attemptCount,
        lastAttemptAt: nowIso,
        errorMessage: userMessage,
        errorCode,
      };
      this.deliveryRecords.set(saleId, failedRecord);

      return {
        httpStatus: 502,
        success: false,
        deliveryRecord: failedRecord,
        error: userMessage,
        errorCode,
      };
    } finally {
      this.inFlightSaleIds.delete(saleId);
    }
  }

  /**
   * Processes incoming Whapi.Cloud delivery status webhook events (`statuses` array)
   * to transition an 'accepted' message to 'delivered' or 'failed' when supported.
   */
  public handleWebhookStatuses(payload: unknown): { updatedCount: number } {
    if (!payload || typeof payload !== 'object') return { updatedCount: 0 };
    const body = payload as Record<string, unknown>;
    const statuses = Array.isArray(body.statuses) ? body.statuses : [];
    let updatedCount = 0;

    for (const entry of statuses) {
      if (!entry || typeof entry !== 'object') continue;
      const st = entry as Record<string, unknown>;
      const msgId = typeof st.id === 'string' ? st.id : '';
      const rawStatus = typeof st.status === 'string' ? st.status.toLowerCase() : '';
      if (!msgId || !rawStatus) continue;

      for (const [saleId, record] of this.deliveryRecords.entries()) {
        if (record.whapiMessageId === msgId) {
          if (rawStatus === 'delivered' || rawStatus === 'read') {
            this.deliveryRecords.set(saleId, { ...record, status: 'delivered' });
            updatedCount += 1;
          } else if (rawStatus === 'failed') {
            this.deliveryRecords.set(saleId, {
              ...record,
              status: 'failed',
              errorMessage: 'Delivery failed according to WhatsApp status webhook.',
              errorCode: 'WHAPI_WEBHOOK_FAILED',
            });
            updatedCount += 1;
          }
        }
      }
    }

    return { updatedCount };
  }

  /**
   * Modular extension point for future PDF receipt delivery via Whapi.Cloud POST /messages/document.
   * Explicitly returns NOT_IMPLEMENTED until PDF invoice generation and media delivery are enabled.
   */
  public async sendPdfDocumentReceipt(): Promise<WhapiSendResult> {
    return {
      httpStatus: 501,
      success: false,
      error: 'PDF invoice attachment delivery via Whapi.Cloud is not enabled in this version.',
      errorCode: 'PDF_NOT_IMPLEMENTED',
    };
  }
}
