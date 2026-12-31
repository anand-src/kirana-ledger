import { Expense, FinancialReportSummary, Product, Sale, ShopSettings } from '../types';
import { formatDisplayDate, formatDisplayDateTime } from './dateUtils';
import { formatINR, formatQuantity, paiseToRupees, validateIndianMobileNumber } from './moneyAndQuantity';

const SEEDED_DEMO_SALE_PREFIX = 'INV-202505';

export function isSeededDemoSaleId(saleId: string): boolean {
  return typeof saleId === 'string' && saleId.trim().toUpperCase().startsWith(SEEDED_DEMO_SALE_PREFIX);
}

/**
 * Generates an itemized plain-text receipt suitable for clipboard copying and WhatsApp sharing.
 * Explicitly labels the document as a Retail Sales Receipt (Non-GST).
 */
export function buildPlainTextReceipt(sale: Sale, settings: ShopSettings): string {
  const lines: string[] = [];
  lines.push(`*${settings.shopName.trim() || 'Kirana Ledger Store'}*`);
  if (settings.shopAddress.trim()) {
    lines.push(settings.shopAddress.trim());
  }
  if (settings.shopPhone.trim()) {
    lines.push(`Phone: ${settings.shopPhone.trim()}`);
  }
  lines.push(`--------------------------------`);
  lines.push(`*RETAIL SALES RECEIPT (Non-GST)*`);
  lines.push(`Receipt No: ${sale.id}`);
  lines.push(`Date: ${formatDisplayDateTime(sale.createdAt)}`);
  lines.push(`Payment: ${sale.paymentMethod}`);
  if (sale.status === 'REVERSED') {
    lines.push(`STATUS: REVERSED / CANCELLED`);
  }
  lines.push(`--------------------------------`);
  lines.push(`*Items:*`);

  sale.items.forEach((item, index) => {
    const qtyLabel = formatQuantity(item.quantity, item.unit);
    const unitRate = formatINR(item.unitPricePaise);
    const lineTotal = formatINR(item.lineTotalPaise);
    lines.push(`${index + 1}. ${item.productName}`);
    lines.push(`   ${qtyLabel} x ${unitRate} = *${lineTotal}*`);
  });

  lines.push(`--------------------------------`);
  lines.push(`*TOTAL AMOUNT: ${formatINR(sale.totalRevenuePaise)}*`);
  lines.push(`--------------------------------`);
  lines.push(`_Note: Simplified retail sales receipt (not a GST tax invoice)._`);
  if (settings.receiptFooterNote.trim()) {
    lines.push(settings.receiptFooterNote.trim());
  }

  return lines.join('\n');
}

/**
 * Builds a properly URL-encoded WhatsApp share URL (`https://wa.me/...`).
 * Validates optional Indian 10-digit mobile number.
 */
export function buildWhatsAppShareUrl(
  sale: Sale,
  settings: ShopSettings,
  rawMobileInput: string = ''
): { valid: boolean; url: string; cleanedPhone: string; error?: string; messageText: string } {
  const phoneValidation = validateIndianMobileNumber(rawMobileInput);
  const messageText = buildPlainTextReceipt(sale, settings);

  if (!phoneValidation.valid) {
    return {
      valid: false,
      url: '',
      cleanedPhone: '',
      error: phoneValidation.error,
      messageText,
    };
  }

  const encodedText = encodeURIComponent(messageText);
  const targetPath = phoneValidation.cleaned10Digit ? `91${phoneValidation.cleaned10Digit}` : '';
  const url = `https://wa.me/${targetPath}?text=${encodedText}`;

  return {
    valid: true,
    url,
    cleanedPhone: phoneValidation.cleaned10Digit,
    messageText,
  };
}

/**
 * Escapes a single CSV field safely according to RFC 4180.
 */
export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers: string[], rows: (string | number | boolean | undefined | null)[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export function generateSalesReportCsv(sales: Sale[], summary: FinancialReportSummary): string {
  const headers = [
    'Receipt ID',
    'Date & Time',
    'Status',
    'Payment Method',
    'Customer Phone',
    'Items Summary',
    'Sales Revenue (INR)',
    'Historical COGS (INR)',
    'Gross Profit (INR)',
    'Reversal Reason',
  ];

  const rows = sales.map((s) => {
    const itemsDesc = s.items
      .map((i) => `${i.productName} (${formatQuantity(i.quantity, i.unit)} @ ${paiseToRupees(i.unitPricePaise)})`)
      .join('; ');
    return [
      s.id,
      formatDisplayDateTime(s.createdAt),
      s.status,
      s.paymentMethod,
      s.customerPhone || '',
      itemsDesc,
      paiseToRupees(s.totalRevenuePaise).toFixed(2),
      paiseToRupees(s.totalCogsPaise).toFixed(2),
      paiseToRupees(s.grossProfitPaise).toFixed(2),
      s.reversalReason || '',
    ];
  });

  // Append summary footer rows
  rows.push([]);
  rows.push(['SUMMARY PERIOD', `${summary.startDate} to ${summary.endDate}`, '', '', '', '', '', '', '', '']);
  rows.push(['Completed Sales Revenue (INR)', paiseToRupees(summary.salesRevenuePaise).toFixed(2), '', '', '', '', '', '', '', '']);
  rows.push(['Historical Cost of Goods Sold (INR)', paiseToRupees(summary.costOfGoodsSoldPaise).toFixed(2), '', '', '', '', '', '', '', '']);
  rows.push(['Gross Profit (INR)', paiseToRupees(summary.grossProfitPaise).toFixed(2), '', '', '', '', '', '', '', '']);
  rows.push(['Recorded Operating Expenses (INR)', paiseToRupees(summary.recordedExpensesPaise).toFixed(2), '', '', '', '', '', '', '', '']);
  rows.push(['Estimated Net Operating Profit (INR)', paiseToRupees(summary.estimatedNetProfitPaise).toFixed(2), '', '', '', '', '', '', '', '']);

  return buildCsvContent(headers, rows);
}

export function generateInventoryCsv(products: Product[]): string {
  const headers = [
    'Product ID',
    'Product Name',
    'SKU / Barcode',
    'Category',
    'Unit',
    'Purchase Cost (INR)',
    'Selling Price (INR)',
    'Current Stock',
    'Low-Stock Threshold',
    'Stock Status',
    'Archived Status',
  ];

  const rows = products.map((p) => {
    const status = p.isArchived
      ? 'Archived'
      : p.stock <= 0
      ? 'Out of Stock'
      : p.stock <= p.lowStockThreshold
      ? 'Low Stock'
      : 'In Stock';

    return [
      p.id,
      p.name,
      p.sku || '',
      p.category,
      p.unit,
      paiseToRupees(p.costPaise).toFixed(2),
      paiseToRupees(p.pricePaise).toFixed(2),
      p.stock,
      p.lowStockThreshold,
      status,
      p.isArchived ? 'Archived' : 'Active',
    ];
  });

  return buildCsvContent(headers, rows);
}

export function generateExpensesCsv(expenses: Expense[]): string {
  const headers = ['Expense ID', 'Date', 'Title', 'Category', 'Amount (INR)', 'Notes'];
  const rows = expenses.map((e) => [
    e.id,
    formatDisplayDate(e.expenseDate),
    e.title,
    e.category,
    paiseToRupees(e.amountPaise).toFixed(2),
    e.notes || '',
  ]);
  return buildCsvContent(headers, rows);
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
