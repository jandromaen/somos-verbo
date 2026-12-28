/**
 * Contrasta con Printful lo que la web da por hecho: variantes y área de impresión.
 * Solo lee, no crea nada. Uso: PRINTFUL_TOKEN=… npm run printful:comprobar
 */
import { VARIANTES_NEGRA } from '../src/config/sudaderas';
import { llamarPrintful } from '../src/lib/printful/cliente';
import { AREA_ESPALDA } from '../src/lib/printful/pedido';

type Printfiles = {
  printfiles: { printfile_id: number; width: number; height: number; dpi: number }[];
  variant_printfiles: { variant_id: number; placements: Record<string, number> }[];
};

async function main() {
  const token = process.env.PRINTFUL_TOKEN;
  if (!token) throw new Error('Falta PRINTFUL_TOKEN');
  const datos = await llamarPrintful<Printfiles>(
    { token, storeId: process.env.PRINTFUL_STORE_ID },
    '/mockup-generator/printfiles/146',
  );
  let mal = 0;
  for (const [talla, id] of Object.entries(VARIANTES_NEGRA)) {
    const v = datos.variant_printfiles.find((x) => x.variant_id === id);
    const area = datos.printfiles.find((p) => p.printfile_id === v?.placements.back);
    // Printful escala la posición con el área que le mandamos: lo que importa es la proporción y las pulgadas.
    const ok =
      area !== undefined &&
      area.width / area.dpi === AREA_ESPALDA.ancho / 150 &&
      area.height / area.dpi === AREA_ESPALDA.alto / 150;
    if (!ok) mal++;
    console.log(`${ok ? 'OK ' : 'MAL'} ${talla} (${id}) ${area ? `${area.width}×${area.height} a ${area.dpi} ppp` : 'sin área de espalda'}`);
  }
  if (mal) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
