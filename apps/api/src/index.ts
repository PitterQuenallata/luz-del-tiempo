import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { sql } from 'drizzle-orm';
import { auth } from './lib/auth.js';
import { db } from './db/index.js';
import { meRoutes } from './modules/auth/me.js';
import { usuariosRoutes } from './modules/usuarios/usuarios.routes.js';
import { rolesRoutes } from './modules/roles/roles.routes.js';
import { logsRoutes } from './modules/logs/logs.routes.js';
import { sistemaRoutes } from './modules/sistema/sistema.routes.js';
import { iniciarTareas } from './tareas/programador.js';
import { contenidoRoutes } from './modules/contenido/contenido.routes.js';
import { publicRoutes } from './modules/contenido/public.routes.js';
import { gestionRoutes } from './modules/contenido/gestion.routes.js';
import { agendaGestionRoutes } from './modules/agenda/agenda-gestion.routes.js';
import { agendaPublicoRoutes } from './modules/agenda/agenda-publico.routes.js';
import { radioRoutes } from './modules/radio/radio.routes.js';
import { notificacionesAdminRoutes, notificacionesPublicasRoutes } from './modules/notificaciones/notificaciones.routes.js';
import { radioMusicaRoutes } from './modules/radio/radio-musica.routes.js';
import { radioEmisorRoutes } from './modules/radio/radio-emisor.routes.js';
import { emisorRoutes } from './modules/emisor/emisor.routes.js';
import { emisorPublicoRoutes, emisorVersionesRoutes } from './modules/emisor/versiones.js';
import { radioReportesRoutes } from './modules/radio/radio-reportes.routes.js';
import { docsRoutes } from './docs/docs.routes.js';
import { donacionesRoutes } from './modules/donaciones/donaciones.routes.js';
import { pagosRoutes } from './modules/pagos/pagos.routes.js';

const app = new Hono();

const corsOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  '/api/*',
  cors({
    origin: corsOrigins,
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }),
);

// Autenticación (Better Auth): /api/auth/*
app.on(['GET', 'POST'], '/api/auth/*', async (c) => {
  const res = await auth.handler(c.req.raw);
  if (res.status >= 500) {
    // Better Auth no lanza excepción en estos casos: se registra aquí para verlo en la terminal
    const cuerpo = await res.clone().text();
    console.error(`[auth ${res.status}] ${c.req.method} ${c.req.path} -> ${cuerpo.slice(0, 500)}`);
  }
  return res;
});

app.route('/api/v1/me', meRoutes);
app.route('/api/v1/usuarios', usuariosRoutes);
app.route('/api/v1/roles', rolesRoutes);
app.route('/api/v1/logs', logsRoutes);
app.route('/api/v1/sistema', sistemaRoutes);
app.route('/api/v1/contenido', contenidoRoutes);
app.route('/api/v1/contenido', gestionRoutes);
app.route('/api/v1/contenido', agendaGestionRoutes);
// IDs mal formados en rutas de radio (p. ej. /playlists/undefined) → 404, no error interno
const RUTA_ID_RADIO = /^\/api\/v1\/radio\/(?:emisoras|programas|franjas|pistas|playlists)\/([^/]+)/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
app.use('/api/v1/radio/*', async (c, next) => {
  const m = RUTA_ID_RADIO.exec(new URL(c.req.url).pathname);
  // /emisoras/espacio es una ruta fija (espacio por emisora), no un id
  if (m && m[1] !== 'espacio' && !UUID.test(m[1])) return c.json({ error: 'no_encontrado' }, 404);
  await next();
});
app.route('/api/v1/radio', radioRoutes);
app.route('/api/v1/radio', radioMusicaRoutes);
app.route('/api/v1/radio', radioEmisorRoutes);
app.route('/api/v1/radio', radioReportesRoutes);
app.route('/api/v1/radio', emisorVersionesRoutes);
// Emisor de Windows: sesión con token, emisoras del locutor y avisos de transmisión
app.route('/api/v1/emisor', emisorRoutes);
// Documentación (Swagger UI) de la API de radio
app.route('/api/docs', docsRoutes);
app.route('/api/v1/donaciones', donacionesRoutes);
app.route('/api/v1/pagos', pagosRoutes);
app.route('/api/v1/public/emisor', emisorPublicoRoutes);
app.route('/api/v1/public', publicRoutes);
app.route('/api/v1/public', notificacionesPublicasRoutes);
app.route('/api/v1/notificaciones', notificacionesAdminRoutes);
app.route('/api/v1/public', agendaPublicoRoutes);

app.get('/api/v1/health', (c) => c.json({ status: 'ok' }));

app.get('/api/v1/ready', async (c) => {
  try {
    await db.execute(sql`select 1`);
    return c.json({ status: 'ready', database: 'ok' });
  } catch {
    return c.json({ status: 'not_ready', database: 'error' }, 503);
  }
});

app.onError((err, c) => {
  console.error(`[api error] ${c.req.method} ${c.req.path}`, err);
  return c.json({ error: 'error_interno', message: 'Error interno de la API. Revisa la terminal de pnpm dev.' }, 500);
});

const port = Number(process.env.API_PORT ?? 4000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API La Luz del Tiempo en http://localhost:${info.port}`);
});
iniciarTareas();
// Una vez: títulos provisionales (migración 0044) que en realidad venían en las etiquetas del archivo
void (async () => {
  try {
    const { repararTitulosProvisionales } = await import('./modules/radio/etiquetas.js');
    const { archivoRadio } = await import('./modules/radio/archivo.js');
    const { db } = await import('./db/index.js');
    const { stations } = await import('./db/schema.js');
    const { eq } = await import('drizzle-orm');
    const r = await repararTitulosProvisionales(async (p) => {
      if (p.radioId) return archivoRadio({ id: p.radioId });
      const [e] = await db.select({ slug: stations.slug }).from(stations).where(eq(stations.id, p.stationId!));
      return e?.slug ?? null;
    });
    if (r.corregidas) console.log(`[etiquetas] títulos leídos de las etiquetas: ${r.corregidas} de ${r.revisadas}`);
  } catch (err) {
    console.warn('[etiquetas] no se pudieron revisar los títulos provisionales (¿radio apagada?)', (err as Error).message);
  }
})();

export default app;
