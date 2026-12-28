import { z } from 'zod';
import { buscarSudadera, TALLAS_SUDADERA, type TallaSudadera } from '@/config/sudaderas';

export const MAX_UNIDADES = 10;

export const lineaSchema = z.object({
  slug: z.string().refine((s) => buscarSudadera(s) !== undefined, 'Esa sudadera no está a la venta'),
  talla: z.enum(TALLAS_SUDADERA as [TallaSudadera, ...TallaSudadera[]]),
  cantidad: z.number().int().min(1).max(MAX_UNIDADES),
});
export type Linea = z.infer<typeof lineaSchema>;

export const carritoSchema = z
  .array(lineaSchema)
  .min(1, 'El carrito está vacío')
  .max(MAX_UNIDADES)
  .refine((l) => l.reduce((n, x) => n + x.cantidad, 0) <= MAX_UNIDADES, `Máximo ${MAX_UNIDADES} sudaderas por pedido`);

/** Los metadatos de Stripe admiten 500 caracteres por valor, así que cada línea va en su propia clave. */
export function aMetadatos(lineas: Linea[]): Record<string, string> {
  return Object.fromEntries(lineas.map((l, i) => [`linea_${i}`, `${l.slug}|${l.talla}|${l.cantidad}`]));
}

export function desdeMetadatos(meta: Record<string, string>): Linea[] {
  const lineas = Object.keys(meta)
    .filter((k) => /^linea_\d+$/.test(k))
    .map((k) => {
      const [slug, talla, cantidad] = meta[k].split('|');
      return { slug, talla, cantidad: Number(cantidad) };
    });
  return carritoSchema.parse(lineas);
}

/**
 * Precio de cada unidad en céntimos. Cada pareja cuesta `pareja`, repartido
 * entre las dos; si queda una suelta, va a precio normal.
 */
export function preciosPorUnidad(unidades: number, unidad: number, pareja: number): number[] {
  const enPareja = Math.floor(unidades / 2) * 2;
  return Array.from({ length: unidades }, (_, i) =>
    i >= enPareja ? unidad : i % 2 === 0 ? Math.ceil(pareja / 2) : Math.floor(pareja / 2),
  );
}
