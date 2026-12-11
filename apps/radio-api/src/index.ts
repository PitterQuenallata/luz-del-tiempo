import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { serve } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { config } from './config.js';
import { radioApiOpenApi } from './openapi.js';
import { estadoApagado, estadoIcecastDe } from './icecast.js';
import {
  estacionEntradaSchema,
  guardarEstacion,
  enCola,
  guardarEstaciones,
  leerEstaciones,
  leerProceso,
  quitarEstacion,
  sinSecretos,
  slugSchema,
} from './stations.js';
import { programas, reiniciarPrograma } from './supervisor.js';
import { borrarAudio, CALIDADES_MP3, convertirAMp3, espacioUsado, EXTENSIONES, guardarAudio, listarAudios, nombreSeguro, rutaAudio, SubidaError } from './tracks.js';
import { mkdir, readFile, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ControlError, comandoEmisora } from './control.js';
import { estadoVolumen, iniciarMedidorDeVolumen, volumenAlAire } from './volumen.js';
import { escribirMetadatos, guardarPlaylists, leerListas, leerPistasDePlaylist, migrarListas, pistasFaltantes, playlistsSchema } from './playlists.js';

/**
 * API 2 (radio-api). Solo la API 1 le habla, con un token interno.
 * Maneja la configuración de Liquidsoap, los audios del AutoDJ y lee los oyentes de Icecast.
 */
const app = new Hono();

app.get('/health', (c) => c.json({ status: 'ok' }));

// Documentación (Swagger UI). Pública porque no tiene datos sensibles; la API solo es alcanzable desde la red interna.
app.get('/openapi.json', (c) => c.json(radioApiOpenApi));
app.get('/docs', (c) =>
  c.html(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>radio-api · Documentación</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui', deepLinking: true });
  </script>
</body>
</html>`),
);

// --- Token interno -------------------------------------------------------
const tokenEsperado = Buffer.from(config.token);
app.use('/v1/*', async (c, next) => {
  const recibido = Buffer.from((c.req.header('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
  if (recibido.length !== tokenEsperado.length || !timingSafeEqual(recibido, tokenEsperado)) {
    return c.json({ error: 'no_autorizado' }, 401);
  }
  await next();
});

// Valida el :slug de todas las rutas de estación
app.use('/v1/stations/:slug/*', async (c, next) => {
  if (!slugSchema.safeParse(c.req.param('slug')).success) return c.json({ error: 'slug_invalido' }, 400);
  await next();
});

// --- Estaciones ----------------------------------------------------------
app.get('/v1/stations', async (c) => {
  const estaciones = await leerEstaciones();
  const { mapa: estado, respondio } = await estadoIcecastDe(estaciones);
  return c.json({
    icecastOnline: respondio || estaciones.length === 0,
    stations: estaciones.map((e) => ({
      ...sinSecretos(e),
      status: conOyentesHls(e, estado.get(e.mount) ?? estadoApagado(e.mount)),
    })),
  });
});

app.get('/v1/stations/:slug', async (c) => {
  const e = (await leerEstaciones()).find((s) => s.slug === c.req.param('slug'));
  if (!e) return c.json({ error: 'no_existe' }, 404);
  const { mapa: estado } = await estadoIcecastDe([e]);
  return c.json({
    ...sinSecretos(e),
    status: conOyentesHls(e, estado.get(e.mount) ?? estadoApagado(e.mount)),
    storageUsedBytes: await espacioUsado(e.slug),
    proceso: await leerProceso(e.slug),
  });
});

app.put('/v1/stations/:slug', async (c) => {
  const slug = c.req.param('slug');
  if (!slugSchema.safeParse(slug).success) return c.json({ error: 'slug_invalido' }, 400);
  const datos = estacionEntradaSchema.safeParse(await c.req.json().catch(() => null));
  if (!datos.success) return c.json({ error: 'datos_invalidos', issues: datos.error.issues }, 400);

  const r = await guardarEstacion(slug, datos.data);
  if ('error' in r) {
    if (r.error === 'puertos_requeridos') {
      return c.json({ error: r.error, message: 'La API debe mandar los puertos de la estación (icecastPort, controlPort, harborPort)' }, 400);
    }
    return c.json({ error: r.error, message: `El mount ya lo usa la estación ${r.slug}` }, 409);
  }
  return c.json(sinSecretos(r.estacion), r.creada ? 201 : 200);
});

app.delete('/v1/stations/:slug', async (c) => {
  const ok = await quitarEstacion(c.req.param('slug'));
  return ok ? c.body(null, 204) : c.json({ error: 'no_existe' }, 404);
});

// Solo oyentes, para que la API 1 guarde muestras cada 1–5 minutos
app.get('/v1/listeners', async (c) => {
  const estaciones = await leerEstaciones();
  const { mapa: estado } = await estadoIcecastDe(estaciones);
  return c.json({
    sampledAt: new Date().toISOString(),
    stations: estaciones.map((e) => {
      const icecast = estado.get(e.mount)?.listeners ?? 0;
      const hls = oyentesHls(e.slug);
      return { slug: e.slug, listeners: icecast + hls, icecast, hls };
    }),
  });
});

// --- Audios del AutoDJ ---------------------------------------------------
app.get('/v1/stations/:slug/tracks', async (c) => {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);
  const tracks = await listarAudios(slug);
  return c.json({
    tracks,
    storageUsedBytes: tracks.reduce((t, a) => t + a.sizeBytes, 0),
    storageQuotaBytes: e.storage_quota_mb * 1024 * 1024,
  });
});

// Subida en flujo: el cuerpo es el audio crudo (application/octet-stream) y el nombre va en X-Nombre-Archivo
// (codificado con encodeURIComponent). Nunca se carga el archivo entero en memoria (el contenedor tiene poca).
// El límite y la cuota se validan con Content-Length antes de leer el cuerpo; por eso no se usa bodyLimit (que bufferiza).
app.post('/v1/stations/:slug/tracks', async (c) => {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);

  let original = '';
  try {
    original = decodeURIComponent(c.req.header('X-Nombre-Archivo') ?? '');
  } catch { /* nombre mal codificado: queda vacío */ }
  if (!original) return c.json({ error: 'falta_nombre', message: 'Envía el nombre en el encabezado X-Nombre-Archivo' }, 400);
  const nombre = nombreSeguro(original);
  if (!nombre) return c.json({ error: 'formato_no_permitido', permitidos: EXTENSIONES }, 400);

  const largo = c.req.header('Content-Length');
  if (!largo || !/^\d+$/.test(largo)) return c.json({ error: 'falta_content_length' }, 411);
  const tamano = Number(largo);
  if (tamano > config.maxUploadBytes) return c.json({ error: 'archivo_muy_grande' }, 413);
  if (!c.req.raw.body || tamano === 0) return c.json({ error: 'falta_archivo' }, 400);

  const cuota = e.storage_quota_mb * 1024 * 1024;
  if ((await espacioUsado(slug)) + tamano > cuota) return c.json({ error: 'cuota_excedida' }, 409);

  try {
    return c.json(await guardarAudio(slug, nombre, c.req.raw.body, tamano, config.maxUploadBytes), 201);
  } catch (err) {
    if (err instanceof SubidaError) return c.json({ error: err.codigo }, err.codigo === 'archivo_muy_grande' ? 413 : 400);
    console.error('[radio-api] subida fallida:', (err as Error).message);
    return c.json({ error: 'subida_fallida' }, 500);
  }
});

// Lee un audio guardado: la API 1 usa esto para leer sus etiquetas (título, artista, álbum…)
// Siguiente lista de la rotación: Liquidsoap pone cada lista completa en su turno, de arriba abajo.
// Solo cuentan las listas con audios y que no sean programadas (esas suenan en su hora, fuera de la rotación).
async function siguienteDeRotacion(e: { slug: string; playlists?: { id: string }[] }, listaActual: string): Promise<string | null> {
  const programadas = new Set<string>();
  try {
    for (const linea of (await readFile(path.join(config.configDir, 'programas.txt'), 'utf8')).split('\n')) {
      const [clave, modo] = linea.split(';');
      if (clave?.startsWith(`${e.slug}/`) && modo === 'programada') programadas.add(clave.slice(e.slug.length + 1));
    }
  } catch { /* sin programas.txt: todas en rotación */ }
  // Nombre y número de audios van en listas.txt (en vivo); el orden de la rotación es el de stations.json
  const listas = await leerListas();
  const rotacion = (e.playlists ?? [])
    .map((p) => ({ ...listas.get(`${e.slug}/${p.id}`), id: p.id }))
    .filter((p) => (p.pistas ?? 0) > 0 && !programadas.has(p.id));
  const nombres = rotacion.map((p) => p.nombre ?? '');
  const i = nombres.indexOf(listaActual);
  if (i < 0 || nombres.length < 2) return null;
  return nombres[(i + 1) % nombres.length] ?? null;
}

// Ahora suena: lo escribe Liquidsoap al cambiar de pista (ahora/<slug>.txt: título, artista, lista, inicio en unix)
// Oyentes por HLS: cuenta cada cliente que pidió una lista .m3u8 en los últimos 30 s.
// Solo se guarda un hash (con sal aleatoria por arranque), nunca la IP ni el navegador. Vive en memoria.
const VENTANA_HLS_MS = 30_000;
const SAL_HLS = randomBytes(16).toString('hex');
const vistosHls = new Map<string, Map<string, number>>();

function anotarOyenteHls(slug: string, req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() ?? '';
  const navegador = req.headers.get('user-agent') ?? '';
  const clave = createHash('sha256').update(SAL_HLS + ip + navegador).digest('hex').slice(0, 24);
  let mapa = vistosHls.get(slug);
  if (!mapa) {
    mapa = new Map();
    vistosHls.set(slug, mapa);
  }
  mapa.set(clave, Date.now());
}

/** Oyentes «ahora» = Icecast + HLS (lo que ven la web y el panel). */
function conOyentesHls<T extends { listeners: number }>(e: { slug: string }, status: T): T {
  return { ...status, listeners: status.listeners + oyentesHls(e.slug) };
}

function oyentesHls(slug: string): number {
  const mapa = vistosHls.get(slug);
  if (!mapa) return 0;
  const limite = Date.now() - VENTANA_HLS_MS;
  let n = 0;
  for (const [clave, visto] of mapa) {
    if (visto < limite) mapa.delete(clave);
    else n++;
  }
  return n;
}

// HLS público (lo leen la web y la app): listas maestras y variantes. Sin token; solo nombres válidos.
const TIPOS_HLS: Record<string, string> = { '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.m4s': 'audio/mp4', '.mp4': 'audio/mp4' };
app.get('/hls/:slug/:archivo', async (c) => {
  const slug = c.req.param('slug');
  const archivo = c.req.param('archivo');
  const ext = path.extname(archivo);
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug) || !/^[A-Za-z0-9_.-]+$/.test(archivo) || !TIPOS_HLS[ext]) return c.json({ error: 'no_existe' }, 404);
  // Cada lista .m3u8 que pide un reproductor cuenta como oyente mientras siga pidiéndola
  if (ext === '.m3u8') anotarOyenteHls(slug, c.req.raw);
  try {
    const datos = await readFile(path.join(config.hlsDir, slug, archivo));
    return c.body(datos, 200, {
      'Content-Type': TIPOS_HLS[ext],
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': ext === '.m3u8' ? 'no-cache' : 'max-age=60',
    });
  } catch {
    return c.json({ error: 'no_existe' }, 404);
  }
});

// Disco donde están los audios: total y libre (para calcular el espacio que se puede dar a cada emisora)
app.get('/v1/disco', async (c) => {
  const s = await statfs(config.musicDir);
  return c.json({ totalBytes: Number(s.blocks) * Number(s.bsize), libreBytes: Number(s.bavail) * Number(s.bsize) });
});

app.get('/v1/stations/:slug/ahora', async (c) => {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);
  try {
    const [titulo = '', artista = '', lista = '', inicio = '', archivo = '', pos = '', total = ''] = (await readFile(path.join(config.configDir, 'ahora', `${slug}.txt`), 'utf8')).split('\n');
    // Sin título ni artista (audios sin etiquetas) todavía se sabe qué lista suena
    if (!titulo && !artista && !lista) return c.json({ ahora: null, volumen: await volumenAlAire(slug) });
    const segundos = Number(inicio);
    // Lo que viene lo escribe el AutoDJ (ahora/<slug>.cola): audio preparado, su lista, la lista que sigue y el programa en su horario
    const cola = await readFile(path.join(config.configDir, 'ahora', `${slug}.cola`), 'utf8').then((t) => t.split('\n'), () => null);
    const siguienteLista = cola ? cola[2] || null : await siguienteDeRotacion(e, lista);
    const n = (v: string) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
    return c.json({
      ahora: {
        titulo,
        artista,
        lista,
        inicio: Number.isFinite(segundos) && segundos > 0 ? segundos : null,
        archivo: archivo.split('/').pop() ?? '',
        posicion: n(pos),
        totalLista: n(total),
        siguienteLista,
        siguiente: cola?.[0] ? { archivo: cola[0].split('/').pop() ?? '', lista: cola[1] ?? '' } : null,
        programa: cola?.[3] || null,
      },
      volumen: await volumenAlAire(slug),
    });
  } catch {
    return c.json({ ahora: null, volumen: await volumenAlAire(slug) });
  }
});

// Saltar canción y siguiente lista: comandos en caliente al proceso de la emisora (sin archivos ni sondeo).
async function comandoDeEmisora(c: Context, comando: string) {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);
  try {
    // El AutoDJ responde "ok", "en_vivo" (hay un locutor: no se toca nada) o "una_sola" (no hay otra lista que pueda sonar)
    const respuesta = await comandoEmisora(e.slug, e.control_port ?? 0, comando);
    const resultado = respuesta.split('\n')[0]?.trim() || 'ok';
    return c.json({ ok: resultado === 'ok' || resultado === 'Listo', resultado });
  } catch (err) {
    // Sin proceso (emisora apagada o Liquidsoap caído): la radio no puede obedecer ahora
    if (err instanceof ControlError) return c.json({ error: 'radio_no_responde', motivo: err.motivo }, 503);
    throw err;
  }
}
app.post('/v1/stations/:slug/saltar', (c) => comandoDeEmisora(c, 'saltar'));
app.post('/v1/stations/:slug/saltar-lista', (c) => comandoDeEmisora(c, 'siguiente_lista'));

app.get('/v1/stations/:slug/tracks/:file', async (c) => {
  const ruta = rutaAudio(c.req.param('slug'), c.req.param('file'));
  if (!ruta) return c.json({ error: 'no_existe' }, 404);
  try {
    const datos = await readFile(ruta);
    return c.body(datos, 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(datos.byteLength) });
  } catch {
    return c.json({ error: 'no_existe' }, 404);
  }
});

// Convierte un WAV/FLAC a MP3 (128, 192, 256 o 320 kbps). El original se borra; el nombre nuevo va en la respuesta.
app.post('/v1/stations/:slug/tracks/:file/mp3', async (c) => {
  const cuerpo = (await c.req.json().catch(() => ({}))) as { kbps?: number };
  const kbps = Number(cuerpo.kbps);
  if (!CALIDADES_MP3.includes(kbps as (typeof CALIDADES_MP3)[number])) return c.json({ error: 'calidad_invalida', permitidas: CALIDADES_MP3 }, 400);
  const r = await convertirAMp3(c.req.param('slug'), c.req.param('file'), kbps);
  if ('error' in r) return c.json(r, r.error === 'no_existe' ? 404 : r.error === 'no_convertible' ? 400 : 500);
  return c.json(r);
});

app.delete('/v1/stations/:slug/tracks/:file', async (c) => {
  const ok = await borrarAudio(c.req.param('slug'), c.req.param('file'));
  return ok ? c.body(null, 204) : c.json({ error: 'no_existe' }, 404);
});

// --- Playlists del AutoDJ --------------------------------------------------
// Reemplazo completo: la API 1 manda todas las playlists de la estación.
app.get('/v1/stations/:slug/playlists', async (c) => {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);
  const listas = await leerListas();
  const playlists = await Promise.all(
    (e.playlists ?? []).map(async (p) => ({
      ...p,
      name: listas.get(`${slug}/${p.id}`)?.nombre ?? '',
      pistas: listas.get(`${slug}/${p.id}`)?.pistas ?? 0,
      tracks: (await leerPistasDePlaylist(slug, p.id)) ?? [],
    })),
  );
  return c.json({ playlists });
});

app.put('/v1/stations/:slug/playlists', async (c) => {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);
  const datos = playlistsSchema.safeParse(await c.req.json().catch(() => null));
  if (!datos.success) return c.json({ error: 'datos_invalidos', issues: datos.error.issues }, 400);

  const ids = datos.data.playlists.map((p) => p.id);
  if (new Set(ids).size !== ids.length) return c.json({ error: 'id_repetido' }, 400);

  const faltantes = await pistasFaltantes(slug, datos.data.playlists);
  if (faltantes.length) return c.json({ error: 'pistas_no_existen', faltantes }, 422);

  const r = await guardarPlaylists(slug, datos.data.playlists);
  if (!('error' in r) && datos.data.metadatos) await escribirMetadatos(slug, datos.data.metadatos);
  if ('error' in r) return c.json({ error: r.error }, 404);
  return c.json({ playlists: r.playlists, liquidsoapReiniciado: r.cambioConfig }, 200);
});

app.onError((err, c) => {
  console.error(`[radio-api] ${c.req.method} ${c.req.path}`, err);
  return c.json({ error: 'error_interno' }, 500);
});

// Al arrancar: stations.json siempre con la lista de playlists (Liquidsoap la necesita)
const estacionesIniciales = await leerEstaciones();
// Primero, nombres y pistas antiguos pasan a listas.txt; luego stations.json queda solo con lo estructural
if (estacionesIniciales.length)
  await enCola(async () => {
    await migrarListas(estacionesIniciales);
    await guardarEstaciones(estacionesIniciales);
  });

// Volumen: sonoridad (LUFS) de los audios medidos y el progreso del medidor. ?carpeta= trae la de cada audio.
app.get('/v1/volumen', async (c) => {
  const carpeta = c.req.query('carpeta');
  if (carpeta && !slugSchema.safeParse(carpeta).success) return c.json({ error: 'carpeta_invalida' }, 400);
  return c.json(await estadoVolumen(carpeta || undefined));
});

// Volumen al aire de varias emisoras a la vez (para el dashboard del panel): ?slugs=a,b,c
app.get('/v1/volumen/al-aire', async (c) => {
  const slugs = (c.req.query('slugs') ?? '').split(',').filter((s) => slugSchema.safeParse(s).success).slice(0, 50);
  return c.json(Object.fromEntries(await Promise.all(slugs.map(async (s) => [s, await volumenAlAire(s)] as const))));
});

iniciarMedidorDeVolumen();

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`radio-api en http://localhost:${info.port}`);
});

// Historial de reproducción de una emisora: las últimas pistas que empezaron (la API las guarda en su base)
app.get('/v1/historial/:slug', async (c) => {
  const slug = c.req.param('slug');
  if (!slugSchema.safeParse(slug).success) return c.json({ error: 'slug_invalido' }, 400);
  const limite = Math.min(Math.max(Number(c.req.query('limite') ?? 500), 1), 2000);
  try {
    const texto = await readFile(path.join(config.configDir, 'historial', `${slug}.log`), 'utf8');
    const filas = texto
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => {
        const [inicio, titulo = '', artista = '', lista = '', ...resto] = l.split('\t');
        return { inicio: Number(inicio), titulo, artista, lista, archivo: resto.join('\t') };
      })
      .filter((f) => Number.isInteger(f.inicio) && f.inicio > 0);
    return c.json({ pistas: filas.slice(-limite) });
  } catch {
    return c.json({ pistas: [] });
  }
});

// Servicios de una emisora: reiniciar su Icecast (oyentes) o su AutoDJ (Liquidsoap) sin tocar las demás
app.post('/v1/stations/:slug/servicio', async (c) => {
  const slug = c.req.param('slug');
  const e = (await leerEstaciones()).find((s) => s.slug === slug);
  if (!e) return c.json({ error: 'no_existe' }, 404);
  if (!e.enabled) return c.json({ error: 'emisora_apagada', message: 'La emisora está apagada: enciéndela para reiniciar sus servicios.' }, 409);
  const { servicio } = (await c.req.json().catch(() => ({}))) as { servicio?: string };
  if (servicio !== 'icecast' && servicio !== 'autodj') return c.json({ error: 'servicio_invalido' }, 400);
  try {
    await reiniciarPrograma(programas(slug)[servicio]);
    return c.json({ ok: true, servicio });
  } catch (err) {
    return c.json({ error: 'supervisor_no_responde', message: (err as Error).message }, 503);
  }
});

// Registros de la radio (supervisord): últimas líneas de un proceso. proceso = slug de la emisora, o "sistema".
app.get('/v1/registros/:proceso', async (c) => {
  const proceso = c.req.param('proceso');
  const lineas = Math.min(Math.max(Number(c.req.query('lineas') ?? 200), 1), 1000);
  const nombres = proceso === 'sistema' ? ['supervisord', 'sincronizador'] : slugSchema.safeParse(proceso).success ? [`${proceso}-liquidsoap`, `${proceso}-icecast`] : null;
  if (!nombres) return c.json({ error: 'slug_invalido' }, 400);
  const salida: { archivo: string; lineas: string[] }[] = [];
  for (const nombre of nombres) {
    try {
      const texto = await readFile(path.join(config.logsDir, `${nombre}.log`), 'utf8');
      salida.push({ archivo: nombre, lineas: texto.split('\n').filter((l) => l.trim()).slice(-lineas) });
    } catch {
      salida.push({ archivo: nombre, lineas: [] });
    }
  }
  return c.json({ registros: salida });
});
