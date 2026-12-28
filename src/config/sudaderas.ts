import data from './sudaderas.json';

/** Tallas de la Gildan 18500 negra y su `variant_id` en el catálogo de Printful (producto 146). */
export const VARIANTES_NEGRA = {
  S: 5530,
  M: 5531,
  L: 5532,
  XL: 5533,
  '2XL': 5534,
  '3XL': 5535,
} as const;

export type TallaSudadera = keyof typeof VARIANTES_NEGRA;
export const TALLAS_SUDADERA = Object.keys(VARIANTES_NEGRA) as TallaSudadera[];

export type Sudadera = {
  slug: string;
  ref: string;
  /** Texto estampado: Reina-Valera 1909, con «el Señor» donde el original dice «Jehová». */
  texto: string;
  /** Tamaño en píxeles (300 ppp) de `public/estampados/{slug}.png`. */
  ancho: number;
  alto: number;
};

/** Sudaderas que se pueden comprar. Lo que no está aquí no se puede pagar. */
export const sudaderas: Sudadera[] = data;

const porSlug = new Map(sudaderas.map((s) => [s.slug, s]));
export const buscarSudadera = (slug: string) => porSlug.get(slug);
