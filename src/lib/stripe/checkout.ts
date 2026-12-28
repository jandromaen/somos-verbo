import { buscarSudadera } from '@/config/sudaderas';
import { aMetadatos, preciosPorUnidad, type Linea } from '@/lib/pedidos/lineas';

export type Tarifas = { unidad: number; pareja: number; envio: number };

/** Parámetros de la sesión de Stripe Checkout. Los precios salen siempre del servidor, nunca del navegador. */
export function parametrosSesion(lineas: Linea[], tarifas: Tarifas, siteUrl: string): URLSearchParams {
  const p = new URLSearchParams({
    mode: 'payment',
    locale: 'es',
    success_url: `${siteUrl}/pedido/gracias`,
    cancel_url: `${siteUrl}/carrito`,
    'shipping_address_collection[allowed_countries][0]': 'ES',
    'phone_number_collection[enabled]': 'true',
    'custom_text[shipping_address][message]':
      'Enviamos a la península y Baleares. Todavía no enviamos a Canarias, Ceuta ni Melilla.',
    'shipping_options[0][shipping_rate_data][type]': 'fixed_amount',
    'shipping_options[0][shipping_rate_data][display_name]': tarifas.envio === 0 ? 'Envío gratis' : 'Envío',
    'shipping_options[0][shipping_rate_data][fixed_amount][amount]': String(tarifas.envio),
    'shipping_options[0][shipping_rate_data][fixed_amount][currency]': 'eur',
  });
  for (const [k, v] of Object.entries(aMetadatos(lineas))) p.set(`metadata[${k}]`, v);

  const total = lineas.reduce((n, l) => n + l.cantidad, 0);
  const precios = preciosPorUnidad(total, tarifas.unidad, tarifas.pareja);
  let unidad = 0;
  let i = 0;
  for (const linea of lineas) {
    // Una misma línea puede tener unidades a precio de pareja y una suelta a precio normal.
    const porPrecio = new Map<number, number>();
    for (let n = 0; n < linea.cantidad; n++, unidad++) {
      porPrecio.set(precios[unidad], (porPrecio.get(precios[unidad]) ?? 0) + 1);
    }
    const s = buscarSudadera(linea.slug)!;
    for (const [precio, cantidad] of porPrecio) {
      p.set(`line_items[${i}][quantity]`, String(cantidad));
      p.set(`line_items[${i}][price_data][currency]`, 'eur');
      p.set(`line_items[${i}][price_data][unit_amount]`, String(precio));
      p.set(`line_items[${i}][price_data][tax_behavior]`, 'inclusive');
      p.set(`line_items[${i}][price_data][product_data][name]`, `Sudadera ${s.ref.replace(':', ',')}, talla ${linea.talla}`);
      p.set(`line_items[${i}][price_data][product_data][description]`, s.texto);
      i++;
    }
  }
  return p;
}

export async function crearSesion(clave: string, params: URLSearchParams, f: typeof fetch = fetch): Promise<string> {
  const res = await f('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const cuerpo = (await res.json().catch(() => null)) as { url?: string; error?: { message?: string } } | null;
  if (!res.ok || !cuerpo?.url) throw new Error(`Stripe ${res.status}: ${cuerpo?.error?.message ?? 'sin URL de pago'}`);
  return cuerpo.url;
}
