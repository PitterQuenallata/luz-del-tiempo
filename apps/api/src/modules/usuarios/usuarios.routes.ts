import { rotarContrasenaLocutor } from '../radio/radio-sync.js';
import { Hono } from 'hono';
import { desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { join } from 'node:path';
import { datosPersonalesSchema, usuarioAltaSchema, soloDigitos, PAISES, PAIS_PREDETERMINADO, contrasenaInicial } from '@luz/shared';
import { auth } from '../../lib/auth.js';
import { loadCurrentUser, requirePermission } from '../../lib/authz.js';
import { registrarAuditoria } from '../../lib/audit.js';
import { normalizarNombre, nombreMostrar, separarNombreLegado } from '../../lib/validaciones.js';
import { separarTelefonoLegado } from '../../lib/telefono.js';
import { errorValidacion } from '../../lib/validar.js';
import { db } from '../../db/index.js';
import { auditLog, roles, stationBroadcasters, users } from '../../db/schema.js';

// Gestión de usuarios del panel (permiso usuarios:gestionar).
// Reglas: solo el superadmin asigna o modifica al superadmin; nadie se desactiva ni elimina a sí mismo.
// Eliminación: limpia si la cuenta nunca tuvo actividad; lógica si ya entró o hizo cambios.
export const usuariosRoutes = new Hono();

// Fotos de perfil: uploads/usuarios/<id>.webp (512x512). Las antiguas están en uploads/avatares/<id>.<ext>.
const CARPETA_FOTOS = join(process.cwd(), 'uploads', 'usuarios');
const CARPETA_FOTOS_ANTIGUA = join(process.cwd(), 'uploads', 'avatares');
const EXT_ANTIGUAS: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// Sin HEIC: el libvips de sharp no lo decodifica; Safari de iOS lo convierte a JPEG solo si el input no acepta heic.
const FORMATOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FOTO_BYTES = 12 * 1024 * 1024;

// Borra la foto del usuario en la carpeta nueva y en la antigua
async function borrarFotosDe(id: string) {
  await unlink(join(CARPETA_FOTOS, `${id}.webp`)).catch(() => undefined);
  for (const e of Object.keys(EXT_ANTIGUAS)) await unlink(join(CARPETA_FOTOS_ANTIGUA, `${id}.${e}`)).catch(() => undefined);
}

const nombreCompleto = (nombres: string, apellidos: string) => `${nombres} ${apellidos}`.replace(/\s+/g, ' ').trim();

const fotoUrl = (u: { id: string; image: string | null; updatedAt: Date }) =>
  u.image ? `/api/v1/usuarios/${u.id}/foto?v=${u.updatedAt.getTime()}` : null;

usuariosRoutes.get('/paises', requirePermission('usuarios:gestionar'), (c) =>
  c.json({ paises: PAISES, predeterminado: PAIS_PREDETERMINADO })
);

// Foto de perfil: el propio usuario o quien gestiona usuarios.
async function puedeVerCuenta(c: any, id: string): Promise<boolean> {
  const yo = await loadCurrentUser(c.req.raw.headers);
  if (!yo) return false;
  if (yo.id === id) return true;
  return yo.roleKey === 'superadmin' || yo.roleKey === 'admin';
}

usuariosRoutes.get('/:id/foto', async (c) => {
  const id = c.req.param('id') as string;
  if (!(await puedeVerCuenta(c, id))) return c.json({ error: 'sin_permiso' }, 403);
  const [u] = await db.select({ image: users.image }).from(users).where(eq(users.id, id));
  if (!u?.image) return c.json({ error: 'sin_foto' }, 404);
  const cabeceras = (tipo: string) => ({ 'Content-Type': tipo, 'Cache-Control': 'private, max-age=300' });
  try {
    return new Response(await readFile(join(CARPETA_FOTOS, `${id}.webp`)), { headers: cabeceras('image/webp') });
  } catch {
    // Antigua: uploads/avatares/<id>.<ext>
    const tipo = EXT_ANTIGUAS[u.image];
    if (!tipo) return c.json({ error: 'sin_foto' }, 404);
    try {
      return new Response(await readFile(join(CARPETA_FOTOS_ANTIGUA, `${id}.${u.image}`)), { headers: cabeceras(tipo) });
    } catch {
      return c.json({ error: 'sin_foto' }, 404);
    }
  }
});

usuariosRoutes.post('/:id/foto', async (c) => {
  const id = c.req.param('id') as string;
  if (!(await puedeVerCuenta(c, id))) return c.json({ error: 'sin_permiso' }, 403);
  const body = await c.req.parseBody();
  const archivo = body['foto'];
  if (!(archivo instanceof File)) return c.json({ error: 'validacion', campo: 'foto', message: 'Selecciona una imagen.' }, 422);
  if (!FORMATOS_FOTO.includes(archivo.type)) return c.json({ error: 'validacion', campo: 'foto', message: 'La foto debe ser JPG, PNG o WebP.' }, 422);
  if (archivo.size > MAX_FOTO_BYTES) return c.json({ error: 'validacion', campo: 'foto', message: 'La foto no puede pesar más de 12 MB.' }, 422);

  // Se endereza (EXIF), se recorta cuadrada a 512x512 y se comprime a WebP
  let salida: Buffer;
  try {
    salida = await sharp(Buffer.from(await archivo.arrayBuffer()))
      .rotate()
      .resize(512, 512, { fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return c.json({ error: 'validacion', campo: 'foto', message: 'El archivo no es una imagen válida.' }, 422);
  }

  await mkdir(CARPETA_FOTOS, { recursive: true });
  await borrarFotosDe(id);
  await writeFile(join(CARPETA_FOTOS, `${id}.webp`), salida);
  await db.update(users).set({ image: 'webp', updatedAt: new Date() }).where(eq(users.id, id));
  return c.json({ ok: true });
});

usuariosRoutes.get('/', requirePermission('usuarios:gestionar'), async (c) => {
  const estado = c.req.query('estado') ?? 'vigentes'; // vigentes | eliminados | todos
  const filtro =
    estado === 'eliminados' ? isNotNull(users.deletedAt) : estado === 'todos' ? undefined : isNull(users.deletedAt);

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      phoneCode: users.phoneCode,
      phone: users.phone,
      image: users.image,
      updatedAt: users.updatedAt,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      mustChangePassword: users.mustChangePassword,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      roleKey: roles.key,
      roleName: roles.name,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(filtro)
    .orderBy(desc(users.createdAt));

  return c.json({
    usuarios: rows.map((r) => {
      const nombres = separarNombreLegado(r.name, r.firstName, r.lastName);
      const tel = separarTelefonoLegado(r.phone, r.phoneCode);
      return { ...r, name: nombreMostrar(r.name) ?? r.name, ...nombres, phoneCode: tel.codigo, phone: tel.numero, fotoUrl: fotoUrl(r) };
    }),
  });
});

usuariosRoutes.post('/', requirePermission('usuarios:gestionar'), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const parsed = usuarioAltaSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const { firstName, lastName, email, phoneCode, phone, roleKey } = parsed.data;

  if (roleKey === 'superadmin' && caller?.roleKey !== 'superadmin') {
    return c.json({ error: 'sin_permiso', message: 'Solo el superadmin puede crear otro superadmin.' }, 403);
  }
  const [role] = await db.select().from(roles).where(eq(roles.key, roleKey));
  if (!role) return c.json({ error: 'validacion', campo: 'roleKey', message: 'El rol seleccionado no existe.' }, 422);

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return c.json({ error: 'correo_existente', campo: 'email', message: 'Ya existe una cuenta con ese correo.' }, 409);

  const password = contrasenaInicial(lastName);
  const nombre = nombreCompleto(firstName, lastName);
  const created = await auth.api.signUpEmail({ body: { name: nombre, email, password } });

  const numero = phone ? soloDigitos(phone) : null;
  await db
    .update(users)
    .set({
      firstName, lastName, roleId: role.id, phoneCode: numero ? phoneCode : null, phone: numero,
      emailVerified: true, mustChangePassword: true,
    })
    .where(eq(users.id, created.user.id));

  await registrarAuditoria({
    userId: caller?.id ?? null, accion: 'usuario.crear', entidad: 'usuario', entidadId: created.user.id,
    detalle: `${normalizarNombre(nombre)} <${email}> (${role.name})`,
  });

  return c.json({ usuario: { id: created.user.id, name: normalizarNombre(nombre), email, roleKey: role.key, roleName: role.name }, contrasenaInicial: password }, 201);
});

usuariosRoutes.patch('/:id', requirePermission('usuarios:gestionar'), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const id = c.req.param('id') as string;
  const body = await c.req.json<{
    firstName?: string; lastName?: string; phoneCode?: string; phone?: string | null;
    roleKey?: string; isActive?: boolean;
  }>();

  const [target] = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, phoneCode: users.phoneCode, phone: users.phone, isActive: users.isActive, roleId: users.roleId, roleKey: roles.key, roleName: roles.name, deletedAt: users.deletedAt })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, id));
  if (!target || target.deletedAt) return c.json({ error: 'no_encontrado' }, 404);

  const callerIsSuper = caller?.roleKey === 'superadmin';
  if (target.roleKey === 'superadmin' && !callerIsSuper) {
    return c.json({ error: 'sin_permiso', message: 'Solo el superadmin puede modificar al superadmin.' }, 403);
  }
  if (body.isActive === false && caller?.id === id) {
    return c.json({ error: 'auto_desactivacion', message: 'No puedes desactivar tu propia cuenta.' }, 422);
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  const cambios: Record<string, unknown> = {};

  if (body.firstName !== undefined || body.lastName !== undefined || body.phone !== undefined || body.phoneCode !== undefined) {
    const parsed = datosPersonalesSchema.safeParse({
      firstName: body.firstName ?? target.firstName ?? '',
      lastName: body.lastName ?? target.lastName ?? '',
      phoneCode: body.phoneCode ?? target.phoneCode ?? PAIS_PREDETERMINADO,
      phone: body.phone === undefined ? target.phone ?? '' : body.phone ?? '',
    });
    if (!parsed.success) return errorValidacion(c, parsed.error);
    const d = parsed.data;
    const numero = d.phone ? soloDigitos(d.phone) : null;
    patch.firstName = d.firstName;
    patch.lastName = d.lastName;
    patch.name = nombreCompleto(d.firstName, d.lastName);
    patch.phoneCode = numero ? d.phoneCode : null;
    patch.phone = numero;
    if (body.firstName !== undefined || body.lastName !== undefined) {
      cambios.nombre = { de: target.firstName && target.lastName ? normalizarNombre(nombreCompleto(target.firstName, target.lastName)) : null, a: normalizarNombre(String(patch.name)) };
    }
    if (body.phone !== undefined || body.phoneCode !== undefined) {
      cambios.telefono = { a: numero ? `${d.phoneCode} ${numero}` : null };
    }
  }
  if (body.roleKey !== undefined && body.roleKey !== target.roleKey) {
    if (body.roleKey === 'superadmin' && !callerIsSuper) {
      return c.json({ error: 'sin_permiso', message: 'Solo el superadmin puede asignar el rol superadmin.' }, 403);
    }
    const [role] = await db.select().from(roles).where(eq(roles.key, body.roleKey));
    if (!role) return c.json({ error: 'validacion', campo: 'roleKey', message: 'El rol seleccionado no existe.' }, 422);
    patch.roleId = role.id;
    cambios.rol = { de: target.roleName, a: role.name };
  }
  if (typeof body.isActive === 'boolean' && body.isActive !== target.isActive) {
    patch.isActive = body.isActive;
    cambios.estado = { de: target.isActive ? 'Activo' : 'Inactivo', a: body.isActive ? 'Activo' : 'Inactivo' };
  }

  await db.update(users).set(patch).where(eq(users.id, id));
  if (Object.keys(cambios).length > 0) {
    const soloEstado = Object.keys(cambios).length === 1 && cambios.estado;
    await registrarAuditoria({
      userId: caller?.id ?? null,
      accion: soloEstado ? (body.isActive ? 'usuario.activar' : 'usuario.desactivar') : 'usuario.editar',
      entidad: 'usuario', entidadId: id, cambios,
    });
  }
  return c.json({ ok: true });
});

// Eliminar: limpio si la cuenta nunca tuvo actividad; lógico si ya entró o hizo cambios.
usuariosRoutes.delete('/:id', requirePermission('usuarios:gestionar'), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const id = c.req.param('id') as string;
  if (caller?.id === id) return c.json({ error: 'auto_eliminacion', message: 'No puedes eliminar tu propia cuenta.' }, 422);

  const [target] = await db
    .select({ id: users.id, email: users.email, name: users.name, lastLoginAt: users.lastLoginAt, roleKey: roles.key })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, id));
  if (!target) return c.json({ error: 'no_encontrado' }, 404);
  if (target.roleKey === 'superadmin' && caller?.roleKey !== 'superadmin') {
    return c.json({ error: 'sin_permiso', message: 'Solo el superadmin puede eliminar al superadmin.' }, 403);
  }

  const [{ acciones }] = await db
    .select({ acciones: sql<number>`count(*)::int` })
    .from(auditLog)
    .where(eq(auditLog.userId, id));
  const tuvoActividad = Boolean(target.lastLoginAt) || acciones > 0;
  // Estaciones donde era locutor: al quitarlo, su contraseña de locutor cambia
  const estacionesDeLocutor = (await db.select({ stationId: stationBroadcasters.stationId }).from(stationBroadcasters).where(eq(stationBroadcasters.userId, id))).map((r) => r.stationId);

  if (tuvoActividad) {
    await db.update(users).set({ deletedAt: new Date(), isActive: false, updatedAt: new Date() }).where(eq(users.id, id));
    await registrarAuditoria({
      userId: caller?.id ?? null, accion: 'usuario.eliminar_logico', entidad: 'usuario', entidadId: id,
      detalle: `${normalizarNombre(target.name)} <${target.email}>`,
    });
    for (const est of estacionesDeLocutor) await rotarContrasenaLocutor(est);
    return c.json({ ok: true, tipo: 'logica' });
  }

  await db.delete(users).where(eq(users.id, id));
  await borrarFotosDe(id);
  await registrarAuditoria({
    userId: caller?.id ?? null, accion: 'usuario.eliminar', entidad: 'usuario', entidadId: id,
    detalle: `${normalizarNombre(target.name)} <${target.email}> (sin actividad: borrado limpio)`,
  });
  for (const est of estacionesDeLocutor) await rotarContrasenaLocutor(est);
  return c.json({ ok: true, tipo: 'limpia' });
});
