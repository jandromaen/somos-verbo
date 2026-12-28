import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sudaderas } from '@/config/sudaderas';
import { aMetadatos, carritoSchema, desdeMetadatos, preciosPorUnidad, type Linea } from '@/lib/pedidos/lineas';
import { idExterno, procesarPago, type SesionStripe } from '@/lib/pedidos/procesar';
import { AREA_ESPALDA, posicionEspalda } from '@/lib/printful/pedido';
import { parametrosSesion } from '@/lib/stripe/checkout';
import { firmaValida } from '@/lib/stripe/firma';

const [a, b] = sudaderas;
const lineas: Linea[] = [
  { slug: a.slug, talla: 'M', cantidad: 2 },
  { slug: b.slug, talla: '2XL', cantidad: 1 },
];
const tarifas = { unidad: 5990, pareja: 10900, envio: 0 };

function sesion(cambios: Partial<SesionStripe> = {}, zip = '08035'): SesionStripe {
  return {
    id: 'cs_live_123',
    livemode: true,
    payment_status: 'paid',
    metadata: aMetadatos(lineas),
    customer_details: { email: 'ana@example.com', phone: '+34600000000' },
    collected_information: {
      shipping_details: {
        name: 'Ana Prueba',
        address: { line1: 'Calle Mayor 1', city: 'Barcelona', state: 'Barcelona', postal_code: zip, country: 'ES' },
      },
    },
    ...cambios,
  };
}

/** Printful de mentira: recuerda los pedidos por `external_id` y rechaza los duplicados. */
function printfulFalso(opciones: { caido?: boolean } = {}) {
  const pedidos = new Map<string, { id: number; status: string }>();
  const altas: { url: string; cuerpo: Record<string, unknown> }[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    if (opciones.caido) return Response.json({ code: 500, error: { message: 'caído' } }, { status: 500 });
    if (init.method === 'POST') {
      const cuerpo = JSON.parse(String(init.body));
      if (pedidos.has(cuerpo.external_id)) {
        return Response.json({ code: 400, error: { message: 'external_id repetido' } }, { status: 400 });
      }
      altas.push({ url, cuerpo });
      const p = { id: altas.length, status: url.includes('confirm=true') ? 'pending' : 'draft' };
      pedidos.set(cuerpo.external_id, p);
      return Response.json({ code: 200, result: p });
    }
    const p = pedidos.get(url.split('@')[1]);
    return p ? Response.json({ code: 200, result: p }) : Response.json({ code: 404, error: { message: 'no' } }, { status: 404 });
  }) as unknown as typeof fetch;
  return { f, altas };
}
const cfg = (f: typeof fetch, confirmarAutomatico = false) => ({
  printful: { token: 't', fetch: f },
  siteUrl: 'https://ejemplo.es',
  confirmarAutomatico,
});

describe('sudaderas a la venta', () => {
  it('cada una tiene su archivo, con el tamaño declarado y dentro del área de impresión', () => {
    expect(new Set(sudaderas.map((s) => s.slug)).size).toBe(sudaderas.length);
    for (const s of sudaderas) {
      const ruta = `public/estampados/${s.slug}.png`;
      expect(existsSync(ruta), ruta).toBe(true);
      const png = readFileSync(ruta);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], s.slug).toEqual([s.ancho, s.alto]);
      const p = posicionEspalda(s.ancho, s.alto);
      expect(p.left, s.slug).toBeGreaterThanOrEqual(0);
      expect(p.top, s.slug).toBeGreaterThanOrEqual(0);
      expect(p.left + p.width).toBeLessThanOrEqual(AREA_ESPALDA.ancho);
      expect(p.top + p.height).toBeLessThanOrEqual(AREA_ESPALDA.alto);
    }
  });
});

describe('carrito y precio', () => {
  it('rechaza sudaderas, tallas y cantidades que no existen', () => {
    expect(carritoSchema.safeParse([]).success).toBe(false);
    expect(carritoSchema.safeParse([{ slug: 'inventada', talla: 'M', cantidad: 1 }]).success).toBe(false);
    expect(carritoSchema.safeParse([{ slug: a.slug, talla: 'XS', cantidad: 1 }]).success).toBe(false);
    expect(carritoSchema.safeParse([{ slug: a.slug, talla: 'M', cantidad: 0 }]).success).toBe(false);
    expect(carritoSchema.safeParse([{ slug: a.slug, talla: 'M', cantidad: 6 }, { slug: b.slug, talla: 'M', cantidad: 6 }]).success).toBe(false);
  });

  it('aplica 2 por 109 €', () => {
    const suma = (n: number) => preciosPorUnidad(n, 5990, 10900).reduce((x, y) => x + y, 0);
    expect([1, 2, 3, 4].map(suma)).toEqual([5990, 10900, 16890, 21800]);
    expect(preciosPorUnidad(2, 5990, 10901)).toEqual([5451, 5450]);
  });

  it('Stripe cobra exactamente ese total y las líneas vuelven intactas', () => {
    const p = parametrosSesion(lineas, tarifas, 'https://ejemplo.es');
    let total = 0;
    for (let i = 0; p.has(`line_items[${i}][quantity]`); i++) {
      total += Number(p.get(`line_items[${i}][quantity]`)) * Number(p.get(`line_items[${i}][price_data][unit_amount]`));
    }
    expect(total).toBe(16890);
    expect(desdeMetadatos(aMetadatos(lineas))).toEqual(lineas);
  });
});

describe('firma de Stripe', () => {
  const firmar = (cuerpo: string, t: number, clave = 'whsec') =>
    `t=${t},v1=${createHmac('sha256', clave).update(`${t}.${cuerpo}`).digest('hex')}`;
  const ahora = 1_800_000_000_000;
  const t = ahora / 1000;

  it('acepta la buena y rechaza la falsa, la manipulada y la antigua', () => {
    expect(firmaValida('{}', firmar('{}', t), 'whsec', ahora)).toBe(true);
    expect(firmaValida('{}', firmar('{}', t, 'otra'), 'whsec', ahora)).toBe(false);
    expect(firmaValida('{"a":1}', firmar('{}', t), 'whsec', ahora)).toBe(false);
    expect(firmaValida('{}', firmar('{}', t - 600), 'whsec', ahora)).toBe(false);
    expect(firmaValida('{}', null, 'whsec', ahora)).toBe(false);
  });
});

describe('del pago al pedido de Printful', () => {
  it('manda variante, archivo y dirección, en borrador por defecto', async () => {
    const { f, altas } = printfulFalso();
    const r = await procesarPago(sesion(), cfg(f));
    expect(r).toMatchObject({ estado: 'creado', confirmado: false, status: 'draft', repetido: false });
    expect(altas[0].url).toContain('confirm=false');
    expect(altas[0].cuerpo).toMatchObject({
      external_id: idExterno('cs_live_123'),
      recipient: { name: 'Ana Prueba', address1: 'Calle Mayor 1', zip: '08035', country_code: 'ES', email: 'ana@example.com' },
      items: [
        { variant_id: 5531, quantity: 2, files: [{ type: 'back', url: `https://ejemplo.es/estampados/${a.slug}.png` }] },
        { variant_id: 5534, quantity: 1, files: [{ type: 'back', url: `https://ejemplo.es/estampados/${b.slug}.png` }] },
      ],
    });
    expect(idExterno('cs_live_123')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('un aviso repetido, seguido o simultáneo, no duplica el pedido', async () => {
    const { f, altas } = printfulFalso();
    await Promise.all([procesarPago(sesion(), cfg(f)), procesarPago(sesion(), cfg(f))]);
    expect(await procesarPago(sesion(), cfg(f))).toMatchObject({ repetido: true });
    expect(altas).toHaveLength(1);
  });

  it('solo confirma pagos reales y dentro de zona', async () => {
    const estado = async (s: SesionStripe) => {
      const r = await procesarPago(s, cfg(printfulFalso().f, true));
      return r.estado === 'creado' && r.confirmado;
    };
    expect(await estado(sesion())).toBe(true);
    expect(await estado(sesion({ livemode: false }))).toBe(false);
    expect(await estado(sesion({}, '35001'))).toBe(false);
    expect(await estado(sesion({}, '51001'))).toBe(false);
  });

  it('no crea nada sin pagar y falla, para que Stripe reintente, si Printful está caído', async () => {
    const { f, altas } = printfulFalso();
    expect(await procesarPago(sesion({ payment_status: 'unpaid' }), cfg(f))).toEqual({ estado: 'sin-pagar' });
    expect(altas).toHaveLength(0);
    await expect(procesarPago(sesion(), cfg(printfulFalso({ caido: true }).f))).rejects.toThrow(/Printful 500/);
  });
});
