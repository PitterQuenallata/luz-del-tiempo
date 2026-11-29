import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { pagoSchema } from '@luz/shared';
import { loadCurrentUser, requirePermission } from '../../lib/authz.js';
import { registrarAuditoria } from '../../lib/audit.js';
import { errorValidacion } from '../../lib/validar.js';
import { db } from '../../db/index.js';
import { pagos } from '../../db/schema.js';

// Contaduría manual: aportes que el ministerio anota a mano (donaciones, inscripciones pagadas…).
// El monto se guarda en centavos para no pelear con decimales; la API lo expone como número.
export const pagosRoutes = new Hono();
const PERMISO = 'pagos:gestionar';

const aPublico = (p: typeof pagos.$inferSelect) => ({
  id: p.id,
  fecha: p.fecha.toISOString(),
  nombre: p.nombre,
  concepto: p.concepto,
  monto: p.monto / 100,
  moneda: p.moneda,
  medio: p.medio,
  nota: p.nota,
  createdAt: p.createdAt.toISOString(),
});

pagosRoutes.get('/', requirePermission(PERMISO), async (c) => {
  const lista = await db.select().from(pagos).orderBy(desc(pagos.fecha)).limit(500);
  return c.json({ pagos: lista.map(aPublico) });
});

pagosRoutes.post('/', requirePermission(PERMISO), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const parsed = pagoSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const d = parsed.data;
  const [creado] = await db
    .insert(pagos)
    .values({
      fecha: new Date(d.fecha),
      nombre: d.nombre,
      concepto: d.concepto,
      monto: Math.round(d.monto * 100),
      moneda: d.moneda,
      medio: d.medio,
      nota: d.nota || null,
      registradoPor: caller?.id ?? null,
    })
    .returning();
  await registrarAuditoria({ userId: caller?.id ?? null, accion: 'pago.registrar', entidad: 'pagos', entidadId: creado.id, detalle: `${d.nombre} · ${d.monto} ${d.moneda} · ${d.concepto}` });
  return c.json({ pago: aPublico(creado) }, 201);
});

pagosRoutes.delete('/:id', requirePermission(PERMISO), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const id = c.req.param('id') as string;
  const [borrado] = await db.delete(pagos).where(eq(pagos.id, id)).returning();
  if (!borrado) return c.json({ error: 'no_encontrado', message: 'Este pago ya no existe.' }, 404);
  await registrarAuditoria({ userId: caller?.id ?? null, accion: 'pago.quitar', entidad: 'pagos', entidadId: id, detalle: `${borrado.nombre} · ${borrado.monto / 100} ${borrado.moneda}` });
  return c.json({ ok: true });
});
