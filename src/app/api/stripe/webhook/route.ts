import { publicEnv } from '@/lib/env';
import { confirmarAutomatico, printfulStoreId, secreto } from '@/lib/env-servidor';
import { procesarPago, type SesionStripe } from '@/lib/pedidos/procesar';
import { firmaValida } from '@/lib/stripe/firma';

const EVENTOS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

export async function POST(request: Request) {
  const cuerpo = await request.text();
  try {
    if (!firmaValida(cuerpo, request.headers.get('stripe-signature'), secreto('STRIPE_WEBHOOK_SECRET'))) {
      return new Response('Firma no válida', { status: 400 });
    }
    const evento = JSON.parse(cuerpo) as { type: string; data: { object: SesionStripe } };
    if (!EVENTOS.has(evento.type)) return new Response('Ignorado');

    const r = await procesarPago(evento.data.object, {
      printful: { token: secreto('PRINTFUL_TOKEN'), storeId: printfulStoreId() },
      siteUrl: publicEnv.NEXT_PUBLIC_SITE_URL,
      confirmarAutomatico: confirmarAutomatico(),
    });
    console.log('pedido', evento.data.object.id, JSON.stringify(r));
    return new Response('OK');
  } catch (e) {
    // Con un 500 Stripe repite el aviso durante días: un fallo de Printful no pierde el pedido.
    console.error('webhook', e instanceof Error ? e.message : e);
    return new Response('Error al crear el pedido', { status: 500 });
  }
}
