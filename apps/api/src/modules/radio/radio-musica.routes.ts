import { urlEscucha } from '../../lib/escucha.js';
import { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { ambitoSchema, carpetaArchivoSchema, emisionSchema, interruptorSchema, pistaEditarSchema, pistasArtistaSchema, pistasCarpetaSchema, pistasMp3Schema, playlistSchema, usoPlaylistSchema, type PlaylistInput } from '@luz/shared';
import { loadCurrentUser, requirePermission } from '../../lib/authz.js';
import { registrarAuditoria } from '../../lib/audit.js';
import { errorValidacion } from '../../lib/validar.js';
import { cifrar } from '../../lib/cifrado.js';
import { db } from '../../db/index.js';
import { archivoCarpetas, historialReproduccion, playlistSchedules, playlistTracks, radios, stationPlaylistLinks, stationPlaylists, stationTracks, stations } from '../../db/schema.js';
import { archivoRadio, filtroArchivoEmisora, filtroArchivoEstacion } from './archivo.js';
import { datosDesdeNombre, leerEtiquetas, releerEtiquetas, tituloDesdeNombre } from './etiquetas.js';
import { esAdmin, estacionParaRuta, puedeGestionarEmisora, requireEstacionesAcceso } from './acceso.js';
import {
  asegurarArchivo,
  borrarAudioRadio,
  emisoraDe,
  enAirePorSlugRadio,
  estacionesDePlaylists,
  nombreSalida,
  radioApi,
  radioApiRaw,
  radioEncendida,
  RadioApiError,
  sincronizarEstacionesDePlaylists,
  sincronizarEstacionesDePistas,
  sincronizarPlaylists,
  sincronizarTransmision,
  subirAudio,
  convertirAudioRadio,
  type EstadoSync,
} from './radio-sync.js';

// Transmisión, archivos (pistas) y playlists de cada ESTACIÓN.
// Cada estación tiene su archivo; la emisora tiene un archivo y listas compartidas que sus estaciones pueden usar.
// Quien gestiona la emisora (admin, o el responsable de un tercero) puede tocar sus estaciones.
export const radioMusicaRoutes = new Hono();
const PERMISO = 'estaciones:todas';
const ACCESO = requireEstacionesAcceso();
const MAX_AUDIO = 300 * 1024 * 1024;
type Estacion = typeof stations.$inferSelect;
type Pista = typeof stationTracks.$inferSelect;

async function estacionPorId(id: string) {
  const [e] = await db.select().from(stations).where(eq(stations.id, id));
  return e ?? null;
}

/** Lo que el panel puede ver de la transmisión: nunca la contraseña. */
function vistaTransmision(e: Estacion) {
  return {
    mountPoint: e.mountPoint,
    livePasswordConfigurada: Boolean(e.livePasswordEnc),
    encendida: e.encendida,
    bitrateKbps: e.bitrateKbps,
    calidadBajaKbps: e.calidadBajaKbps,
    autodjEnabled: e.autodjEnabled,
    // Oyentes a la vez de esta estación: lo aplica el Icecast de la estación (mount con max-listeners)
    maxListeners: e.maxListeners,
    limiteServidorOyentes: Number(process.env.ICECAST_MAX_CLIENTS ?? 500),
    streamName: e.streamName ?? '',
    streamNameEfectivo: nombreSalida(e),
    // Qué ve el oyente cuando un audio no tiene título (AutoDJ → «Lo que ve el oyente»)
    metadatoFaltante: e.metadatoFaltante,
    streamUrl: urlEscucha(e),
    // HLS adaptable: el reproductor elige la calidad según la señal (la web y la app lo usan)
    hlsUrl: e.mountPoint ? `${process.env.PUBLIC_HLS_BASE ?? 'http://localhost:4100/hls'}/${e.slug}/live.m3u8` : null,
    locutor: {
      servidor: process.env.RADIO_HARBOR_HOST ?? 'localhost',
      // Puerto de locutores de ESTA estación (cada una tiene el suyo; sin sincronizar aún, 8005)
      puerto: e.harborPort ?? 8005,
      mount: e.mountPoint,
    },
  };
}

/** Sincroniza transmisión y playlists de una estación. */
async function sincronizarTodo(e: Estacion) {
  const transmision = await sincronizarTransmision(e);
  if (transmision.estado !== 'ok') return { transmision, playlists: transmision };
  return { transmision, playlists: await sincronizarPlaylists(e) };
}

// Estado del servicio de radio (para la sección de configuración)
radioMusicaRoutes.get('/servicio', ACCESO, async (c) => {
  try {
    const r = await radioApi<{ icecastOnline: boolean; stations: unknown[] }>('/v1/stations');
    return c.json({ radioApi: 'ok', icecastOnline: r.icecastOnline, emisorasEnRadio: r.stations.length, encendida: await radioEncendida(), limiteOyentes: Number(process.env.ICECAST_MAX_CLIENTS ?? 500) });
  } catch (err) {
    return c.json({ radioApi: 'sin_conexion', icecastOnline: false, emisorasEnRadio: 0, encendida: await radioEncendida(), detalle: err instanceof Error ? err.message : null });
  }
});

// ---------- Transmisión ----------

radioMusicaRoutes.get('/estaciones/:id/transmision', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  let estado: unknown = null;
  if (e.mountPoint) {
    try {
      estado = await radioApi(`/v1/stations/${e.slug}`);
    } catch (err) {
      estado = { error: err instanceof RadioApiError ? err.status : 'sin_conexion' };
    }
  }
  return c.json({ transmision: vistaTransmision(e), radio: estado });
});

// Qué ve el oyente cuando un audio no tiene título: el nombre de la radio, la lista que suena o el nombre del archivo.
// Se aplica en caliente (la radio lo recibe con las listas, sin reiniciar).
radioMusicaRoutes.put('/estaciones/:id/metadatos', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const cuerpo = (await c.req.json().catch(() => null)) as { faltante?: unknown } | null;
  const faltante = cuerpo?.faltante;
  if (faltante !== 'radio' && faltante !== 'lista' && faltante !== 'archivo') return c.json({ error: 'validacion', message: 'Elige radio, lista o archivo.' }, 422);
  const [fila] = await db.update(stations).set({ metadatoFaltante: faltante, updatedAt: new Date() }).where(eq(stations.id, acceso.estacion.id)).returning();
  await registrarAuditoria({ userId: acceso.user.id, accion: 'estacion.metadatos', entidad: 'estacion', entidadId: fila.id, detalle: `${fila.name}: sin título → ${faltante}` });
  const sincronizado = fila.mountPoint ? await sincronizarPlaylists(fila) : ({ estado: 'sin_transmision' } as EstadoSync);
  return c.json({ transmision: vistaTransmision(fila), sincronizado });
});

radioMusicaRoutes.put('/estaciones/:id/transmision', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const parsed = emisionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const actual = acceso.estacion;
  if (!actual.livePasswordEnc && !parsed.data.livePassword) {
    return c.json({ error: 'validacion', campo: 'livePassword', message: 'Falta la contraseña del locutor.' }, 422);
  }
  // El AutoDJ se elige al crear la estación: si ya está encendido, no se puede apagar.
  if (actual.autodjEnabled && parsed.data.autodjEnabled === false) {
    return c.json({ error: 'validacion', campo: 'autodjEnabled', message: 'El AutoDJ se eligió al crear la estación y no se puede apagar.' }, 422);
  }
  const otra = await db.select({ id: stations.id }).from(stations).where(eq(stations.mountPoint, parsed.data.mountPoint));
  if (otra.some((o) => o.id !== actual.id)) {
    return c.json({ error: 'validacion', campo: 'mountPoint', message: 'Ese punto de transmisión ya lo usa otra estación.' }, 422);
  }
  const cambios = {
    mountPoint: parsed.data.mountPoint,
    bitrateKbps: parsed.data.bitrateKbps,
    ...(parsed.data.calidadBaja !== undefined ? { calidadBajaKbps: parsed.data.calidadBaja } : {}),
    autodjEnabled: parsed.data.autodjEnabled,
    ...(parsed.data.maxListeners !== undefined ? { maxListeners: parsed.data.maxListeners } : {}),
    ...(parsed.data.storageQuotaMb !== undefined ? { storageQuotaMb: parsed.data.storageQuotaMb } : {}),
    ...(parsed.data.streamName !== undefined ? { streamName: parsed.data.streamName || null } : {}),
    ...(parsed.data.livePassword ? { livePasswordEnc: cifrar(parsed.data.livePassword) } : {}),
    updatedAt: new Date(),
  };
  const [fila] = await db.update(stations).set(cambios).where(eq(stations.id, actual.id)).returning();
  await registrarAuditoria({
    userId: acceso.user.id,
    accion: 'transmision.editar',
    entidad: 'estacion',
    entidadId: actual.id,
    detalle: `${fila.name}: punto ${fila.mountPoint}${parsed.data.livePassword ? ' (contraseña cambiada)' : ''}`,
  });
  const sincronizado = await sincronizarTransmision(fila);
  return c.json({ transmision: vistaTransmision(fila), sincronizado });
});

// Encender o apagar una estación (no toca las demás)
radioMusicaRoutes.put('/estaciones/:id/encendida', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const parsed = interruptorSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const [fila] = await db.update(stations).set({ encendida: parsed.data.encendida, updatedAt: new Date() }).where(eq(stations.id, acceso.estacion.id)).returning();
  await registrarAuditoria({ userId: acceso.user.id, accion: parsed.data.encendida ? 'estacion.encender' : 'estacion.apagar', entidad: 'estacion', entidadId: fila.id, detalle: fila.name });
  const sincronizado = await sincronizarTransmision(fila);
  return c.json({ transmision: vistaTransmision(fila), sincronizado });
});

// Encender o apagar toda la radio: ninguna estación suena mientras esté apagada (solo admin)
radioMusicaRoutes.put('/encendida', requirePermission(PERMISO), async (c) => {
  const caller = await loadCurrentUser(c.req.raw.headers);
  const parsed = interruptorSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const { radioAjustes } = await import('../../db/schema.js');
  await db
    .insert(radioAjustes)
    .values({ id: 'global', encendida: parsed.data.encendida, updatedAt: new Date() })
    .onConflictDoUpdate({ target: radioAjustes.id, set: { encendida: parsed.data.encendida, updatedAt: new Date() } });
  await registrarAuditoria({ userId: caller?.id ?? null, accion: parsed.data.encendida ? 'radio.encender' : 'radio.apagar', entidad: 'radio', entidadId: 'global', detalle: parsed.data.encendida ? 'Radio encendida' : 'Radio apagada' });
  const { sincronizarTodasLasEstaciones } = await import('./radio-sync.js');
  const sincronizado = await sincronizarTodasLasEstaciones();
  return c.json({ encendida: parsed.data.encendida, sincronizado });
});

radioMusicaRoutes.post('/estaciones/:id/sincronizar', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  return c.json(await sincronizarTodo(acceso.estacion));
});

// ---------- Archivos (pistas) ----------

/** Carpeta de la radio-api que recibe los audios: la de la estación, o el archivo de la emisora. */
async function destinoDeArchivo(estacion: Estacion, destino: string) {
  if (destino === 'emisora') {
    const emisora = await emisoraDe(estacion);
    return { slug: await asegurarArchivo(emisora), radioId: emisora.id, stationId: null as string | null, emisora };
  }
  return { slug: estacion.slug, radioId: null as string | null, stationId: estacion.id, emisora: null };
}

/** Quién puede tocar un audio: la estación dueña, o la emisora dueña del archivo de la emisora. */
async function accesoAPista(c: Context, pista: Pista) {
  if (pista.stationId) return estacionParaRuta(c, pista.stationId);
  const user = await loadCurrentUser(c.req.raw.headers);
  if (!user) return c.json({ error: 'no_autenticado' }, 401) as unknown as Response;
  if (!pista.radioId || !(await puedeGestionarEmisora(user, pista.radioId))) return c.json({ error: 'sin_permiso' }, 403) as unknown as Response;
  return { user };
}

// Carpetas de un archivo: las que existen en su tabla (aunque estén vacías) más las que usan sus audios.
const filtroCarpetasEstacion = (stationId: string) => eq(archivoCarpetas.stationId, stationId);
const filtroCarpetasEmisora = (radioId: string) => eq(archivoCarpetas.radioId, radioId);
const unirCarpetas = (tabla: { name: string }[], pistas: { folder: string }[]) =>
  [...new Set([...tabla.map((c) => c.name), ...pistas.map((p) => p.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'es'));

/** Deja registrada la carpeta en el archivo del audio (si ya existe, no hace nada). */
async function asegurarCarpeta(stationId: string | null, radioId: string | null, nombre: string) {
  if (!nombre) return;
  await db.insert(archivoCarpetas).values({ stationId, radioId, name: nombre }).onConflictDoNothing();
}

radioMusicaRoutes.get('/estaciones/:id/pistas', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const propias = await db.select().from(stationTracks).where(filtroArchivoEstacion(e.id)).orderBy(asc(stationTracks.title));
  const deEmisora = await db.select().from(stationTracks).where(filtroArchivoEmisora(e.radioId)).orderBy(asc(stationTracks.title));
  const [emisora] = await db.select().from(radios).where(eq(radios.id, e.radioId));
  const carpetasPropias = await db.select({ name: archivoCarpetas.name }).from(archivoCarpetas).where(filtroCarpetasEstacion(e.id));
  const carpetasEmisora = await db.select({ name: archivoCarpetas.name }).from(archivoCarpetas).where(filtroCarpetasEmisora(e.radioId));
  return c.json({
    pistas: propias,
    archivoEmisora: deEmisora,
    carpetasEstacion: unirCarpetas(carpetasPropias, propias),
    carpetasEmisora: unirCarpetas(carpetasEmisora, deEmisora),
    espacioUsadoBytes: propias.reduce((t, p) => t + p.sizeBytes, 0),
    espacioCuotaBytes: e.storageQuotaMb * 1024 * 1024,
    espacioEmisoraUsadoBytes: deEmisora.reduce((t, p) => t + p.sizeBytes, 0),
    espacioEmisoraCuotaBytes: (emisora?.storageQuotaMb ?? 10240) * 1024 * 1024,
  });
});

radioMusicaRoutes.post(
  '/estaciones/:id/pistas',
  bodyLimit({ maxSize: MAX_AUDIO, onError: (c) => c.json({ error: 'archivo_muy_grande' }, 413) }),
  ACCESO,
  async (c) => {
    const acceso = await estacionParaRuta(c, c.req.param('id') as string);
    if (acceso instanceof Response) return acceso;
    const e = acceso.estacion;
    // Los audios son de la EMISORA: se suben a su archivo, no al de la estación.
    const destino = 'emisora' as const;
    const cuerpo = await c.req.parseBody();
    const archivo = cuerpo.file;
    if (!(archivo instanceof File)) return c.json({ error: 'falta_archivo', message: 'Envía el audio en el campo "file".' }, 400);
    const dest = await destinoDeArchivo(e, destino);
    let guardado: { file: string; sizeBytes: number };
    try {
      guardado = await subirAudio(dest.slug, archivo);
    } catch (err) {
      if (err instanceof RadioApiError && err.status === 409) return c.json({ error: 'cuota_excedida', message: 'Ya se usó todo el espacio disponible.' }, 409);
      if (err instanceof RadioApiError && err.status === 400) return c.json({ error: 'formato_no_permitido', detalle: err.body }, 400);
      throw err;
    }
    const etiquetas = await leerEtiquetas(new Uint8Array(await archivo.arrayBuffer()), archivo.type);
    // WAV/FLAC: si se pidió, se pasa a MP3 en la radio (ocupa 4–10 veces menos). Si falla, queda el original.
    const kbps = Number(c.req.query('mp3'));
    let aviso: string | null = null;
    if ([128, 192, 256, 320].includes(kbps) && /\.(wav|flac)$/i.test(guardado.file)) {
      try {
        const r = await convertirAudioRadio(dest.slug, guardado.file, kbps);
        guardado = { file: r.file, sizeBytes: r.sizeBytes };
      } catch {
        aviso = 'No se pudo convertir a MP3: quedó el archivo original.';
      }
    }
    // Sin etiquetas: título (y artista, si el nombre es «Artista - Título») desde el nombre ORIGINAL, provisional
    const delNombre = datosDesdeNombre(archivo.name);
    const [fila] = await db
      .insert(stationTracks)
      .values({
        stationId: dest.stationId,
        radioId: dest.radioId,
        storageKey: guardado.file,
        // Sin etiqueta de título: uno legible desde el nombre ORIGINAL (con acentos), marcado provisional
        title: etiquetas.title ?? (etiquetas.artist ? tituloDesdeNombre(archivo.name) : delNombre.titulo),
        tituloProvisional: !etiquetas.title,
        artist: etiquetas.artist ?? (etiquetas.title ? null : delNombre.artista),
        album: etiquetas.album,
        year: etiquetas.year,
        genre: etiquetas.genre,
        durationSec: etiquetas.durationSec,
        sizeBytes: guardado.sizeBytes,
      })
      .returning();
    await registrarAuditoria({ userId: acceso.user.id, accion: 'pista.subir', entidad: 'pista', entidadId: fila.id, detalle: `${destino === 'emisora' ? `Archivo de ${dest.emisora?.name}` : e.name}: ${guardado.file}` });
    return c.json({ pista: fila, aviso }, 201);
  },
);

// Convierte audios WAV/FLAC ya subidos a MP3 (libera espacio). Las listas siguen con el mismo audio:
// cambia el archivo, no la pista, y se vuelven a mandar las listas que lo usan.
radioMusicaRoutes.post('/estaciones/:id/pistas/mp3', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const parsed = pistasMp3Schema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const e = acceso.estacion;
  const pistas = (await db.select().from(stationTracks).where(and(or(filtroArchivoEstacion(e.id), filtroArchivoEmisora(e.radioId)), inArray(stationTracks.id, parsed.data.ids))))
    .filter((p) => /\.(wav|flac)$/i.test(p.storageKey));
  let convertidas = 0;
  let ahorroBytes = 0;
  const fallidas: string[] = [];
  for (const p of pistas) {
    const slug = p.stationId ? e.slug : (await destinoDeArchivo(e, 'emisora')).slug;
    try {
      const r = await convertirAudioRadio(slug, p.storageKey, parsed.data.kbps);
      await db.update(stationTracks).set({ storageKey: r.file, sizeBytes: r.sizeBytes }).where(eq(stationTracks.id, p.id));
      convertidas++;
      ahorroBytes += Math.max(0, r.antesBytes - r.sizeBytes);
    } catch {
      fallidas.push(p.storageKey);
    }
  }
  if (convertidas) await sincronizarEstacionesDePistas(pistas.map((p) => p.id));
  await registrarAuditoria({ userId: acceso.user.id, accion: 'pista.mp3', entidad: 'pista', entidadId: e.id, detalle: `${convertidas} audios a MP3 ${parsed.data.kbps} kbps` });
  return c.json({ convertidas, omitidas: parsed.data.ids.length - pistas.length, fallidas, ahorroBytes });
});

// Trae a la base los audios que ya están en la carpeta de la radio (estación o emisora)
radioMusicaRoutes.post('/estaciones/:id/pistas/importar', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const dest = await destinoDeArchivo(e, 'emisora');
  const radio = await radioApi<{ tracks: { file: string; sizeBytes: number }[] }>(`/v1/stations/${dest.slug}/tracks`);
  const filtro = dest.stationId ? filtroArchivoEstacion(dest.stationId) : filtroArchivoEmisora(dest.radioId!);
  const conocidas = new Set((await db.select({ k: stationTracks.storageKey }).from(stationTracks).where(filtro)).map((r) => r.k));
  const nuevas = radio.tracks
    .filter((t) => !conocidas.has(t.file))
    .map((t) => ({ stationId: dest.stationId, radioId: dest.radioId, storageKey: t.file, title: tituloDesdeNombre(t.file), tituloProvisional: true, sizeBytes: t.sizeBytes }));
  if (nuevas.length) {
    const filas = await db.insert(stationTracks).values(nuevas).returning();
    await releerEtiquetas(dest.slug, filas);
  }
  return c.json({ importadas: nuevas.length, total: radio.tracks.length });
});

// Vuelve a leer las etiquetas de los audios (completa solo lo que falta)
radioMusicaRoutes.post('/estaciones/:id/pistas/releer', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const destino = c.req.query('destino') === 'emisora' ? 'emisora' : 'estacion';
  const dest = await destinoDeArchivo(e, destino);
  const pistas = await db.select().from(stationTracks).where(dest.stationId ? filtroArchivoEstacion(dest.stationId) : filtroArchivoEmisora(dest.radioId!));
  const resultado = await releerEtiquetas(dest.slug, pistas);
  await sincronizarEstacionesDePistas(pistas.map((p) => p.id));
  await registrarAuditoria({ userId: acceso.user.id, accion: 'pista.releer', entidad: 'estacion', entidadId: e.id, detalle: `${e.name}: ${resultado.actualizadas} actualizadas` });
  return c.json(resultado);
});

// Mueve audios a una carpeta del panel (solo organización; la radio no se entera)
radioMusicaRoutes.post('/estaciones/:id/pistas/carpeta', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const parsed = pistasCarpetaSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const carpeta = parsed.data.folder.replace(/^\/+|\/+$/g, '');
  const e = acceso.estacion;
  const movidas = await db
    .update(stationTracks)
    .set({ folder: carpeta })
    .where(and(or(filtroArchivoEstacion(e.id), filtroArchivoEmisora(e.radioId)), inArray(stationTracks.id, parsed.data.ids)))
    .returning({ id: stationTracks.id, stationId: stationTracks.stationId, radioId: stationTracks.radioId });
  for (const ambito of new Map(movidas.map((m) => [`${m.stationId ?? ''}|${m.radioId ?? ''}`, m])).values()) {
    await asegurarCarpeta(ambito.stationId, ambito.radioId, carpeta);
  }
  await registrarAuditoria({ userId: acceso.user.id, accion: 'pista.carpeta', entidad: 'pista', entidadId: e.id, detalle: `${movidas.length} audios → ${carpeta || 'sin carpeta'}` });
  return c.json({ movidas: movidas.length });
});

// Pone el mismo artista a varios audios (p. ej. cambiar «pitter» que traían los archivos). Vacío = sin artista.
// El oyente lo ve desde el siguiente audio: se vuelven a mandar las listas que los usan.
radioMusicaRoutes.post('/estaciones/:id/pistas/artista', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const parsed = pistasArtistaSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const e = acceso.estacion;
  const cambiadas = await db
    .update(stationTracks)
    .set({ artist: parsed.data.artist || null })
    .where(and(or(filtroArchivoEstacion(e.id), filtroArchivoEmisora(e.radioId)), inArray(stationTracks.id, parsed.data.ids)))
    .returning({ id: stationTracks.id });
  await sincronizarEstacionesDePistas(cambiadas.map((x) => x.id));
  await registrarAuditoria({ userId: acceso.user.id, accion: 'pista.artista', entidad: 'pista', entidadId: e.id, detalle: `${cambiadas.length} audios → ${parsed.data.artist || 'sin artista'}` });
  return c.json({ cambiadas: cambiadas.length });
});

// Crea una carpeta vacía en el archivo de la estación o de la emisora
radioMusicaRoutes.post('/estaciones/:id/carpetas', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const parsed = carpetaArchivoSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const e = acceso.estacion;
  const { nombre, destino } = parsed.data;
  const ambito = destino === 'emisora' ? { stationId: null, radioId: e.radioId } : { stationId: e.id, radioId: null };
  const filtro = destino === 'emisora' ? filtroCarpetasEmisora(e.radioId) : filtroCarpetasEstacion(e.id);
  const repetida = await db.select({ id: archivoCarpetas.id }).from(archivoCarpetas).where(and(filtro, sql`lower(${archivoCarpetas.name}) = lower(${nombre})`));
  if (repetida.length) return c.json({ error: 'duplicada', campo: 'nombre', message: 'Ya hay una carpeta con ese nombre.' }, 409);
  await db.insert(archivoCarpetas).values({ ...ambito, name: nombre });
  await registrarAuditoria({ userId: acceso.user.id, accion: 'carpeta.crear', entidad: 'estacion', entidadId: e.id, detalle: `${destino === 'emisora' ? `Archivo de ${e.name}` : e.name} · ${nombre}` });
  return c.json({ carpeta: nombre }, 201);
});

// Quita una carpeta. Sus audios no se borran: pasan a «Sin carpeta».
radioMusicaRoutes.delete('/estaciones/:id/carpetas', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const nombre = (c.req.query('nombre') ?? '').trim();
  if (!nombre) return c.json({ error: 'validacion', campo: 'nombre', message: 'Falta el nombre de la carpeta.' }, 422);
  const e = acceso.estacion;
  const porEmisora = c.req.query('destino') === 'emisora';
  const filtroAudios = porEmisora ? filtroArchivoEmisora(e.radioId) : filtroArchivoEstacion(e.id);
  const filtroTabla = porEmisora ? filtroCarpetasEmisora(e.radioId) : filtroCarpetasEstacion(e.id);
  // ?audios=borrar: también se borran sus audios (de la radio y de las listas que los usen). Si no, pasan a «Sin carpeta».
  if (c.req.query('audios') === 'borrar') {
    const audios = await db.select().from(stationTracks).where(and(filtroAudios, eq(stationTracks.folder, nombre)));
    const slug = porEmisora ? (await destinoDeArchivo(e, 'emisora')).slug : e.slug;
    const enPlaylists = audios.length
      ? (await db.selectDistinct({ p: playlistTracks.playlistId }).from(playlistTracks).where(inArray(playlistTracks.trackId, audios.map((a) => a.id)))).map((r) => r.p)
      : [];
    const afectadas = await estacionesDePlaylists(enPlaylists);
    let borrados = 0;
    const fallidos: string[] = [];
    for (const a of audios) {
      try {
        await borrarAudioRadio(slug, a.storageKey);
        await db.delete(stationTracks).where(eq(stationTracks.id, a.id));
        borrados++;
      } catch {
        fallidos.push(a.storageKey);
      }
    }
    // La carpeta se quita solo si quedó vacía (si algo falló, sus audios siguen en ella)
    if (!fallidos.length) await db.delete(archivoCarpetas).where(and(filtroTabla, eq(archivoCarpetas.name, nombre)));
    for (const est of afectadas) if (est.mountPoint) await sincronizarPlaylists(est);
    await registrarAuditoria({ userId: acceso.user.id, accion: 'carpeta.borrar', entidad: 'estacion', entidadId: e.id, detalle: `${nombre}: ${borrados} audios borrados` });
    return c.json({ borrados, fallidos });
  }
  const movidas = await db.transaction(async (tx) => {
    const sacados = await tx
      .update(stationTracks)
      .set({ folder: '' })
      .where(and(filtroAudios, eq(stationTracks.folder, nombre)))
      .returning({ id: stationTracks.id });
    await tx.delete(archivoCarpetas).where(and(filtroTabla, eq(archivoCarpetas.name, nombre)));
    return sacados.length;
  });
  await registrarAuditoria({ userId: acceso.user.id, accion: 'carpeta.quitar', entidad: 'estacion', entidadId: e.id, detalle: `${nombre}: ${movidas} audios → sin carpeta` });
  return c.json({ movidas });
});

radioMusicaRoutes.patch('/pistas/:id', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [pista] = await db.select().from(stationTracks).where(eq(stationTracks.id, id));
  if (!pista) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPista(c, pista);
  if (acceso instanceof Response) return acceso;
  const parsed = pistaEditarSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const d = parsed.data;
  const [fila] = await db
    .update(stationTracks)
    .set({
      title: d.title,
      // Escrito a mano o confirmado al revisar la subida: ya no es provisional
      tituloProvisional: pista.tituloProvisional && d.title === pista.title && !d.confirmarTitulo,
      artist: d.artist ?? null,
      album: d.album ?? null,
      year: d.year ?? null,
      genre: d.genre ?? null,
      ...(d.folder !== undefined ? { folder: d.folder.replace(/^\/+|\/+$/g, '') } : {}),
    })
    .where(eq(stationTracks.id, id))
    .returning();
  if (fila.folder) await asegurarCarpeta(fila.stationId, fila.radioId, fila.folder);
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'pista.editar', entidad: 'pista', entidadId: id, detalle: fila.title });
  // El oyente ve el título y artista nuevos desde el siguiente audio (la radio los recibe con las listas)
  await sincronizarEstacionesDePistas([id]);
  return c.json({ pista: fila });
});

radioMusicaRoutes.delete('/pistas/:id', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [pista] = await db.select().from(stationTracks).where(eq(stationTracks.id, id));
  if (!pista) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPista(c, pista);
  if (acceso instanceof Response) return acceso;
  // Carpeta de la radio-api donde está el audio
  let slug: string;
  let dueno: string;
  if (pista.stationId) {
    const e = await estacionPorId(pista.stationId);
    slug = e?.slug ?? '';
    dueno = e?.name ?? '';
  } else {
    const [r] = await db.select().from(radios).where(eq(radios.id, pista.radioId!));
    slug = archivoRadio(r);
    dueno = `Archivo de ${r.name}`;
  }
  // Las estaciones que usan este audio, para actualizar sus playlists después
  const enPlaylists = (await db.select({ p: playlistTracks.playlistId }).from(playlistTracks).where(eq(playlistTracks.trackId, id))).map((r) => r.p);
  const afectadas = await estacionesDePlaylists(enPlaylists);
  try {
    await borrarAudioRadio(slug, pista.storageKey);
  } catch {
    return c.json({ error: 'radio_no_disponible', message: 'No se pudo borrar el audio en la radio.' }, 502);
  }
  await db.delete(stationTracks).where(eq(stationTracks.id, id));
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'pista.eliminar', entidad: 'pista', entidadId: id, detalle: `${dueno}: ${pista.storageKey}` });
  const playlists: EstadoSync[] = [];
  for (const e of afectadas) if (e.mountPoint) playlists.push(await sincronizarPlaylists(e));
  return c.json({ ok: true, playlists });
});

// ---------- Playlists ----------
// Una playlist es de la ESTACIÓN (solo ella la usa) o de la EMISORA (sus estaciones la activan con «Suena aquí»).

async function conDatos(ps: (typeof stationPlaylists.$inferSelect)[]) {
  const ids = ps.map((p) => p.id);
  const pistas = ids.length ? await db.select().from(playlistTracks).where(inArray(playlistTracks.playlistId, ids)).orderBy(asc(playlistTracks.position)) : [];
  const horarios = ids.length ? await db.select().from(playlistSchedules).where(inArray(playlistSchedules.playlistId, ids)) : [];
  const enlaces = ids.length ? await db.select().from(stationPlaylistLinks).where(inArray(stationPlaylistLinks.playlistId, ids)) : [];
  return ps.map((p) => ({
    ...p,
    ambito: p.stationId ? ('estacion' as const) : ('emisora' as const),
    trackIds: pistas.filter((t) => t.playlistId === p.id).map((t) => t.trackId),
    schedules: horarios.filter((h) => h.playlistId === p.id).map((h) => ({ dayOfWeek: h.dayOfWeek, startTime: h.startTime.slice(0, 5), endTime: h.endTime.slice(0, 5) })),
    estacionesIds: enlaces.filter((l) => l.playlistId === p.id).map((l) => l.stationId),
  }));
}

/** Playlists que usa una estación: las suyas y las de su emisora (con si las tiene activadas). */
radioMusicaRoutes.get('/estaciones/:id/playlists', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const propias = await db.select().from(stationPlaylists).where(eq(stationPlaylists.stationId, e.id)).orderBy(asc(stationPlaylists.createdAt));
  const deEmisora = await db.select().from(stationPlaylists).where(eq(stationPlaylists.radioId, e.radioId)).orderBy(asc(stationPlaylists.createdAt));
  const enlaces = await db.select().from(stationPlaylistLinks).where(eq(stationPlaylistLinks.stationId, e.id));
  const activadas = new Map(enlaces.map((x) => [x.playlistId, x.position]));
  const todas = await conDatos([...propias, ...deEmisora]);
  const lista = todas.map((p) => ({ ...p, activa: p.stationId ? true : activadas.has(p.id), orden: p.stationId ? -1 : (activadas.get(p.id) ?? 9999) }));
  // De arriba abajo: primero las activas en su orden, luego el resto
  lista.sort((a, b) => Number(b.activa) - Number(a.activa) || a.orden - b.orden);
  return c.json({ playlists: lista });
});

/** Audios que puede usar una playlist: los de la estación (si es suya) y los del archivo de la emisora. */
async function pistasPermitidas(trackIds: string[], radioId: string, stationId: string | null) {
  if (!trackIds.length) return true;
  const condicion = stationId ? or(filtroArchivoEstacion(stationId), filtroArchivoEmisora(radioId)) : filtroArchivoEmisora(radioId);
  const filas = await db.select({ id: stationTracks.id }).from(stationTracks).where(and(inArray(stationTracks.id, trackIds), condicion));
  return filas.length === new Set(trackIds).size;
}

async function guardarPlaylist(playlistId: string, datos: PlaylistInput) {
  await db
    .update(stationPlaylists)
    .set({
      name: datos.name,
      description: datos.description ?? null,
      mode: datos.mode,
      weight: datos.weight,
      isActive: datos.isActive,
      updatedAt: new Date(),
    })
    .where(eq(stationPlaylists.id, playlistId));
  await db.delete(playlistTracks).where(eq(playlistTracks.playlistId, playlistId));
  await db.delete(playlistSchedules).where(eq(playlistSchedules.playlistId, playlistId));
  if (datos.trackIds.length) await db.insert(playlistTracks).values(datos.trackIds.map((trackId, position) => ({ playlistId, trackId, position })));
  if (datos.schedules.length) {
    await db.insert(playlistSchedules).values(datos.schedules.map((h) => ({ playlistId, dayOfWeek: h.dayOfWeek, startTime: h.startTime, endTime: h.endTime })));
  }
}

radioMusicaRoutes.post('/estaciones/:id/playlists', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const cuerpo = await c.req.json().catch(() => ({}));
  const parsed = playlistSchema.safeParse(cuerpo);
  if (!parsed.success) return errorValidacion(c, parsed.error);
  // Las playlists son de la EMISORA: cualquier estación puede vincularlas (ver /uso). El campo ambito ya no se usa.
  if (!(await pistasPermitidas(parsed.data.trackIds, e.radioId, null))) {
    return c.json({ error: 'validacion', campo: 'trackIds', message: 'Alguno de los audios no está disponible para esta playlist.' }, 422);
  }
  const [nueva] = await db
    .insert(stationPlaylists)
    .values({
      stationId: null,
      radioId: e.radioId,
      name: parsed.data.name,
      mode: parsed.data.mode,
      weight: parsed.data.weight,
      shuffle: parsed.data.mode !== 'secuencial',
      isActive: parsed.data.isActive,
      description: parsed.data.description ?? null,
    })
    .returning();
  // Una lista de la emisora la activa la estación que la crea
  await db.insert(stationPlaylistLinks).values({ stationId: e.id, playlistId: nueva.id });
  await guardarPlaylist(nueva.id, parsed.data);
  await registrarAuditoria({ userId: acceso.user.id, accion: 'playlist.crear', entidad: 'playlist', entidadId: nueva.id, detalle: `${e.radioId ? 'Emisora' : e.name}: ${nueva.name}` });
  const sincronizado = await sincronizarEstacionesDePlaylists([nueva.id]);
  const [creada] = await conDatos([nueva]);
  return c.json({ playlist: creada, sincronizado }, 201);
});

// Activa o desactiva una playlist de la emisora en esta estación
radioMusicaRoutes.put('/estaciones/:id/playlists/:playlistId/uso', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const parsed = usoPlaylistSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const playlistId = c.req.param('playlistId') as string;
  const [p] = await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, playlistId));
  if (!p || p.radioId !== e.radioId) return c.json({ error: 'no_encontrado' }, 404);
  if (parsed.data.usar) {
    const enlaces = await db.select({ position: stationPlaylistLinks.position }).from(stationPlaylistLinks).where(eq(stationPlaylistLinks.stationId, e.id));
    const siguiente = enlaces.reduce((m, x) => Math.max(m, x.position + 1), 0);
    await db.insert(stationPlaylistLinks).values({ stationId: e.id, playlistId, position: siguiente }).onConflictDoNothing();
  } else {
    await db.delete(stationPlaylistLinks).where(and(eq(stationPlaylistLinks.stationId, e.id), eq(stationPlaylistLinks.playlistId, playlistId)));
  }
  await registrarAuditoria({ userId: acceso.user.id, accion: parsed.data.usar ? 'playlist.usar' : 'playlist.dejar_de_usar', entidad: 'playlist', entidadId: playlistId, detalle: `${e.name}: ${p.name}` });
  const sincronizado = e.mountPoint ? await sincronizarPlaylists(e) : ({ estado: 'sin_transmision' } as EstadoSync);
  return c.json({ ok: true, sincronizado });
});

// Nuevo orden de las listas de la emisora vinculadas a esta estación (de arriba abajo)
radioMusicaRoutes.put('/estaciones/:id/playlists/orden', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const cuerpo = (await c.req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(cuerpo?.ids) ? cuerpo!.ids.filter((x): x is string => typeof x === 'string') : null;
  if (!ids || new Set(ids).size !== ids.length) return c.json({ error: 'ids_invalidos' }, 400);
  const vinculadas = new Set((await db.select({ id: stationPlaylistLinks.playlistId }).from(stationPlaylistLinks).where(eq(stationPlaylistLinks.stationId, e.id))).map((x) => x.id));
  if (!ids.every((id) => vinculadas.has(id))) return c.json({ error: 'no_vinculada' }, 400);
  await Promise.all(ids.map((playlistId, position) =>
    db.update(stationPlaylistLinks).set({ position }).where(and(eq(stationPlaylistLinks.stationId, e.id), eq(stationPlaylistLinks.playlistId, playlistId))),
  ));
  await registrarAuditoria({ userId: acceso.user.id, accion: 'playlist.orden', entidad: 'estacion', entidadId: e.id, detalle: `${e.name}: ${ids.length} listas` });
  const sincronizado = e.mountPoint ? await sincronizarPlaylists(e) : ({ estado: 'sin_transmision' } as EstadoSync);
  return c.json({ ok: true, sincronizado });
});

// Estado del proceso de Liquidsoap de la emisora (en marcha o reiniciando, reinicios, último código de salida)
radioMusicaRoutes.get('/estaciones/:id/proceso', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  try {
    const r = await radioApi<{ proceso: { estado: string; reinicios: number; desde: number | null; ultimoCodigo: number | null } }>(`/v1/stations/${acceso.estacion.slug}`);
    return c.json({ proceso: r.proceso });
  } catch {
    return c.json({ proceso: null });
  }
});

/** Volumen de lo que sale al aire (LUFS), medido por Liquidsoap cada segundo. null = sin señal. */
export type VolumenAlAire = { objetivo: number; corto: number | null; momentaneo: number | null; pista: number | null; actualizado: number | null; locutor: boolean };

// Ahora suena en la estación (pista, artista, lista de origen) y las últimas pistas, leídas en vivo de la radio.
// Si la radio no responde, no hay dato.
radioMusicaRoutes.get('/estaciones/:id/ahora', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  try {
    const r = await radioApi<{ ahora: { titulo: string; artista: string; lista: string; inicio: number | null; archivo?: string; posicion?: number | null; totalLista?: number | null; siguienteLista?: string | null; siguiente?: { archivo: string; lista: string } | null; programa?: string | null } | null; volumen?: VolumenAlAire }>(`/v1/stations/${e.slug}/ahora`);
    const h0 = await radioApi<{ pistas: { inicio: number; titulo: string; artista: string; lista: string; archivo: string }[] }>(`/v1/historial/${e.slug}?limite=8`).catch(() => ({ pistas: [] }));
    // El historial trae la ruta completa del audio en la radio; en la base el archivo es solo su nombre
    const h = { pistas: h0.pistas.map((f) => ({ ...f, archivo: f.archivo.split('/').pop() ?? f.archivo })) };
    // Los audios suelen no traer etiquetas: el título y artista son los de la base de datos (pista de la estación o de la emisora)
    const archivos = [...new Set([r.ahora?.archivo?.split('/').pop(), r.ahora?.siguiente?.archivo, ...h.pistas.map((f) => f.archivo)].filter((a): a is string => Boolean(a)))];
    const enBase = archivos.length
      ? await db
          .select({ storageKey: stationTracks.storageKey, title: stationTracks.title, artist: stationTracks.artist, durationSec: stationTracks.durationSec })
          .from(stationTracks)
          .where(and(inArray(stationTracks.storageKey, archivos), or(eq(stationTracks.stationId, e.id), eq(stationTracks.radioId, e.radioId))))
      : [];
    const datosDe = (archivo: string) => enBase.find((x) => x.storageKey === archivo);
    const ahora = r.ahora;
    const archivoAhora = ahora?.archivo?.split('/').pop();
    const ahoraCompleto = ahora && (!ahora.titulo && !ahora.artista && !ahora.lista
      ? null
      : archivoAhora && !ahora.titulo && datosDe(archivoAhora)
        ? { ...ahora, archivo: archivoAhora, titulo: datosDe(archivoAhora)!.title, artista: datosDe(archivoAhora)!.artist ?? '' }
        : { ...ahora, archivo: archivoAhora });
    // Duración del audio que suena (para la barra de avance) y título del que viene después
    const duracion = archivoAhora ? datosDe(archivoAhora)?.durationSec ?? null : null;
    const sig = ahora?.siguiente;
    const siguiente = sig?.archivo
      ? { titulo: datosDe(sig.archivo)?.title || sig.archivo.replace(/\.[^.]+$/, ''), artista: datosDe(sig.archivo)?.artist ?? '', lista: sig.lista }
      : null;
    const recientes = h.pistas.slice().reverse().map((f) => {
      const base = datosDe(f.archivo);
      return {
        inicio: new Date(f.inicio * 1000).toISOString(),
        titulo: f.titulo || base?.title || f.archivo.replace(/\.[^.]+$/, ''),
        artista: f.artista || base?.artist || '',
        lista: f.lista,
        archivo: f.archivo,
      };
    });
    return c.json({ ahora: ahoraCompleto ? { ...ahoraCompleto, duracion, siguiente } : null, recientes, volumen: r.volumen ?? null });
  } catch {
    return c.json({ ahora: null, recientes: [], volumen: null });
  }
});

// Saltar la canción que suena ahora (Liquidsoap la salta una vez)
// Historial de reproducción de la estación: últimas pistas que sonaron (la más reciente primero)
radioMusicaRoutes.get('/estaciones/:id/historial', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const limite = Math.min(Math.max(Number(c.req.query('limite') ?? 100), 1), 500);
  const filas = await db
    .select()
    .from(historialReproduccion)
    .where(eq(historialReproduccion.stationId, acceso.estacion.id))
    .orderBy(desc(historialReproduccion.startedAt))
    .limit(limite);
  // Sin etiquetas en el audio, el título es el nombre del archivo
  return c.json({ pistas: filas.map((f) => ({ inicio: f.startedAt.toISOString(), titulo: f.titulo || f.archivo.split('/').pop()?.replace(/\.[^.]+$/, '') || '', artista: f.artista === '<unknown>' ? '' : f.artista, lista: f.lista, archivo: f.archivo })) });
});

// Reinicia el Icecast (oyentes) o el AutoDJ (Liquidsoap) de la estación. Solo esa estación se reinicia.
radioMusicaRoutes.post('/estaciones/:id/servicio', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  const { servicio } = (await c.req.json().catch(() => ({}))) as { servicio?: string };
  if (servicio !== 'icecast' && servicio !== 'autodj') return c.json({ error: 'servicio_invalido' }, 400);
  try {
    await radioApi(`/v1/stations/${e.slug}/servicio`, { method: 'POST', json: { servicio } });
  } catch {
    return c.json({ error: 'radio_no_disponible' }, 503);
  }
  await registrarAuditoria({ userId: acceso.user.id, accion: 'estacion.reiniciar_servicio', entidad: 'estacion', entidadId: e.id, detalle: `${e.name}: ${servicio === 'icecast' ? 'Icecast' : 'AutoDJ'}` });
  return c.json({ ok: true });
});

radioMusicaRoutes.post('/estaciones/:id/saltar', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  if (!e.mountPoint || !(await radioEncendida()) || !e.encendida) return c.json({ error: 'no_esta_al_aire' }, 409);
  let resultado = 'ok';
  try {
    resultado = (await radioApi<{ resultado?: string }>(`/v1/stations/${e.slug}/saltar`, { method: 'POST' }))?.resultado ?? 'ok';
  } catch {
    return c.json({ error: 'radio_no_disponible' }, 503);
  }
  // en_vivo: hay un locutor al aire; una_sola: no hay otra lista que pueda sonar. En esos casos no cambió nada
  if (resultado === 'en_vivo') return c.json({ error: resultado, message: 'Hay un locutor en vivo: el AutoDJ no se toca mientras transmite.' }, 409);
  if (resultado === 'una_sola') return c.json({ error: resultado, message: 'No hay otra lista que pueda sonar: activa otra lista en la rotación.' }, 409);
  await registrarAuditoria({ userId: acceso.user.id, accion: 'estacion.saltar', entidad: 'estacion', entidadId: e.id, detalle: e.name });
  return c.json({ ok: true });
});

// Siguiente lista de reproducción: el AutoDJ termina la lista que suena y empieza la siguiente desde su primer audio
radioMusicaRoutes.post('/estaciones/:id/saltar-lista', ACCESO, async (c) => {
  const acceso = await estacionParaRuta(c, c.req.param('id') as string);
  if (acceso instanceof Response) return acceso;
  const e = acceso.estacion;
  if (!e.mountPoint || !(await radioEncendida()) || !e.encendida) return c.json({ error: 'no_esta_al_aire' }, 409);
  let resultado = 'ok';
  try {
    resultado = (await radioApi<{ resultado?: string }>(`/v1/stations/${e.slug}/saltar-lista`, { method: 'POST' }))?.resultado ?? 'ok';
  } catch {
    return c.json({ error: 'radio_no_disponible' }, 503);
  }
  // en_vivo: hay un locutor al aire; una_sola: no hay otra lista que pueda sonar. En esos casos no cambió nada
  if (resultado === 'en_vivo') return c.json({ error: resultado, message: 'Hay un locutor en vivo: el AutoDJ no se toca mientras transmite.' }, 409);
  if (resultado === 'una_sola') return c.json({ error: resultado, message: 'No hay otra lista que pueda sonar: activa otra lista en la rotación.' }, 409);
  await registrarAuditoria({ userId: acceso.user.id, accion: 'estacion.saltar_lista', entidad: 'estacion', entidadId: e.id, detalle: e.name });
  return c.json({ ok: true });
});

// Audio de una pista para escucharla en el panel (el archivo vive en la radio-api)
radioMusicaRoutes.get('/pistas/:id/audio', ACCESO, async (c) => {
  const [pista] = await db.select().from(stationTracks).where(eq(stationTracks.id, c.req.param('id') as string));
  if (!pista) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPista(c, pista);
  if (acceso instanceof Response) return acceso;
  let carpeta: string;
  if (pista.stationId) {
    const [st] = await db.select().from(stations).where(eq(stations.id, pista.stationId));
    if (!st) return c.json({ error: 'no_encontrado' }, 404);
    carpeta = st.slug;
  } else {
    const [emisora] = await db.select().from(radios).where(eq(radios.id, pista.radioId as string));
    if (!emisora) return c.json({ error: 'no_encontrado' }, 404);
    carpeta = archivoRadio(emisora);
  }
  const respuesta = await radioApiRaw(`/v1/stations/${carpeta}/tracks/${encodeURIComponent(pista.storageKey)}`);
  if (!respuesta) return c.json({ error: 'audio_no_disponible' }, 404);
  return new Response(respuesta.body, { headers: { 'Content-Type': respuesta.type, 'Cache-Control': 'private, max-age=300' } });
});

/** Acceso a una playlist: por su estación, o por la emisora dueña de la lista de emisora. */
async function accesoAPlaylist(c: Context, p: typeof stationPlaylists.$inferSelect) {
  if (p.stationId) return estacionParaRuta(c, p.stationId);
  const user = await loadCurrentUser(c.req.raw.headers);
  if (!user) return c.json({ error: 'no_autenticado' }, 401) as unknown as Response;
  if (!p.radioId || !(await puedeGestionarEmisora(user, p.radioId))) return c.json({ error: 'sin_permiso' }, 403) as unknown as Response;
  return { user };
}

// Horarios de una lista: si es programada (solo suena en sus horarios) y sus opciones
radioMusicaRoutes.put('/playlists/:id/horarios', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [actual] = await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, id));
  if (!actual) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPlaylist(c, actual);
  if (acceso instanceof Response) return acceso;
  const cuerpo = (await c.req.json().catch(() => ({}))) as { programada?: unknown; horarios?: unknown; interrumpe?: unknown; unaSola?: unknown };
  const programada = cuerpo.programada === true;
  const horas = /^([01]\d|2[0-3]):[0-5]\d$/;
  const horarios = Array.isArray(cuerpo.horarios) ? cuerpo.horarios as { dayOfWeek?: unknown; startTime?: unknown; endTime?: unknown }[] : [];
  const valido = horarios.every((h) =>
    Number.isInteger(h.dayOfWeek) && (h.dayOfWeek as number) >= 0 && (h.dayOfWeek as number) <= 6 &&
    typeof h.startTime === 'string' && typeof h.endTime === 'string' && horas.test(h.startTime) && horas.test(h.endTime) && h.endTime > h.startTime,
  );
  if (!valido) return c.json({ error: 'validacion', message: 'Revisa los horarios: el fin debe ser posterior al inicio.' }, 422);
  if (programada && horarios.length === 0) return c.json({ error: 'validacion', message: 'Agrega al menos un horario.' }, 422);
  const modo = programada ? 'programada' : actual.mode === 'programada' ? 'rotacion' : actual.mode;
  await db.update(stationPlaylists).set({
    mode: modo,
    interrumpe: cuerpo.interrumpe !== false,
    unaSola: cuerpo.unaSola === true,
    updatedAt: new Date(),
  }).where(eq(stationPlaylists.id, id));
  await db.delete(playlistSchedules).where(eq(playlistSchedules.playlistId, id));
  if (programada) {
    await db.insert(playlistSchedules).values(horarios.map((h) => ({
      playlistId: id,
      dayOfWeek: h.dayOfWeek as number,
      startTime: h.startTime as string,
      endTime: h.endTime as string,
    })));
  }
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'playlist.horarios', entidad: 'playlist', entidadId: id, detalle: `${actual.name}: ${programada ? `${horarios.length} horario(s)` : 'en rotación'}` });
  const sincronizado = await sincronizarEstacionesDePlaylists([id]);
  return c.json({ ok: true, sincronizado });
});

// Cómo suenan los audios de la lista: mezclado, aleatorio o secuencial (uno solo por lista)
radioMusicaRoutes.put('/playlists/:id/modo-pistas', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [actual] = await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, id));
  if (!actual) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPlaylist(c, actual);
  if (acceso instanceof Response) return acceso;
  const cuerpo = (await c.req.json().catch(() => null)) as { orden?: unknown } | null;
  if (cuerpo?.orden !== 'mezclado' && cuerpo?.orden !== 'aleatorio' && cuerpo?.orden !== 'secuencial') return c.json({ error: 'orden_invalido' }, 400);
  await db.update(stationPlaylists).set({ ordenPistas: cuerpo.orden, updatedAt: new Date() }).where(eq(stationPlaylists.id, id));
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'playlist.orden_pistas', entidad: 'playlist', entidadId: id, detalle: `${actual.name}: ${cuerpo.orden}` });
  const sincronizado = await sincronizarEstacionesDePlaylists([id]);
  return c.json({ ok: true, sincronizado });
});

// Nuevo orden de los audios dentro de la lista (mismos audios, otro orden)
radioMusicaRoutes.put('/playlists/:id/pistas-orden', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [actual] = await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, id));
  if (!actual) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPlaylist(c, actual);
  if (acceso instanceof Response) return acceso;
  const cuerpo = (await c.req.json().catch(() => null)) as { trackIds?: unknown } | null;
  const nuevos = Array.isArray(cuerpo?.trackIds) ? cuerpo!.trackIds.filter((x): x is string => typeof x === 'string') : null;
  const filas = await db.select({ trackId: playlistTracks.trackId }).from(playlistTracks).where(eq(playlistTracks.playlistId, id));
  const actuales = filas.map((f) => f.trackId);
  if (!nuevos || nuevos.length !== actuales.length || new Set(nuevos).size !== nuevos.length || !nuevos.every((t) => actuales.includes(t))) {
    return c.json({ error: 'validacion', message: 'El orden debe incluir exactamente los mismos audios de la lista.' }, 422);
  }
  await db.transaction(async (tx) => {
    await Promise.all(nuevos.map((trackId, position) =>
      tx.update(playlistTracks).set({ position }).where(and(eq(playlistTracks.playlistId, id), eq(playlistTracks.trackId, trackId))),
    ));
  });
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'playlist.orden_audios', entidad: 'playlist', entidadId: id, detalle: actual.name });
  const sincronizado = await sincronizarEstacionesDePlaylists([id]);
  return c.json({ ok: true, sincronizado });
});

radioMusicaRoutes.put('/playlists/:id', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [actual] = await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, id));
  if (!actual) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPlaylist(c, actual);
  if (acceso instanceof Response) return acceso;
  const parsed = playlistSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return errorValidacion(c, parsed.error);
  const radioId = actual.radioId ?? (await estacionPorId(actual.stationId!))!.radioId;
  if (!(await pistasPermitidas(parsed.data.trackIds, radioId, actual.stationId))) {
    return c.json({ error: 'validacion', campo: 'trackIds', message: 'Alguno de los audios no está disponible para esta playlist.' }, 422);
  }
  await guardarPlaylist(id, parsed.data);
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'playlist.editar', entidad: 'playlist', entidadId: id, detalle: parsed.data.name });
  const sincronizado = await sincronizarEstacionesDePlaylists([id]);
  const [actualizada] = await conDatos([(await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, id)))[0]]);
  return c.json({ playlist: actualizada, sincronizado });
});

radioMusicaRoutes.delete('/playlists/:id', ACCESO, async (c) => {
  const id = c.req.param('id') as string;
  const [actual] = await db.select().from(stationPlaylists).where(eq(stationPlaylists.id, id));
  if (!actual) return c.json({ error: 'no_encontrado' }, 404);
  const acceso = await accesoAPlaylist(c, actual);
  if (acceso instanceof Response) return acceso;
  const afectadas = await estacionesDePlaylists([id]);
  await db.delete(stationPlaylists).where(eq(stationPlaylists.id, id));
  await registrarAuditoria({ userId: (acceso as { user: { id: string } }).user.id, accion: 'playlist.eliminar', entidad: 'playlist', entidadId: id, detalle: actual.name });
  const sincronizado: EstadoSync[] = [];
  for (const e of afectadas) if (e.mountPoint) sincronizado.push(await sincronizarPlaylists(e));
  return c.json({ ok: true, sincronizado });
});

export { esAdmin };
