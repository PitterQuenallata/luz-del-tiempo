import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { desc, isNotNull, sql } from 'drizzle-orm';
import { loadCurrentUser, requirePermission } from '../../lib/authz.js';
import { registrarAuditoria } from '../../lib/audit.js';
import { db } from '../../db/index.js';
import { broadcastSessions } from '../../db/schema.js';

// Versiones del emisor (Windows y macOS) y actualizaciones automáticas.
// El superadmin sube desde el panel lo que deja la compilación:
// - Windows: el instalador (*-setup.exe) y su firma (.sig). El mismo .exe sirve para descargar y para actualizar.
// - macOS: el .dmg (para instalar en una Mac nueva), el paquete de actualización (*.app.tar.gz) y su firma (.sig).
// La firma se genera al compilar con la clave de actualizaciones. El emisor consulta
// /public/emisor/actualizacion/{target}/{arch}/{version} y, si hay una versión más nueva de su sistema, la descarga,
// verifica la firma y la instala. Archivos en uploads/emisor; la versión vigente de cada sistema en su manifiesto.
const CARPETA = join(process.cwd(), 'uploads', 'emisor');
const PLATAFORMAS = ['windows', 'macos'] as const;
type Plataforma = (typeof PLATAFORMAS)[number];
// ultima.json se mantiene para Windows: es el nombre que ya existía
const MANIFIESTOS: Record<Plataforma, string> = {
  windows: join(CARPETA, 'ultima.json'),
  macos: join(CARPETA, 'ultima-macos.json'),
};
// Nombres que se guardan (y los únicos que se sirven)
const NOMBRE_VALIDO = /^emisor-\d+\.\d+\.\d+-(setup\.exe|macos\.dmg|macos\.app\.tar\.gz)$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const MAX_BYTES = 160 * 1024 * 1024;

interface Publicada {
  version: string;
  notas: string;
  fecha: string;
  /** Lo que baja el actualizador (Windows: el .exe; macOS: el .app.tar.gz) */
  archivo: string;
  /** Lo que se descarga para instalar (macOS: el .dmg). En Windows es el mismo archivo. */
  descarga?: string;
  firma: string;
  /** Tamaño de la descarga */
  bytes: number;
}

async function publicada(plataforma: Plataforma): Promise<Publicada | null> {
  try {
    return JSON.parse(await readFile(MANIFIESTOS[plataforma], 'utf8')) as Publicada;
  } catch {
    return null;
  }
}

async function publicadas() {
  const [windows, macos] = await Promise.all([publicada('windows'), publicada('macos')]);
  return { windows, macos };
}

/** 1 si a > b, -1 si a < b, 0 si son iguales ("0.10.0" > "0.9.3") */
function comparar(a: string, b: string) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  }
  return 0;
}

/** Dirección pública de la API (detrás de Caddy llega como http: se respeta X-Forwarded-Proto) */
function basePublica(c: Context) {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL.replace(/\/$/, '');
  const u = new URL(c.req.url);
  const proto = c.req.header('x-forwarded-proto') ?? u.protocol.replace(':', '');
  const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? u.host;
  return `${proto}://${host}`;
}

const urlDescarga = (c: Context, archivo: string) => `${basePublica(c)}/api/v1/public/emisor/descargas/${archivo}`;

// ---------- Público (lo usa el emisor, sin sesión) ----------

export const emisorPublicoRoutes = new Hono();

// Formato del actualizador de Tauri: 204 si no hay nada nuevo; si no, versión, notas, URL y firma.
// target llega como "windows" o "darwin" (macOS).
emisorPublicoRoutes.get('/actualizacion/:target/:arch/:actual', async (c) => {
  const target = c.req.param('target');
  const plataforma: Plataforma | null = target === 'windows' ? 'windows' : target === 'darwin' ? 'macos' : null;
  const actual = (c.req.param('actual') ?? '0.0.0').split('-')[0];
  const v = plataforma ? await publicada(plataforma) : null;
  if (!v || !VERSION.test(actual) || comparar(v.version, actual) <= 0) {
    return c.body(null, 204);
  }
  return c.json({ version: v.version, notes: v.notas, pub_date: v.fecha, url: urlDescarga(c, v.archivo), signature: v.firma });
});

// Última versión de cada sistema (para los botones de descarga)
emisorPublicoRoutes.get('/ultima', async (c) => {
  const p = await publicadas();
  const resumen = (v: Publicada | null) =>
    v ? { version: v.version, notas: v.notas, fecha: v.fecha, bytes: v.bytes, url: urlDescarga(c, v.descarga ?? v.archivo) } : null;
  return c.json({ windows: resumen(p.windows), macos: resumen(p.macos) });
});

const TIPOS: [RegExp, string, (v: string) => string][] = [
  [/-setup\.exe$/, 'application/vnd.microsoft.portable-executable', (v) => `Emisor La Luz del Tiempo ${v}.exe`],
  [/-macos\.dmg$/, 'application/x-apple-diskimage', (v) => `Emisor La Luz del Tiempo ${v}.dmg`],
  [/-macos\.app\.tar\.gz$/, 'application/gzip', (v) => `Emisor La Luz del Tiempo ${v}.app.tar.gz`],
];

emisorPublicoRoutes.get('/descargas/:archivo', async (c) => {
  const archivo = c.req.param('archivo') ?? '';
  if (!NOMBRE_VALIDO.test(archivo)) return c.json({ error: 'no_encontrado' }, 404);
  const [, tipo, nombre] = TIPOS.find(([r]) => r.test(archivo))!;
  const version = archivo.match(/^emisor-(\d+\.\d+\.\d+)-/)?.[1] ?? '';
  try {
    const bytes = await readFile(join(CARPETA, archivo));
    return new Response(bytes, {
      headers: {
        'Content-Type': tipo,
        'Content-Disposition': `attachment; filename="${nombre(version)}"`,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return c.json({ error: 'no_encontrado' }, 404);
  }
});

// ---------- Panel ----------

export const emisorVersionesRoutes = new Hono();

// Versión publicada y qué versión tiene cada PC (según sus transmisiones)
emisorVersionesRoutes.get('/emisor/versiones', requirePermission('estaciones:todas'), async (c) => {
  const equipos = await db
    .select({
      equipo: broadcastSessions.equipo,
      version: sql<string>`(array_agg(${broadcastSessions.version} order by ${broadcastSessions.lastSeenAt} desc))[1]`,
      sistema: sql<string | null>`(array_agg(${broadcastSessions.sistema} order by ${broadcastSessions.lastSeenAt} desc))[1]`,
      ultimaVez: sql<string>`max(${broadcastSessions.lastSeenAt})`,
    })
    .from(broadcastSessions)
    .where(isNotNull(broadcastSessions.equipo))
    .groupBy(broadcastSessions.equipo)
    .orderBy(desc(sql`max(${broadcastSessions.lastSeenAt})`));
  return c.json({ publicadas: await publicadas(), equipos });
});

// Publicar una versión de un sistema.
// Windows: instalador NSIS (*-setup.exe) y su firma (*-setup.exe.sig).
// macOS: el .dmg, el paquete de actualización (*.app.tar.gz) y su firma (*.app.tar.gz.sig).
emisorVersionesRoutes.post(
  '/emisor/versiones',
  requirePermission('servidores:configurar'),
  bodyLimit({ maxSize: MAX_BYTES, onError: (c) => c.json({ error: 'validacion', message: 'Los archivos pesan más de 160 MB.' }, 413) }),
  async (c) => {
    const body = await c.req.parseBody();
    const plataforma = String(body.plataforma ?? 'windows') as Plataforma;
    const version = String(body.version ?? '').trim();
    const notas = String(body.notas ?? '').trim().slice(0, 2000);
    const instalador = body.instalador;
    const paquete = body.paquete;
    const firma = body.firma;
    const error = (campo: string, message: string) => c.json({ error: 'validacion', campo, message }, 422);
    const termina = (f: unknown, ext: string): f is File => f instanceof File && f.name.toLowerCase().endsWith(ext);

    if (!PLATAFORMAS.includes(plataforma)) return error('plataforma', 'Elige Windows o macOS.');
    if (!VERSION.test(version)) return error('version', 'La versión debe tener el formato 0.2.0.');
    if (plataforma === 'windows') {
      if (!termina(instalador, '.exe')) return error('instalador', 'Sube el instalador .exe (el que termina en -setup.exe).');
      if (!termina(firma, '.exe.sig')) return error('firma', 'Sube la firma …-setup.exe.sig que está junto al instalador.');
    } else {
      if (!termina(instalador, '.dmg')) return error('instalador', 'Sube el instalador .dmg (carpeta bundle/dmg).');
      if (!termina(paquete, '.app.tar.gz')) return error('paquete', 'Sube el paquete de actualización …app.tar.gz (carpeta bundle/macos).');
      if (!termina(firma, '.app.tar.gz.sig')) return error('firma', 'Sube la firma …app.tar.gz.sig que está junto al paquete.');
    }
    const anterior = await publicada(plataforma);
    if (anterior && comparar(version, anterior.version) <= 0) {
      return error('version', `Ya está publicada la ${anterior.version} para ${plataforma === 'windows' ? 'Windows' : 'macOS'}. La nueva debe ser mayor.`);
    }
    // Sin la versión del instalador en su nombre, se confía en la indicada (el actualizador verifica la firma)
    const marca = (instalador as File).name.match(/_(\d+\.\d+\.\d+)_/)?.[1];
    if (marca && marca !== version) return error('version', `El instalador es de la versión ${marca}, no de la ${version}.`);
    const textoFirma = (await (firma as File).text()).trim();
    if (textoFirma.length < 40) return error('firma', 'La firma está vacía o no es válida.');

    await mkdir(CARPETA, { recursive: true });
    const guardar = async (f: File, nombre: string) => {
      const bytes = Buffer.from(await f.arrayBuffer());
      await writeFile(join(CARPETA, nombre), bytes);
      return bytes.length;
    };
    let nueva: Publicada;
    if (plataforma === 'windows') {
      const archivo = `emisor-${version}-setup.exe`;
      const bytes = await guardar(instalador as File, archivo);
      nueva = { version, notas, fecha: new Date().toISOString(), archivo, firma: textoFirma, bytes };
    } else {
      const descarga = `emisor-${version}-macos.dmg`;
      const archivo = `emisor-${version}-macos.app.tar.gz`;
      const bytes = await guardar(instalador as File, descarga);
      await guardar(paquete as File, archivo);
      nueva = { version, notas, fecha: new Date().toISOString(), archivo, descarga, firma: textoFirma, bytes };
    }
    // Escritura atómica del manifiesto: el emisor nunca lee uno a medias
    const manifiesto = MANIFIESTOS[plataforma];
    await writeFile(`${manifiesto}.tmp`, JSON.stringify(nueva, null, 2));
    await rename(`${manifiesto}.tmp`, manifiesto);

    const actor = await loadCurrentUser(c.req.raw.headers);
    const nombreSistema = plataforma === 'windows' ? 'Windows' : 'macOS';
    await registrarAuditoria({ userId: actor?.id ?? null, accion: 'emisor.publicar', entidad: 'emisor', entidadId: `${plataforma}-${version}`, detalle: `Versión ${version} para ${nombreSistema} publicada` });
    return c.json({ publicada: nueva }, 201);
  },
);
