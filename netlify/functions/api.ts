import { WhapiReceiptGateway } from '../../src/server/whapiService.ts';

const gateway = new WhapiReceiptGateway();

export default async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
      },
    });
  }

  const url = new URL(req.url);
  const rawPath =
    url.pathname.replace(/^\/(\.netlify\/functions\/api|api)/, '').replace(/\/+$/, '') || '/';

  // 1. WhatsApp status check
  if (req.method === 'GET' && rawPath === '/whatsapp/status') {
    return Response.json({
      configured: gateway.isConfigured(),
      provider: 'whapi.cloud',
      pdfSupported: false,
    });
  }

  // 2. Register trusted sale
  if (req.method === 'POST' && rawPath === '/sales/register') {
    const body = await req.json().catch(() => ({}));
    const { sale, settings } = body || {};
    const result = gateway.registerTrustedSale(sale, settings);
    if (!result.success) {
      return Response.json(
        {
          success: false,
          error: result.error,
          errorCode: result.errorCode,
        },
        { status: 400 }
      );
    }
    return Response.json({
      success: true,
      saleId: result.saleId,
    });
  }

  // 3. Send WhatsApp receipt
  if (req.method === 'POST' && rawPath === '/whatsapp/send-receipt') {
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('client-ip') ||
      'netlify';
    const body = await req.json().catch(() => ({}));
    const { saleId, recipientPhone, isRetry, sale, settings } = body || {};

    const result = await gateway.sendTextReceipt(
      {
        saleId,
        recipientPhone,
        isRetry: Boolean(isRetry),
        sale,
        settings,
      },
      clientIp
    );

    return Response.json(
      {
        success: result.success,
        deliveryRecord: result.deliveryRecord,
        error: result.error,
        errorCode: result.errorCode,
      },
      { status: result.httpStatus }
    );
  }

  // 4. Delivery status query
  if (req.method === 'GET' && rawPath.startsWith('/whatsapp/delivery-status/')) {
    const saleId = decodeURIComponent(rawPath.replace('/whatsapp/delivery-status/', '').trim());
    const record = gateway.getDeliveryRecord(saleId);
    return Response.json({
      found: Boolean(record),
      deliveryRecord: record || null,
    });
  }

  // 5. WhatsApp webhook receiver
  if (req.method === 'POST' && rawPath === '/whatsapp/webhook') {
    const body = await req.json().catch(() => ({}));
    const result = gateway.handleWebhookStatuses(body);
    return Response.json({ ok: true, updatedCount: result.updatedCount });
  }

  return Response.json(
    {
      error: 'Not Found',
      path: url.pathname,
    },
    { status: 404 }
  );
};
