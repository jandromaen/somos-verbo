import { createHmac, timingSafeEqual } from 'node:crypto';

/** Comprueba la cabecera `Stripe-Signature` (esquema v1) y que el aviso no tenga más de cinco minutos. */
export function firmaValida(cuerpo: string, cabecera: string | null, secreto: string, ahoraMs = Date.now()): boolean {
  if (!cabecera) return false;
  const partes = cabecera.split(',').map((p) => p.trim().split('='));
  const t = partes.find(([k]) => k === 't')?.[1];
  if (!t || !/^\d+$/.test(t) || Math.abs(ahoraMs / 1000 - Number(t)) > 300) return false;
  const esperada = createHmac('sha256', secreto).update(`${t}.${cuerpo}`).digest();
  return partes.some(([k, v]) => {
    if (k !== 'v1' || !/^[0-9a-f]{64}$/.test(v ?? '')) return false;
    return timingSafeEqual(Buffer.from(v, 'hex'), esperada);
  });
}
