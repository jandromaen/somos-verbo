import { tienda } from '@/config/tienda';
import { publicEnv } from '@/lib/env';
import { secreto } from '@/lib/env-servidor';
import { carritoSchema } from '@/lib/pedidos/lineas';
import { crearSesion, parametrosSesion } from '@/lib/stripe/checkout';

export async function POST(request: Request) {
  const cuerpo = await request.json().catch(() => null);
  const carrito = carritoSchema.safeParse(cuerpo);
  if (!carrito.success) {
    return Response.json({ error: carrito.error.issues[0]?.message ?? 'Carrito no válido' }, { status: 400 });
  }
  const { sudaderaCentimos: unidad, parejaCentimos: pareja } = tienda.precios;
  const envio = tienda.envio.tarifaCentimos;
  if (unidad === null || pareja === null || envio === null) {
    return Response.json({ error: 'La tienda todavía no está abierta' }, { status: 503 });
  }
  try {
    const params = parametrosSesion(carrito.data, { unidad, pareja, envio }, publicEnv.NEXT_PUBLIC_SITE_URL);
    return Response.json({ url: await crearSesion(secreto('STRIPE_SECRET_KEY'), params) });
  } catch (e) {
    console.error('checkout', e instanceof Error ? e.message : e);
    return Response.json({ error: 'No hemos podido abrir el pago. Inténtalo de nuevo.' }, { status: 502 });
  }
}
