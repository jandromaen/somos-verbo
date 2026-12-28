import 'server-only';

/** Claves secretas: solo en Cloudflare (Settings → Variables and Secrets), nunca en el repositorio. */
export function secreto(nombre: 'STRIPE_SECRET_KEY' | 'STRIPE_WEBHOOK_SECRET' | 'PRINTFUL_TOKEN'): string {
  const valor = process.env[nombre]?.trim();
  if (!valor) throw new Error(`Falta el secreto ${nombre}`);
  return valor;
}

export const printfulStoreId = () => process.env.PRINTFUL_STORE_ID?.trim() || undefined;

/** Solo con el valor exacto `si` los pedidos pasan a fabricación sin revisión. */
export const confirmarAutomatico = () => process.env.PRINTFUL_CONFIRMAR === 'si';
