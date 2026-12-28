import type { PedidoPrintful } from './pedido';

const API = 'https://api.printful.com';

export type ConfigPrintful = { token: string; storeId?: string; fetch?: typeof fetch };

export class ErrorPrintful extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(`Printful ${estado}: ${mensaje}`);
  }
}

export async function llamarPrintful<T>(cfg: ConfigPrintful, ruta: string, init: RequestInit = {}): Promise<T> {
  const res = await (cfg.fetch ?? fetch)(`${API}${ruta}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      ...(cfg.storeId ? { 'X-PF-Store-Id': cfg.storeId } : {}),
    },
  });
  const cuerpo = (await res.json().catch(() => null)) as { result?: T; error?: { message?: string } } | null;
  if (!res.ok) throw new ErrorPrintful(res.status, cuerpo?.error?.message ?? 'respuesta no válida');
  return cuerpo?.result as T;
}

export type PedidoCreado = { id: number; status: string };

async function buscarPedido(cfg: ConfigPrintful, externalId: string): Promise<PedidoCreado | null> {
  try {
    return await llamarPrintful<PedidoCreado>(cfg, `/orders/@${externalId}`);
  } catch (e) {
    if (e instanceof ErrorPrintful && e.estado === 404) return null;
    throw e;
  }
}

/**
 * Crea el pedido una sola vez, aunque Stripe repita el aviso: `external_id`
 * es único por tienda en Printful.
 *
 * Con `confirmar: false` queda como borrador: Printful no fabrica ni cobra
 * nada hasta que se confirma desde su panel.
 */
export async function crearPedido(
  cfg: ConfigPrintful,
  pedido: PedidoPrintful,
  opciones: { confirmar: boolean },
): Promise<PedidoCreado & { repetido: boolean }> {
  const previo = await buscarPedido(cfg, pedido.external_id);
  if (previo) return { ...previo, repetido: true };
  try {
    const nuevo = await llamarPrintful<PedidoCreado>(cfg, `/orders?confirm=${opciones.confirmar}`, {
      method: 'POST',
      body: JSON.stringify(pedido),
    });
    return { ...nuevo, repetido: false };
  } catch (e) {
    // Dos avisos a la vez: el otro ha podido crearlo entre la consulta y el alta.
    if (e instanceof ErrorPrintful && e.estado === 400) {
      const otro = await buscarPedido(cfg, pedido.external_id);
      if (otro) return { ...otro, repetido: true };
    }
    throw e;
  }
}
