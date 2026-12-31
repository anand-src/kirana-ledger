import {
  ReceiptDeliveryRecord,
  Sale,
  ShopSettings,
  WhapiBackendStatus,
} from '../types';

export const RECEIPT_DELIVERIES_STORAGE_KEY = 'dukaandesk_receipt_deliveries_v1';

/**
 * Loads receipt delivery tracking records stored separately from sale records.
 */
export function loadReceiptDeliveries(): Record<string, ReceiptDeliveryRecord> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(RECEIPT_DELIVERIES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, ReceiptDeliveryRecord>;
  } catch {
    return {};
  }
}

export function saveReceiptDeliveries(records: Record<string, ReceiptDeliveryRecord>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(RECEIPT_DELIVERIES_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearReceiptDeliveries(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(RECEIPT_DELIVERIES_STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}

/**
 * Queries the backend `/api/whatsapp/status` endpoint to check if `WHAPI_API_TOKEN` is configured.
 */
export async function fetchWhapiBackendStatus(): Promise<WhapiBackendStatus> {
  try {
    const response = await fetch('/api/whatsapp/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return { configured: false, provider: 'whapi.cloud', pdfSupported: false };
    }
    const data = await response.json();
    return {
      configured: Boolean(data?.configured),
      provider: 'whapi.cloud',
      pdfSupported: Boolean(data?.pdfSupported),
    };
  } catch {
    return { configured: false, provider: 'whapi.cloud', pdfSupported: false };
  }
}

/**
 * Registers a newly completed sale with the backend's trusted sale store.
 */
export async function registerSaleOnBackend(
  sale: Sale,
  settings: ShopSettings
): Promise<boolean> {
  try {
    const response = await fetch('/api/sales/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sale, settings }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Requests the backend to send an itemized WhatsApp receipt via Whapi.Cloud.
 */
export async function requestWhapiReceiptSend(params: {
  sale: Sale;
  settings: ShopSettings;
  recipientPhone: string;
  isRetry?: boolean;
}): Promise<{
  success: boolean;
  deliveryRecord?: ReceiptDeliveryRecord;
  error?: string;
  errorCode?: string;
}> {
  try {
    const response = await fetch('/api/whatsapp/send-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        saleId: params.sale.id,
        recipientPhone: params.recipientPhone,
        isRetry: Boolean(params.isRetry),
        sale: params.sale,
        settings: params.settings,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      return {
        success: false,
        deliveryRecord: data.deliveryRecord,
        error: data.error || `Failed to send WhatsApp receipt (HTTP ${response.status}).`,
        errorCode: data.errorCode || 'REQUEST_FAILED',
      };
    }

    return {
      success: true,
      deliveryRecord: data.deliveryRecord,
    };
  } catch {
    return {
      success: false,
      error: 'Could not reach the Kirana Ledger backend receipt endpoint.',
      errorCode: 'BACKEND_UNREACHABLE',
    };
  }
}
