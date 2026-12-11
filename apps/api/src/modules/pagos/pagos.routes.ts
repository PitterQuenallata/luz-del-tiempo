import { Hono, type Context } from 'hono';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { pagoSchema } from '@luz/shared';
import { loadCurrentUser, requirePermission } from '../../lib/authz.js';
import { registrarAuditoria } from '../../lib/audit.js';
import { errorValidacion } from '../../lib/validar.js';
import { normalizarNombre } from '../../lib/validaciones.js';
import { db } from '../../db/index.js';
import { activities, pagos, registrations } from '../../db/schema.js';

// Contaduría manual: aportes que el ministerio anota a mano (donaciones, inscripciones pagadas, otros).
// El monto se guarda en centavos para no pelear con decimales; la API lo expone como número.
// Una inscripción puede vincularse a una actividad con costo y, si se sabe, al inscrito.
export const pagosRoutes = new Hono();
const PERMISO = 'pagos:gestionar';

const aPublico = (p: typeof pagos.$inferSelect, extra: { actividad?: string | null; inscrito?: string | null } = {}) => ({
  id: p.id,
  fecha: p.fecha.toISOString(),
  nombre: p.nombre,
  concepto: p.concepto,
  monto: p.monto / 100,
  moneda: p.moneda,
  medio: p.medio,
  tipo: p.tipo,
  activityId: p.activityId,
  actividad: extra.actividad ?? null,
  registrationId: p.registrationId,
  inscrito: extra.inscrito ?? null,
  nota: p.nota,
  createdAt: p.createdAt.toISOString(),
});

const sinError = (c: Context, campo: string, message: string) => c.json({ error: 'validacion', campo, message }, 422);

pagosRoutes.get('/', requirePermission(PERMISO), async (c) => {
  const filas = await db
    .select({ pago: pagos, actividad: activities.title, inscrito: registrations.fullName })
    .from(pagos)
    .leftJoin(activities, eq(activities.id, pagos.activityId))
    .leftJoin(registrations, eq(registrations.id, pagos.registrationId))
    .orderBy(desc(pagos.fecha))
    .limit(500);
  return c.json({ pagos: filas.map((f) => aPublico(f.pago, { actividad: f.actividad, inscrito: f.inscrito ? normalizarNombre(f.inscrito) : f.inscrito })) });
});

// Actividades con costo y sus inscritos (sin canceladas), para elegir en el formulario de pagos.
pagosRoutes.get('/opciones', requirePermission(PERMISO), async (c) => {
  const acts = await db
    .select({ id: activities.id, title: activities.title, priceAmount: activities.priceAmount })
    .from(activities)
    .where(and(ne(activities.status, 'cancelada'), eq(activities.isFree, false)))
    .orderBy(desc(activities.updatedAt));
  const conCosto = acts.filter((a) => (a.priceAmount ?? 0) > 0);
  const ids = conCosto.map((a) => a.id);
  const inscritos = ids.length
    ? await db
        .select({ id: registrations.id, activityId: registrations.activityId, fullName: registrations.fullName, status: registrations.status })
        .from(registrations)
        .where(and(inArray(registrations.activityId, ids), ne(registrations.status, 'cancelada')))
    : [];
  return c.json({
    actividades: conCosto.map((a) => ({
      id: a.id,
      title: a.title,
      priceAmount: a.priceAmount,
      inscritos: inscritos.filter((i) => i.activityId === a.id).map((i) => ({ id: i.id, fullName: normalizarNombre(i.fullName) })),
    })),
  });
});

pagosRoutes.post('/', requirePermission(PERMISO), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const parsed = pagoSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const d = parsed.data;

  let actividadTitulo: string | null = null;
  let inscritoNombre: string | null = null;

  if (d.activityId) {
    const [act] = await db.select().from(activities).where(eq(activities.id, d.activityId));
    if (!act) return sinError(c, 'activityId', 'Esa actividad ya no existe.');
    if (act.isFree || (act.priceAmount ?? 0) <= 0) {
      return sinError(c, 'activityId', 'Esa actividad no tiene costo: no se le registran pagos.');
    }
    actividadTitulo = act.title;
  }

  if (d.registrationId) {
    const [ins] = await db.select().from(registrations).where(eq(registrations.id, d.registrationId));
    if (!ins || ins.activityId !== d.activityId) return sinError(c, 'registrationId', 'Ese inscrito no está en la actividad elegida.');
    inscritoNombre = normalizarNombre(ins.fullName);
  }

  const [creado] = await db
    .insert(pagos)
    .values({
      fecha: new Date(d.fecha),
      nombre: d.nombre,
      concepto: d.concepto,
      monto: Math.round(d.monto * 100),
      moneda: d.moneda,
      medio: d.medio,
      tipo: d.tipo,
      activityId: d.activityId,
      registrationId: d.registrationId,
      nota: d.nota || null,
      registradoPor: caller?.id ?? null,
    })
    .returning();
  await registrarAuditoria({
    userId: caller?.id ?? null,
    accion: 'pago.registrar',
    entidad: 'pagos',
    entidadId: creado.id,
    detalle: `${d.nombre} · ${d.monto} ${d.moneda} · ${d.concepto}${actividadTitulo ? ` · ${actividadTitulo}` : ''}`,
  });
  return c.json({ pago: aPublico(creado, { actividad: actividadTitulo, inscrito: inscritoNombre }) }, 201);
});

pagosRoutes.delete('/:id', requirePermission(PERMISO), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const id = c.req.param('id') as string;
  const [borrado] = await db.delete(pagos).where(eq(pagos.id, id)).returning();
  if (!borrado) return c.json({ error: 'no_encontrado', message: 'Este pago ya no existe.' }, 404);
  await registrarAuditoria({ userId: caller?.id ?? null, accion: 'pago.quitar', entidad: 'pagos', entidadId: id, detalle: `${borrado.nombre} · ${borrado.monto / 100} ${borrado.moneda}` });
  return c.json({ ok: true });
});
