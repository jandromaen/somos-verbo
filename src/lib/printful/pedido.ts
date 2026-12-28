import { buscarSudadera, VARIANTES_NEGRA } from '@/config/sudaderas';
import type { Linea } from '@/lib/pedidos/lineas';

/** Área de impresión de la espalda (12 × 16 pulgadas a 150 ppp). `npm run printful:comprobar` la contrasta con Printful. */
export const AREA_ESPALDA = { ancho: 1800, alto: 2400 } as const;

export type Destinatario = {
  name: string;
  address1: string;
  address2?: string;
  city: string;
  state_name?: string;
  country_code: string;
  zip: string;
  phone?: string;
  email?: string;
};

export type PedidoPrintful = {
  external_id: string;
  shipping: 'STANDARD';
  recipient: Destinatario;
  items: {
    variant_id: number;
    quantity: number;
    name: string;
    files: { type: 'back'; url: string; position: Record<string, number | boolean> }[];
  }[];
};

/** Mismo tamaño que en las plantillas de Printful: el archivo va a 300 ppp y centrado en la espalda. */
export function posicionEspalda(anchoPx: number, altoPx: number) {
  const width = Math.round(anchoPx / 2);
  const height = Math.round(altoPx / 2);
  return {
    area_width: AREA_ESPALDA.ancho,
    area_height: AREA_ESPALDA.alto,
    width,
    height,
    left: Math.round((AREA_ESPALDA.ancho - width) / 2),
    top: Math.round((AREA_ESPALDA.alto - height) / 2),
    limit_to_print_area: true,
  };
}

export function montarPedido(datos: {
  externalId: string;
  destinatario: Destinatario;
  lineas: Linea[];
  siteUrl: string;
}): PedidoPrintful {
  return {
    external_id: datos.externalId,
    shipping: 'STANDARD',
    recipient: datos.destinatario,
    items: datos.lineas.map((linea) => {
      const s = buscarSudadera(linea.slug);
      if (!s) throw new Error(`Sudadera desconocida: ${linea.slug}`);
      return {
        variant_id: VARIANTES_NEGRA[linea.talla],
        quantity: linea.cantidad,
        name: `Sudadera ${s.ref}, talla ${linea.talla}`,
        files: [
          { type: 'back', url: `${datos.siteUrl}/estampados/${s.slug}.png`, position: posicionEspalda(s.ancho, s.alto) },
        ],
      };
    }),
  };
}
