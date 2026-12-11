// Arranque de producción: permisos, roles del sistema y UNA cuenta superadmin. Sin cuentas de prueba.
// Uso (dentro del contenedor de la API, una sola vez en una base nueva; es idempotente):
//   ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... node_modules/.bin/tsx src/db/seed-prod.ts
// Si la cuenta ya existe, no cambia su contraseña: solo le asegura el rol superadmin.

import { nombreParaGuardar } from '@luz/shared';
import { eq } from 'drizzle-orm';
import { auth } from '../lib/auth.js';
import { PERMISOS } from '../lib/permisos.js';
import { db, pool } from './index.js';
import { permissions, rolePermissions, roles, users } from './schema.js';

const ROLES = [
  { key: 'superadmin', name: 'Superadmin (Blakor)', scope: 'global' as const },
  { key: 'admin', name: 'Administrador del ministerio', scope: 'global' as const },
  { key: 'editor', name: 'Editor', scope: 'global' as const },
  { key: 'station_operator', name: 'Operador de estación', scope: 'station' as const },
];

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim() || 'Administrador';
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || password.length < 12) {
    throw new Error('Faltan ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 12 caracteres)');
  }

  for (const p of PERMISOS) {
    await db
      .insert(permissions)
      .values({ key: p.key, descripcion: p.descripcion, grupo: p.key.split(':')[0] })
      .onConflictDoUpdate({ target: permissions.key, set: { descripcion: p.descripcion } });
  }

  for (const role of ROLES) {
    await db
      .insert(roles)
      .values({ ...role, isSystem: true })
      .onConflictDoUpdate({ target: roles.key, set: { name: role.name, scope: role.scope, isSystem: true } });
  }
  const ids = new Map((await db.select().from(roles)).map((r) => [r.key, r.id]));

  // Permisos por defecto solo si el rol aún no tiene ninguno (no se pisan los cambios hechos desde el panel)
  for (const role of ROLES) {
    const roleId = ids.get(role.key)!;
    const [tiene] = await db.select({ k: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId));
    if (tiene) continue;
    const claves = PERMISOS.filter((p) => (p.roles as string[]).includes(role.key)).map((p) => p.key);
    if (claves.length) {
      await db.insert(rolePermissions).values(claves.map((k) => ({ roleId, permissionKey: k }))).onConflictDoNothing();
    }
  }

  const [existente] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!existente) {
    await auth.api.signUpEmail({ body: { email, password, name: nombreParaGuardar(name) } });
    console.log(`+ superadmin creado: ${email}`);
  } else {
    console.log(`= la cuenta ya existía: ${email} (contraseña sin cambios)`);
  }
  await db.update(users).set({ roleId: ids.get('superadmin')!, emailVerified: true }).where(eq(users.email, email));
  console.log('Arranque de producción listo.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
