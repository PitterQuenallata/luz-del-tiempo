// Copias de seguridad (como AzuraCast): un archivo .tar.gz con la base de datos, la configuración de la radio y las fotos.
// Se guardan en RESPALDOS_DIR. Se descargan desde el panel (superadmin), así llegan al PC.
// La base se exporta con pg_dump (PG_DUMP_BIN si no está en el PATH). Los audios y los instaladores del emisor NO van: son muy grandes.
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { sistemaAjustes } from '../db/schema.js';
import path from 'node:path';

export const CARPETA_RESPALDOS = process.env.RESPALDOS_DIR ?? path.resolve(process.cwd(), 'respaldos');
const CONFIG_RADIO = process.env.RADIO_CONFIG_DIR ?? path.resolve(process.cwd(), '../../infra/radio/data/config');
const CARPETA_UPLOADS = path.join(process.cwd(), 'uploads');
const PATRON = /^respaldo-[0-9T-]+\.tar\.gz$/;

function ejecutar(comando: string, args: string[], opciones: { env?: NodeJS.ProcessEnv; salida?: string } = {}): Promise<void> {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(comando, args, { env: opciones.env ?? process.env, stdio: ['ignore', opciones.salida ? 'pipe' : 'ignore', 'pipe'] });
    let errores = '';
    hijo.stderr?.on('data', (d) => (errores += d.toString()));
    hijo.on('error', rechazar);
    hijo.on('close', (codigo) => (codigo === 0 ? resolver() : rechazar(new Error(`${comando} salió con ${codigo}: ${errores.slice(0, 300)}`))));
  });
}

/** Crea una copia nueva. Devuelve el nombre del archivo. */
export async function crearRespaldo(): Promise<string> {
  await mkdir(CARPETA_RESPALDOS, { recursive: true });
  const marca = new Date().toISOString().slice(0, 16).replace(/:/g, '');
  const nombre = `respaldo-${marca}.tar.gz`;
  const tmp = path.join(CARPETA_RESPALDOS, `tmp-${marca}`);
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  try {
    // 1. Base de datos (formato SQL, legible y restaurable con psql)
    const pgDump = process.env.PG_DUMP_BIN ?? 'pg_dump';
    await ejecutar(pgDump, ['--no-owner', '--no-privileges', '-f', path.join(tmp, 'base-de-datos.sql'), process.env.DATABASE_URL ?? '']);
    // 2. Configuración de la radio (emisoras, listas, horarios, estado); sin audios
    await cp(CONFIG_RADIO, path.join(tmp, 'radio-config'), { recursive: true, filter: (origen) => !origen.includes(`${path.sep}ahora`) });
    // 3. Fotos (uploads/usuarios, contenido…); sin uploads/emisor: los instaladores pesan mucho y se pueden volver a subir
    const carpetaEmisor = path.join(CARPETA_UPLOADS, 'emisor');
    await cp(CARPETA_UPLOADS, path.join(tmp, 'uploads'), { recursive: true, filter: (origen) => origen !== carpetaEmisor && !origen.startsWith(carpetaEmisor + path.sep) }).catch((err) => {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; // aún no hay fotos subidas
    });
    // 4. Índice con lo que contiene
    await writeFile(path.join(tmp, 'LEEME.txt'), `Copia de La Luz del Tiempo\nFecha: ${new Date().toISOString()}\nContenido: base de datos (SQL), configuración de la radio (radio-config) y fotos (uploads). Sin audios ni instaladores.\n`);
    // 5. Comprimir
    await ejecutar('tar', ['-czf', path.join(CARPETA_RESPALDOS, nombre), '-C', tmp, '.']);
    // Solo el dueño la lee: la copia lleva las contraseñas de los locutores
    await chmod(path.join(CARPETA_RESPALDOS, nombre), 0o600);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  // La retención la fija el panel (Sistema, ajustes): se lee de la base en cada copia
  await limpiarViejos(await diasDeRetencion());
  // Copia externa (si el panel tiene destino). Si falla, la copia local ya quedó hecha.
  const destino = (await leerAjustesSistema()).copiaExternaDestino;
  if (destino) {
    try {
      // -a conserva el modo 600 del archivo (las copias llevan contraseñas de locutor)
      await ejecutar('rsync', ['-a', '--timeout=120', path.join(CARPETA_RESPALDOS, nombre), destino]);
    } catch (err) {
      throw new Error(`La copia se hizo aquí (${nombre}), pero no se pudo enviar a ${destino}: ${(err as Error).message}`);
    }
  }
  return nombre;
}

// Destino válido: ruta absoluta local o usuario@servidor:/ruta absoluta. Sin guion inicial (no se confunde con una opción).
export const PATRON_DESTINO = /^(?:[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:)?\/[A-Za-z0-9._\/-]*$/;

export interface RespaldoInfo { nombre: string; bytes: number; creado: string }

export async function listarRespaldos(): Promise<RespaldoInfo[]> {
  try {
    const nombres = (await readdir(CARPETA_RESPALDOS)).filter((n) => PATRON.test(n));
    const filas = await Promise.all(nombres.map(async (nombre) => {
      const s = await stat(path.join(CARPETA_RESPALDOS, nombre));
      return { nombre, bytes: s.size, creado: s.mtime.toISOString() };
    }));
    return filas.sort((a, b) => (a.creado < b.creado ? 1 : -1));
  } catch {
    return [];
  }
}

/** Ruta de un respaldo, o null si el nombre no es válido o no existe (evita salir de la carpeta). */
export function rutaRespaldo(nombre: string): string | null {
  if (!PATRON.test(nombre)) return null;
  return path.join(CARPETA_RESPALDOS, nombre);
}

/** Borra las copias más viejas que `dias`. Devuelve cuántas borró. */
export async function limpiarViejos(dias: number): Promise<number> {
  const limite = Date.now() - dias * 86_400_000;
  let borradas = 0;
  for (const r of await listarRespaldos()) {
    if (new Date(r.creado).getTime() < limite) {
      await rm(path.join(CARPETA_RESPALDOS, r.nombre), { force: true });
      borradas++;
    }
  }
  return borradas;
}

export interface AjustesSistema { respaldoActivo: boolean; respaldoHora: string; respaldoDiasRetencion: number; muestrasDiasRetencion: number; copiaExternaDestino: string }

/** Lee los ajustes del sistema; si no hay fila, la crea con los valores por defecto. */
export async function leerAjustesSistema(): Promise<AjustesSistema> {
  const [fila] = await db.select().from(sistemaAjustes).where(eq(sistemaAjustes.id, 1));
  if (fila) return fila;
  await db.insert(sistemaAjustes).values({ id: 1 }).onConflictDoNothing();
  const [creada] = await db.select().from(sistemaAjustes).where(eq(sistemaAjustes.id, 1));
  return creada!;
}

/** Días que se guardan las copias (ajuste del panel). */
export async function diasDeRetencion(): Promise<number> {
  return (await leerAjustesSistema()).respaldoDiasRetencion;
}
