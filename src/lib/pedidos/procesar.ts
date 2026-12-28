import { createHash } from 'node:crypto';
import { crearPedido, type ConfigPrintful } from '@/lib/printful/cliente';
import { montarPedido, type Destinatario } from '@/lib/printful/pedido';
import { desdeMetadatos } from './lineas';

type Direccion = {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
};
type Envio = { name?: string | null; address?: Direccion | null } | null | undefined;

export type SesionStripe = {
  id: string;
  livemode: boolean;
  payment_status: string;
  metadata: Record<string, string> | null;
  customer_details?: { name?: string | null; email?: string | null; phone?: string | null } | null;
  /** Versiones actuales de la API de Stripe. */
  collected_information?: { shipping_details?: Envio } | null;
  /** Versiones anteriores a marzo de 2025. */
  shipping_details?: Envio;
};

/** Printful admite 32 caracteres: usamos un resumen del id de la sesión, siempre igual para el mismo pago. */
export const idExterno = (sesionId: string) => createHash('sha256').update(sesionId).digest('hex').slice(0, 32);

export function destinatario(s: SesionStripe): Destinatario {
  const envio = s.collected_information?.shipping_details ?? s.shipping_details;
  const a = envio?.address;
  const name = envio?.name ?? s.customer_details?.name;
  if (!name || !a?.line1 || !a.city || !a.postal_code || !a.country) {
    throw new Error(`Faltan datos de envío en la sesión ${s.id}`);
  }
  return {
    name,
    address1: a.line1,
    ...(a.line2 ? { address2: a.line2 } : {}),
    city: a.city,
    ...(a.state ? { state_name: a.state } : {}),
    country_code: a.country,
    zip: a.postal_code,
    ...(s.customer_details?.phone ? { phone: s.customer_details.phone } : {}),
    ...(s.customer_details?.email ? { email: s.customer_details.email } : {}),
  };
}

/** Canarias, Ceuta y Melilla: el pedido se queda siempre en borrador para revisarlo a mano. */
export const fueraDeZona = (d: Destinatario) => d.country_code !== 'ES' || /^(35|38|51|52)/.test(d.zip);

export async function procesarPago(
  sesion: SesionStripe,
  cfg: { printful: ConfigPrintful; siteUrl: string; confirmarAutomatico: boolean },
) {
  if (sesion.payment_status !== 'paid') return { estado: 'sin-pagar' as const };
  const d = destinatario(sesion);
  const pedido = montarPedido({
    externalId: idExterno(sesion.id),
    destinatario: d,
    lineas: desdeMetadatos(sesion.metadata ?? {}),
    siteUrl: cfg.siteUrl,
  });
  // Un pago de prueba nunca puede llegar a fabricarse.
  const confirmar = cfg.confirmarAutomatico && sesion.livemode && !fueraDeZona(d);
  const creado = await crearPedido(cfg.printful, pedido, { confirmar });
  return { estado: 'creado' as const, confirmado: confirmar, ...creado };
}
