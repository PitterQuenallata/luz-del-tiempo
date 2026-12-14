import { Hono } from 'hono';
import { and, count, desc, eq, gt, inArray, isNotNull } from 'drizzle-orm';
import { loadCurrentUser, requirePermission } from '../../lib/authz.js';
import { registrarAuditoria } from '../../lib/audit.js';
import { db } from '../../db/index.js';
import { dispositivosNotificaciones, lecturasNotificaciones, notificaciones } from '../../db/schema.js';
import { enviarPush, pushConfigurado } from './push.js';

/**
 * Centro de notificaciones (fase 1): la app las lee y marca como leídas o vacía su lista.
 * No hay cuentas en la app: cada teléfono se identifica con un id que genera la propia app.
 */
const TIPOS = ['noticia', 'agenda', 'radio', 'general'] as const;
type Tipo = (typeof TIPOS)[number];
const DIAS_VISIBLES = 60;
const ID_DISPOSITIVO = /^[A-Za-z0-9_-]{16,64}$/;

// Los avisos de radio (transmisiones en vivo) llegan siempre: no se pueden desactivar en la app
export const TIPOS_OBLIGATORIOS: readonly Tipo[] = ['radio'];
const conObligatorios = (tipos: Tipo[]): Tipo[] => [...new Set([...tipos, ...TIPOS_OBLIGATORIOS])];

const esTipo = (t: unknown): t is Tipo => typeof t === 'string' && (TIPOS as readonly string[]).includes(t);

/** Crea el dispositivo si no existe (con todos los tipos). */
async function asegurarDispositivo(id: string) {
  await db
    .insert(dispositivosNotificaciones)
    .values({ id, tipos: [...TIPOS] })
    .onConflictDoNothing();
}

/**
 * Desde cuándo ve avisos un dispositivo: lo más reciente entre su registro y su último vaciado.
 * Así quien instala la app no recibe en la campana los avisos que se mandaron antes.
 */
function inicioVisible(dispo: { creadoAt: Date; vaciadaHasta: Date | null } | undefined): Date | null {
  if (!dispo) return null;
  return dispo.vaciadaHasta && dispo.vaciadaHasta > dispo.creadoAt ? dispo.vaciadaHasta : dispo.creadoAt;
}

export const notificacionesPublicasRoutes = new Hono();

// Qué tipos quiere recibir este dispositivo (preferencias de la app)
notificacionesPublicasRoutes.put('/notificaciones/dispositivos/:id', async (c) => {
  const id = c.req.param('id');
  if (!ID_DISPOSITIVO.test(id)) return c.json({ error: 'dispositivo_invalido' }, 400);
  const cuerpo = (await c.req.json().catch(() => ({}))) as { tipos?: unknown };
  if (!Array.isArray(cuerpo.tipos) || !cuerpo.tipos.every(esTipo)) return c.json({ error: 'validacion', message: 'Tipos no válidos.' }, 422);
  await asegurarDispositivo(id);
  const tipos = conObligatorios(cuerpo.tipos as Tipo[]);
  await db.update(dispositivosNotificaciones).set({ tipos }).where(eq(dispositivosNotificaciones.id, id));
  return c.json({ tipos, obligatorios: TIPOS_OBLIGATORIOS });
});

// Token de Firebase del teléfono (para avisar con la app cerrada). Lo manda la app si el usuario dio permiso.
notificacionesPublicasRoutes.put('/notificaciones/dispositivos/:id/push', async (c) => {
  const id = c.req.param('id');
  if (!ID_DISPOSITIVO.test(id)) return c.json({ error: 'dispositivo_invalido' }, 400);
  const cuerpo = (await c.req.json().catch(() => ({}))) as { token?: unknown; plataforma?: unknown };
  const token = typeof cuerpo.token === 'string' ? cuerpo.token.trim() : '';
  if (!token || token.length > 4096) return c.json({ error: 'validacion', message: 'Token no válido.' }, 422);
  const plataforma = typeof cuerpo.plataforma === 'string' ? cuerpo.plataforma.slice(0, 20) : null;
  await asegurarDispositivo(id);
  await db.update(dispositivosNotificaciones).set({ tokenPush: token, plataforma }).where(eq(dispositivosNotificaciones.id, id));
  return c.json({ ok: true });
});

// Lista de avisos para este dispositivo (solo sus tipos, desde su registro o el último vaciado, últimos 60 días)
notificacionesPublicasRoutes.get('/notificaciones', async (c) => {
  const id = c.req.query('dispositivo') ?? '';
  if (!ID_DISPOSITIVO.test(id)) return c.json({ error: 'dispositivo_invalido' }, 400);
  await asegurarDispositivo(id);
  const [dispo] = await db.select().from(dispositivosNotificaciones).where(eq(dispositivosNotificaciones.id, id));
  const tipos = conObligatorios((dispo?.tipos ?? [...TIPOS]).filter(esTipo));

  const desde = new Date(Date.now() - DIAS_VISIBLES * 86_400_000);
  const condiciones = [inArray(notificaciones.tipo, tipos), gt(notificaciones.creadaAt, desde)];
  const inicio = inicioVisible(dispo);
  if (inicio) condiciones.push(gt(notificaciones.creadaAt, inicio));
  const filas = await db
    .select({
      id: notificaciones.id,
      titulo: notificaciones.titulo,
      texto: notificaciones.texto,
      tipo: notificaciones.tipo,
      enlace: notificaciones.enlace,
      creadaAt: notificaciones.creadaAt,
      leidaAt: lecturasNotificaciones.leidaAt,
    })
    .from(notificaciones)
    .leftJoin(lecturasNotificaciones, and(eq(lecturasNotificaciones.notificacionId, notificaciones.id), eq(lecturasNotificaciones.dispositivoId, id)))
    .where(and(...condiciones))
    .orderBy(desc(notificaciones.creadaAt))
    .limit(200);

  const lista = filas.map((f) => ({ ...f, leida: f.leidaAt !== null, leidaAt: undefined }));
  return c.json({ tipos, obligatorios: TIPOS_OBLIGATORIOS, notificaciones: lista, sinLeer: lista.filter((n) => !n.leida).length });
});

// Marca como leídas las indicadas (o todas las visibles si no se mandan ids)
notificacionesPublicasRoutes.post('/notificaciones/leer', async (c) => {
  const cuerpo = (await c.req.json().catch(() => ({}))) as { dispositivo?: string; ids?: unknown };
  const id = cuerpo.dispositivo ?? '';
  if (!ID_DISPOSITIVO.test(id)) return c.json({ error: 'dispositivo_invalido' }, 400);
  await asegurarDispositivo(id);
  const [dispo] = await db.select().from(dispositivosNotificaciones).where(eq(dispositivosNotificaciones.id, id));
  const tipos = (dispo?.tipos ?? []).filter(esTipo);
  const condiciones = [inArray(notificaciones.tipo, tipos.length ? tipos : ['general'])];
  const inicio = inicioVisible(dispo);
  if (inicio) condiciones.push(gt(notificaciones.creadaAt, inicio));
  if (Array.isArray(cuerpo.ids)) {
    const ids = cuerpo.ids.filter((x): x is string => typeof x === 'string').slice(0, 200);
    if (!ids.length) return c.json({ ok: true, marcadas: 0 });
    condiciones.push(inArray(notificaciones.id, ids));
  }
  const visibles = await db.select({ id: notificaciones.id }).from(notificaciones).where(and(...condiciones));
  if (visibles.length) {
    await db
      .insert(lecturasNotificaciones)
      .values(visibles.map((v) => ({ dispositivoId: id, notificacionId: v.id })))
      .onConflictDoNothing();
  }
  return c.json({ ok: true, marcadas: visibles.length });
});

// Vacía la lista de este dispositivo: lo anterior a ahora deja de mostrarse
notificacionesPublicasRoutes.post('/notificaciones/vaciar', async (c) => {
  const cuerpo = (await c.req.json().catch(() => ({}))) as { dispositivo?: string };
  const id = cuerpo.dispositivo ?? '';
  if (!ID_DISPOSITIVO.test(id)) return c.json({ error: 'dispositivo_invalido' }, 400);
  await asegurarDispositivo(id);
  await db.update(dispositivosNotificaciones).set({ vaciadaHasta: new Date() }).where(eq(dispositivosNotificaciones.id, id));
  return c.json({ ok: true });
});

// --- Panel: publicar, ver el historial y borrar avisos --------------------------------
export const notificacionesAdminRoutes = new Hono();
notificacionesAdminRoutes.use('*', requirePermission('contenido:editar'));

notificacionesAdminRoutes.get('/', async (c) => {
  const filas = await db.select().from(notificaciones).orderBy(desc(notificaciones.creadaAt)).limit(200);
  // Cuántos teléfonos leyeron cada aviso
  const lecturas = filas.length
    ? await db
        .select({ id: lecturasNotificaciones.notificacionId, n: count() })
        .from(lecturasNotificaciones)
        .where(inArray(lecturasNotificaciones.notificacionId, filas.map((f) => f.id)))
        .groupBy(lecturasNotificaciones.notificacionId)
    : [];
  const leidas = new Map(lecturas.map((l) => [l.id, Number(l.n)]));
  // A quién llega: teléfonos con la app y cuántos eligieron cada tipo (y cuántos dieron permiso para avisos con la app cerrada)
  const dispositivos = await db.select({ tipos: dispositivosNotificaciones.tipos }).from(dispositivosNotificaciones);
  const [{ conPush }] = await db.select({ conPush: count() }).from(dispositivosNotificaciones).where(isNotNull(dispositivosNotificaciones.tokenPush));
  const porTipo = Object.fromEntries(TIPOS.map((t) => [t, TIPOS_OBLIGATORIOS.includes(t) ? dispositivos.length : dispositivos.filter((d) => d.tipos.includes(t)).length]));
  return c.json({
    notificaciones: filas.map((f) => ({ ...f, lecturas: leidas.get(f.id) ?? 0 })),
    resumen: { dispositivos: dispositivos.length, conPush: Number(conPush), pushActivo: pushConfigurado(), porTipo },
  });
});

notificacionesAdminRoutes.post('/', async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const cuerpo = (await c.req.json().catch(() => ({}))) as { titulo?: unknown; texto?: unknown; tipo?: unknown; enlace?: unknown };
  const errores: string[] = [];
  const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo.trim() : '';
  const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim() : '';
  const enlace = typeof cuerpo.enlace === 'string' ? cuerpo.enlace.trim() : '';
  if (!titulo || titulo.length > 120) errores.push('El título es obligatorio (máximo 120 caracteres).');
  if (texto.length > 500) errores.push('El texto es demasiado largo (máximo 500 caracteres).');
  if (!esTipo(cuerpo.tipo)) errores.push('Elige el tipo de aviso.');
  if (enlace && !/^(https:\/\/|\/)/.test(enlace)) errores.push('El enlace debe empezar por https:// o por /.');
  if (errores.length) return c.json({ error: 'validacion', message: errores.join(' ') }, 422);
  const [fila] = await db
    .insert(notificaciones)
    .values({ titulo, texto, tipo: cuerpo.tipo as Tipo, enlace })
    .returning();
  await registrarAuditoria({ userId: caller?.id ?? null, accion: 'notificacion.publicar', entidad: 'notificacion', entidadId: fila!.id, detalle: titulo });
  // También a los teléfonos con la app cerrada (antes solo los avisos automáticos lo hacían). Si falla, el aviso igual queda.
  enviarPush({ tipo: fila!.tipo, titulo, texto, enlace }).catch((err) => console.error('[push]', err instanceof Error ? err.message : err));
  return c.json({ notificacion: fila }, 201);
});

notificacionesAdminRoutes.delete('/:id', async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const id = c.req.param('id');
  const [borrada] = await db.delete(notificaciones).where(eq(notificaciones.id, id)).returning();
  if (!borrada) return c.json({ error: 'no_encontrado' }, 404);
  await registrarAuditoria({ userId: caller?.id ?? null, accion: 'notificacion.borrar', entidad: 'notificacion', entidadId: id, detalle: borrada.titulo });
  return c.json({ ok: true });
});
