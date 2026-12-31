import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquare,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { isSeededDemoSaleId } from '../utils/receiptAndExport';
import {
  ReceiptDeliveryRecord,
  Sale,
  ShopSettings,
  WhapiBackendStatus,
} from '../types';
import { formatDisplayDateTime } from '../utils/dateUtils';
import {
  formatINR,
  formatQuantity,
  paiseToRupees,
  validateIndianMobileNumber,
} from '../utils/moneyAndQuantity';
import { buildPlainTextReceipt, buildWhatsAppShareUrl } from '../utils/receiptAndExport';
import { Button, FieldLabel, Input } from './ui/Primitives';

interface ReceiptModalProps {
  sale: Sale | null;
  settings: ShopSettings;
  whapiBackendStatus: WhapiBackendStatus;
  deliveryRecord?: ReceiptDeliveryRecord;
  onSendWhapiReceipt: (
    sale: Sale,
    recipientPhone: string,
    isRetry?: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  onClose: () => void;
  onRequestReverse?: (sale: Sale) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  sale,
  settings,
  whapiBackendStatus,
  deliveryRecord,
  onSendWhapiReceipt,
  onClose,
  onRequestReverse,
  onToast,
}) => {
  const [whatsappMobile, setWhatsappMobile] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (sale) {
      setWhatsappMobile(sale.customerPhone || '');
      setCopied(false);
    }
  }, [sale]);

  if (!sale) return null;

  const waShare = buildWhatsAppShareUrl(sale, settings, whatsappMobile);
  const plainTextReceipt = buildPlainTextReceipt(sale, settings);
  const isReversed = sale.status === 'REVERSED';
  const isSeededDemo = isSeededDemoSaleId(sale.id);
  const phoneCheck = validateIndianMobileNumber(whatsappMobile);
  const hasValid10DigitPhone = phoneCheck.valid && Boolean(phoneCheck.cleaned10Digit);

  const currentStatus = deliveryRecord?.status || 'idle';
  const isSending = currentStatus === 'sending';
  const isAlreadySentToCurrentPhone =
    (currentStatus === 'accepted' || currentStatus === 'delivered') &&
    Boolean(deliveryRecord?.recipientPhone) &&
    deliveryRecord?.recipientPhone === phoneCheck.cleaned10Digit;

  const canSendViaWhapi =
    !isReversed &&
    !isSeededDemo &&
    hasValid10DigitPhone &&
    !isSending;

  // Single Dominant CTA Rule:
  // If a valid phone number is entered and not yet sent, WhatsApp Send is primary; otherwise "Start New Sale" is primary.
  const whatsappIsPrimaryCta = canSendViaWhapi && !isAlreadySentToCurrentPhone;

  const handleCopyReceipt = async () => {
    try {
      await navigator.clipboard.writeText(plainTextReceipt);
      setCopied(true);
      onToast('success', 'Receipt Copied', 'Itemized receipt copied to clipboard.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = plainTextReceipt;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      onToast('success', 'Receipt Copied', 'Itemized receipt copied to clipboard.');
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  const handleTriggerWhapiSend = async (isRetry: boolean) => {
    if (!canSendViaWhapi) return;
    await onSendWhapiReceipt(sale, phoneCheck.cleaned10Digit, isRetry);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[1px] overflow-y-auto"
    >
      <div className="bg-[var(--color-surface)] border border-[var(--color-border-strong)] border-t-2 border-t-[var(--color-primary)] rounded-[3px] max-w-3xl w-full overflow-hidden my-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close receipt modal"
          className="no-print absolute top-3.5 right-3.5 z-10 p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] bg-[var(--color-surface)] hover:bg-[var(--color-bg-subtle)] rounded-[2px] border border-[var(--color-border)] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Two-Column Split Layout */}
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          {/* Left Column (6 cols): Focal Anchor (Total & Status) + Prioritized Actions */}
          <div className="no-print md:col-span-6 bg-[var(--color-surface)] p-6 sm:p-7 flex flex-col justify-between border-b md:border-b-0 md:border-r border-[var(--color-border)]">
            <div>
              {/* 1. Primary Visual Anchor: Sale Status & Total Amount */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--color-border)]">
                <div>
                  <div className="inline-flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-[2px] text-white flex items-center justify-center shrink-0 ${
                        isReversed ? 'bg-[var(--color-danger)]' : 'bg-[var(--color-success)]'
                      }`}
                    >
                      {isReversed ? (
                        <RotateCcw className="w-3.5 h-3.5 stroke-[2.2]" />
                      ) : (
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      )}
                    </span>
                    <h2
                      id="receipt-modal-title"
                      className={`font-display text-lg font-bold ${
                        isReversed ? 'text-[var(--color-danger)]' : 'text-[var(--color-text-primary)]'
                      }`}
                    >
                      {isReversed ? 'Sale Reversed' : 'Sale Completed'}
                    </h2>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-1 font-mono tabular-nums">
                    {sale.id} · {formatDisplayDateTime(sale.createdAt)}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[11px] font-medium text-[var(--color-text-secondary)] block">
                    {sale.paymentMethod} · {sale.items.length}{' '}
                    {sale.items.length === 1 ? 'item' : 'items'}
                  </span>
                  <span className="metric-value text-[var(--color-primary)] block mt-0.5">
                    {formatINR(sale.totalRevenuePaise)}
                  </span>
                </div>
              </div>

              {/* 2. WhatsApp Receipt Section (Unboxed Hairline Architecture) */}
              <div className="py-4 border-b border-[var(--color-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--color-text-primary)] flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[var(--color-success)]" />
                    <span>WhatsApp Receipt</span>
                  </span>
                  <span className="text-[11px] text-[var(--color-text-secondary)]">
                    {whapiBackendStatus.configured
                      ? 'Whapi.Cloud Active'
                      : 'Manual / Server Gateway'}
                  </span>
                </div>

                <div>
                  <FieldLabel htmlFor="whatsapp-customer-phone" hint="10-digit Indian mobile">
                    Customer Mobile Number
                  </FieldLabel>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-xs font-mono text-[var(--color-text-secondary)] pointer-events-none">
                      +91
                    </span>
                    <Input
                      id="whatsapp-customer-phone"
                      type="tel"
                      inputMode="numeric"
                      mono
                      subtleBg
                      value={whatsappMobile}
                      onChange={(e) => setWhatsappMobile(e.target.value)}
                      placeholder="e.g., 9876543210"
                      aria-label="Customer 10-digit Indian mobile number"
                      hasError={Boolean(whatsappMobile.trim()) && !phoneCheck.valid}
                      className="pl-10"
                    />
                  </div>
                  {Boolean(whatsappMobile.trim()) && !phoneCheck.valid && phoneCheck.error && (
                    <p className="text-[11px] text-[var(--color-danger)] font-medium mt-1">
                      {phoneCheck.error}
                    </p>
                  )}
                </div>

                {/* Delivery Status Feedback */}
                {deliveryRecord && (
                  <div
                    role="status"
                    className={`p-2.5 rounded-[2px] border text-xs space-y-1 ${
                      deliveryRecord.status === 'sending'
                        ? 'bg-sky-50 border-sky-200 text-sky-900'
                        : deliveryRecord.status === 'delivered' ||
                          deliveryRecord.status === 'accepted'
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        {deliveryRecord.status === 'sending' && (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-700" />
                            <span>Sending via Whapi.Cloud...</span>
                          </>
                        )}
                        {deliveryRecord.status === 'accepted' && (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)]" />
                            <span>Sent / Accepted by Gateway</span>
                          </>
                        )}
                        {deliveryRecord.status === 'delivered' && (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)]" />
                            <span>Delivered to Recipient</span>
                          </>
                        )}
                        {deliveryRecord.status === 'failed' && (
                          <>
                            <AlertCircle className="w-3.5 h-3.5 text-[var(--color-danger)]" />
                            <span>Send Failed (Attempt #{deliveryRecord.attemptCount})</span>
                          </>
                        )}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums">
                        +91 {deliveryRecord.recipientPhone}
                      </span>
                    </div>

                    {deliveryRecord.status === 'failed' && deliveryRecord.errorMessage && (
                      <p className="text-[11px] text-[var(--color-danger)] leading-snug">
                        {deliveryRecord.errorMessage}
                      </p>
                    )}
                  </div>
                )}

                {/* WhatsApp Action Button */}
                {isSeededDemo ? (
                  <p className="text-[11px] text-[var(--color-text-secondary)]">
                    Pre-loaded demo transactions cannot send live API messages. Complete a new sale in POS to send via Whapi.Cloud.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <Button
                      type="button"
                      variant={whatsappIsPrimaryCta ? 'primary' : 'subtle'}
                      size="md"
                      fullWidth
                      disabled={!canSendViaWhapi}
                      onClick={() =>
                        handleTriggerWhapiSend(
                          currentStatus === 'failed' || isAlreadySentToCurrentPhone
                        )
                      }
                    >
                      {isSending ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending Receipt...</span>
                        </>
                      ) : currentStatus === 'failed' ? (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          <span>Retry Send on WhatsApp</span>
                        </>
                      ) : isAlreadySentToCurrentPhone ? (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          <span>Resend Receipt on WhatsApp</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>
                            {hasValid10DigitPhone
                              ? `Send Receipt on WhatsApp (+91 ${phoneCheck.cleaned10Digit})`
                              : 'Enter 10-Digit Mobile to Send on WhatsApp'}
                          </span>
                        </>
                      )}
                    </Button>

                    {waShare.valid && (
                      <div className="flex items-center justify-between text-[11px] text-[var(--color-text-secondary)]">
                        <span>Browser link fallback:</span>
                        <a
                          href={waShare.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            onToast(
                              'info',
                              'Opening WhatsApp Web / App',
                              'Please confirm and press Send inside WhatsApp to deliver the receipt.'
                            )
                          }
                          className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:underline"
                        >
                          <span>Open in WhatsApp App</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 3. Print / Copy Secondary Actions + Start New Sale */}
            <div className="pt-4 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={handlePrintReceipt}
                >
                  <Printer className="w-4 h-4 text-[var(--color-text-secondary)]" />
                  <span>Print Receipt</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={handleCopyReceipt}
                >
                  {copied ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[var(--color-success)]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[var(--color-text-secondary)]" />
                      <span>Copy Text</span>
                    </>
                  )}
                </Button>
              </div>

              <Button
                type="button"
                variant={whatsappIsPrimaryCta ? 'secondary' : 'primary'}
                size="lg"
                fullWidth
                onClick={onClose}
                className="font-bold"
              >
                Start New Sale
              </Button>

              {sale.status === 'COMPLETED' && onRequestReverse && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => onRequestReverse(sale)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-danger)] hover:underline"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reverse / Cancel This Sale</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Column (6 cols): 80mm Thermal Paper Receipt Preview */}
          <div className="md:col-span-6 p-6 sm:p-8 flex items-center justify-center bg-[var(--color-bg-main)]">
            <div
              id="printable-thermal-receipt"
              className="w-full max-w-[320px] bg-[var(--color-surface)] border border-[var(--color-border-strong)] rounded-[2px] p-5 font-mono text-xs text-[var(--color-text-primary)] leading-relaxed"
            >
              {/* Store Header */}
              <div className="text-center border-b border-dashed border-slate-300 pb-3">
                <p className="text-sm font-bold text-[var(--color-text-primary)]">
                  {settings.shopName}
                </p>
                {settings.shopAddress && (
                  <p className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                    {settings.shopAddress}
                  </p>
                )}
                {settings.shopPhone && (
                  <p className="text-[11px] text-[var(--color-text-secondary)]">
                    Ph: {settings.shopPhone}
                  </p>
                )}
                <p className="mt-1.5 text-[10px] font-semibold text-[var(--color-text-secondary)]">
                  Retail Sales Receipt (Non-GST)
                </p>
              </div>

              {/* Invoice Metadata */}
              <div className="py-2.5 border-b border-dashed border-slate-300 text-[11px] space-y-0.5">
                <p>
                  <span className="font-semibold">Invoice #:</span> {sale.id}
                </p>
                <p>
                  <span className="font-semibold">Date:</span>{' '}
                  {formatDisplayDateTime(sale.createdAt)}
                </p>
                {sale.customerPhone && (
                  <p>
                    <span className="font-semibold">Customer Ph:</span> +91 {sale.customerPhone}
                  </p>
                )}
                {isReversed && (
                  <p className="text-[var(--color-danger)] font-bold pt-1">
                    Status: Reversed ({sale.reversalReason})
                  </p>
                )}
              </div>

              {/* Itemized Table */}
              <div className="py-2.5 border-b border-dashed border-slate-300">
                <div className="grid grid-cols-12 text-[10px] font-bold text-[var(--color-text-secondary)] pb-1 border-b border-slate-200">
                  <span className="col-span-5">Item</span>
                  <span className="col-span-2 text-right">Qty</span>
                  <span className="col-span-2 text-right">Price</span>
                  <span className="col-span-3 text-right">Total</span>
                </div>
                <div className="divide-y divide-slate-100 mt-1">
                  {sale.items.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="py-1.5 grid grid-cols-12 items-baseline text-[11px] tabular-nums"
                    >
                      <span className="col-span-5 font-medium text-[var(--color-text-primary)] pr-1 break-words">
                        {item.productName}
                      </span>
                      <span className="col-span-2 text-right text-[var(--color-text-secondary)]">
                        {formatQuantity(item.quantity, item.unit)}
                      </span>
                      <span className="col-span-2 text-right text-[var(--color-text-secondary)]">
                        {paiseToRupees(item.unitPricePaise).toFixed(2)}
                      </span>
                      <span className="col-span-3 text-right font-semibold text-[var(--color-text-primary)]">
                        {paiseToRupees(item.lineTotalPaise).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Receipt Summary */}
              <div className="py-2.5 border-b border-dashed border-slate-300 text-[11px] space-y-1">
                <div className="flex justify-between font-bold text-[var(--color-text-primary)]">
                  <span>Items: {sale.items.length}</span>
                  <span className="text-xs tabular-nums">
                    Total: {formatINR(sale.totalRevenuePaise, { showDecimalsIfZero: true })}
                  </span>
                </div>
                <div className="text-[var(--color-text-secondary)]">
                  Payment:{' '}
                  <strong className="text-[var(--color-text-primary)]">{sale.paymentMethod}</strong>
                </div>
              </div>

              {/* Greeting & Barcode Visual */}
              <div className="pt-3 text-center space-y-2">
                <p className="text-[11px] font-medium text-[var(--color-text-primary)]">
                  {settings.receiptFooterNote || 'Thank you! Visit Again!'}
                </p>
                <p className="text-[9px] text-[var(--color-text-secondary)]">
                  Simplified retail receipt — Not a GST tax invoice
                </p>

                <div className="pt-1 flex flex-col items-center">
                  <svg
                    viewBox="0 0 116 32"
                    className="h-8 w-44 opacity-85"
                    aria-hidden="true"
                  >
                    {[
                      { x: 2, w: 4 },
                      { x: 9, w: 2 },
                      { x: 14, w: 6 },
                      { x: 23, w: 2 },
                      { x: 28, w: 4 },
                      { x: 35, w: 2 },
                      { x: 40, w: 6 },
                      { x: 49, w: 4 },
                      { x: 56, w: 2 },
                      { x: 61, w: 6 },
                      { x: 70, w: 2 },
                      { x: 75, w: 4 },
                      { x: 82, w: 6 },
                      { x: 91, w: 2 },
                      { x: 96, w: 4 },
                      { x: 103, w: 6 },
                      { x: 112, w: 2 },
                    ].map((bar, i) => (
                      <rect
                        key={i}
                        x={bar.x}
                        y="0"
                        width={bar.w}
                        height="32"
                        fill="#0F172A"
                      />
                    ))}
                  </svg>
                  <span className="text-[10px] font-mono tracking-widest text-[var(--color-text-secondary)] mt-1">
                    {sale.id}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
