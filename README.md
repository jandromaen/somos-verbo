# Somos Verbo

Tienda online de ropa cristiana. El documento maestro del proyecto es [`CLAUDE.md`](./CLAUDE.md).

Web provisional (rama `main`): https://somos-verbo.jandro-d31.workers.dev

## Desarrollo local

Requisitos: Node.js 22 o superior.

```bash
npm install
echo "NEXT_PUBLIC_SITE_URL=http://localhost:3000" > .env.local
npm run dev
```

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en `http://localhost:3000` |
| `npm run build` | Build de Next.js |
| `npm run preview` | Build para Cloudflare y vista previa local con el motor de Workers (`http://localhost:8787`) |
| `npm run typecheck` | Comprobación de tipos |
| `npm run lint` | ESLint |
| `npm test` | Tests de Vitest |
| `npm run check:contenido` | Valida los textos de los 1.000 versículos en `contenido/versiculos/` |
| `npm run db:seed:generate` | Regenera `supabase/seed/seed.sql` a partir del catálogo y los textos |
| `npm run printful:comprobar` | Contrasta variantes y área de impresión con Printful. Solo lee. Necesita `PRINTFUL_TOKEN` |
| `npm run check:pendientes` | Lista los datos de negocio sin rellenar en `src/config/tienda.ts`. Falla si queda alguno. |

## Variables de entorno

Se validan con Zod al arrancar y al hacer el build (`src/lib/env.ts`). Nunca se suben al repositorio.

| Variable | Obligatoria desde |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Fase 1 |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Fase 3 (la web lee el catálogo de Supabase) |
| `SUPABASE_SERVICE_ROLE_KEY` | Fase 5 (pedidos). Secreto: solo en Cloudflare, nunca en el navegador |

Solo `https://somosverbo.es` se indexa. Con cualquier otra URL (local, `workers.dev`, vistas previas) todas las páginas llevan `noindex` en la etiqueta `robots` y en la cabecera `X-Robots-Tag`.

## Despliegue en Cloudflare (Workers Builds, gratis)

Se hace una sola vez desde el panel de Cloudflare:

1. **Workers & Pages → Create → Import a repository** y elige `jandromaen/somos-verbo`.
2. Nombre del proyecto: `somos-verbo` (tiene que coincidir con `name` en `wrangler.jsonc`).
3. **Build command:** `npx opennextjs-cloudflare build`
4. **Deploy command:** `npx opennextjs-cloudflare deploy`
5. En **Settings → Builds → Previews Base** (las vistas previas tienen su propia configuración): **Build command** `npx opennextjs-cloudflare build`, **Preview command** `npx wrangler preview` y la misma variable `NEXT_PUBLIC_SITE_URL` del paso 7. Cada rama guarda su propia copia al crearse: si ya existía, hay que cambiarla también en su vista previa, y luego subir un commit («Retry build» reutiliza la configuración anterior).
6. **Builds for non-production branches:** activado.
7. **Build variables:** añade `NEXT_PUBLIC_SITE_URL` con la URL `https://somos-verbo.<tu-subdominio>.workers.dev` y `NODE_VERSION` = `22`.
8. Rama de producción: `main`.

Cada push a otra rama genera una URL de vista previa, que aparece en el propio pull request de GitHub y en el panel del Worker.

## Base de datos (Supabase)

- Migraciones en `supabase/migrations/`, seed en `supabase/seed/seed.sql` (generado).
- Se aplican desde GitHub: **Actions → «Base de datos» → Run workflow**. Necesita los secretos `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` y `SUPABASE_DB_PASSWORD` en **Settings → Secrets and variables → Actions**.
- Los tests (`tests/db.test.ts`) aplican migraciones y seed en un Postgres embebido y comprueban RLS, stock e idempotencia.
- Una tarea diaria de GitHub Actions («Mantener Supabase activo», 05:00 UTC) hace una lectura mínima para que Supabase gratuito no se pause. Los Cron Triggers de Cloudflare hacían fallar el despliegue automático; `worker.ts` conserva el manejador por si se reactivan.

## Pedidos: Stripe → Printful

`POST /api/checkout` recibe `[{ slug, talla, cantidad }]` y devuelve la URL de pago. Cuando Stripe confirma el cobro, `/api/stripe/webhook` crea el pedido en Printful con el archivo `public/estampados/{slug}.png`. Un aviso repetido no duplica el pedido.

**Todos los pedidos entran en Printful como borrador**: no se fabrican ni se cobran hasta confirmarlos en su panel. Con `PRINTFUL_CONFIRMAR=si` pasan directos a fabricación, salvo los pagos de prueba y los envíos a Canarias, Ceuta y Melilla, que siguen en borrador.

Secretos en Cloudflare (Worker → Settings → Variables and Secrets), nunca en el repositorio:

| Variable | De dónde sale |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe → Desarrolladores → Claves de API. Empezar con la de prueba |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Webhooks → destino `{web}/api/stripe/webhook`, eventos `checkout.session.completed` y `checkout.session.async_payment_succeeded` |
| `PRINTFUL_TOKEN` | Printful → token privado de la tienda API, con permiso de pedidos |
| `PRINTFUL_STORE_ID` | Solo si el token es de toda la cuenta |
| `PRINTFUL_CONFIRMAR` | Opcional. `si` para fabricar sin revisar |

`NEXT_PUBLIC_SITE_URL` tiene que ser la dirección pública de la web: Printful descarga de ahí los estampados.

Todavía no existe: guardar los pedidos en Supabase, emails al cliente, seguimiento del envío ni avisos de devolución.
