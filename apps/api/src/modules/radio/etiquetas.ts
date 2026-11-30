import { eq } from 'drizzle-orm';
import { parseBuffer } from 'music-metadata';
import { db } from '../../db/index.js';
import { stationTracks } from '../../db/schema.js';
import { leerAudioRadio } from './radio-sync.js';

// Etiquetas de los audios (ID3, Vorbis, MP4…). Solo completa lo que está vacío:
// nunca pisa un dato que ya escribió alguien a mano en el panel.

export interface Etiquetas {
  title: string | null;
  artist: string | null;
  album: string | null;
  year: number | null;
  genre: string | null;
  durationSec: number | null;
}

const texto = (v: string | undefined | null) => (v?.trim() ? v.trim().slice(0, 120) : null);
// Artistas de relleno que ponen algunos programas o conversores: cuentan como «sin artista»
const RELLENO = /^(<?unknown>?|desconocido|artista desconocido|unknown artist|various artists|n\/a|-)$/i;
const artistaReal = (v: string | undefined | null) => {
  const t = texto(v);
  return t && !RELLENO.test(t) ? t : null;
};

/**
 * Título legible a partir del nombre ORIGINAL del archivo (con sus acentos), cuando el audio no trae etiqueta:
 * sin extensión, sin número de pista al inicio («- 02 », «07 »), sin sufijos de herramientas
 * («_C_major__bpm_90», «rebalanced») y con guiones bajos como espacios. Queda como título provisional.
 */
/**
 * Título y artista desde el nombre ORIGINAL del archivo cuando no hay etiquetas.
 * «Stereo Nuts - Epic Wedding Love Story Main.wav» → artista «Stereo Nuts», título «Epic Wedding Love Story Main».
 */
export function datosDesdeNombre(nombre: string): { titulo: string; artista: string | null } {
  const limpio = tituloDesdeNombre(nombre);
  const partes = limpio.split(/\s+[-–]\s+/);
  if (partes.length >= 2 && partes[0]!.trim() && partes.slice(1).join(' - ').trim()) {
    return { artista: partes[0]!.trim().slice(0, 120), titulo: partes.slice(1).join(' - ').trim().slice(0, 120) };
  }
  return { titulo: limpio, artista: null };
}

export function tituloDesdeNombre(nombre: string): string {
  const t = nombre
    .replace(/\.[^.]+$/, '')
    .replace(/_[A-G](#|b)?_(major|minor)__bpm_\d+$/i, '')
    .replace(/rebalanced$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/^[\s\-–.]*\d{1,3}[\s\-–.]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (t || nombre.replace(/\.[^.]+$/, '')).slice(0, 120);
}

export async function leerEtiquetas(datos: Uint8Array, mimeType?: string): Promise<Etiquetas> {
  const vacio: Etiquetas = { title: null, artist: null, album: null, year: null, genre: null, durationSec: null };
  try {
    const meta = await parseBuffer(datos, { mimeType: mimeType || undefined }, { duration: true });
    const anio = meta.common.year && meta.common.year >= 1900 && meta.common.year <= 2100 ? meta.common.year : null;
    return {
      title: texto(meta.common.title),
      artist: artistaReal(meta.common.artist),
      album: texto(meta.common.album),
      year: anio,
      genre: texto(meta.common.genre?.[0]),
      durationSec: meta.format.duration ? Math.round(meta.format.duration) : null,
    };
  } catch {
    return vacio;
  }
}

type Pista = typeof stationTracks.$inferSelect;

/** Campos a completar: lo que está vacío, o el título provisional (salió del nombre del archivo). */
function cambiosDesde(pista: Pista, e: Etiquetas): Partial<Pista> {
  const cambios: Partial<Pista> = {};
  // Con etiqueta de título, deja de ser provisional (aunque sea igual al nombre del archivo)
  if (e.title && (!pista.title?.trim() || pista.tituloProvisional)) {
    if (e.title !== pista.title) cambios.title = e.title;
    cambios.tituloProvisional = false;
  }
  // Un artista de relleno guardado antes («<unknown>») se reemplaza o se borra
  if (pista.artist && RELLENO.test(pista.artist.trim())) cambios.artist = e.artist ?? null;
  else if (e.artist && !pista.artist?.trim()) cambios.artist = e.artist;
  if (e.album && !pista.album?.trim()) cambios.album = e.album;
  if (e.year && !pista.year) cambios.year = e.year;
  if (e.genre && !pista.genre?.trim()) cambios.genre = e.genre;
  if (e.durationSec && !pista.durationSec) cambios.durationSec = e.durationSec;
  return cambios;
}

/** Lee las etiquetas de cada audio en la radio y completa los campos vacíos. Devuelve cuántos cambiaron. */
export async function releerEtiquetas(slug: string, pistas: Pista[]) {
  let actualizadas = 0;
  let sinEtiquetas = 0;
  let noLeidas = 0;
  for (const pista of pistas) {
    let datos: Uint8Array;
    try {
      datos = await leerAudioRadio(slug, pista.storageKey);
    } catch {
      noLeidas++;
      continue;
    }
    const etiquetas = await leerEtiquetas(datos);
    const cambios = cambiosDesde(pista, etiquetas);
    if (!Object.keys(cambios).length) {
      if (!etiquetas.title && !etiquetas.artist) sinEtiquetas++;
      continue;
    }
    await db.update(stationTracks).set(cambios).where(eq(stationTracks.id, pista.id));
    actualizadas++;
  }
  return { revisadas: pistas.length, actualizadas, sinEtiquetas, noLeidas };
}

/**
 * Al arrancar: vuelve a leer las etiquetas de los audios con título provisional (migración 0044). Si el archivo
 * trae título, se usa y deja de ser provisional. Corre en segundo plano y solo toca esos audios.
 */
export async function repararTitulosProvisionales(slugDe: (p: Pista) => Promise<string | null>) {
  const pistas = await db.select().from(stationTracks).where(eq(stationTracks.tituloProvisional, true));
  const porSlug = new Map<string, Pista[]>();
  for (const p of pistas) {
    const slug = await slugDe(p);
    if (slug) porSlug.set(slug, [...(porSlug.get(slug) ?? []), p]);
  }
  let corregidas = 0;
  for (const [slug, grupo] of porSlug) corregidas += (await releerEtiquetas(slug, grupo)).actualizadas;
  // Los que siguen sin etiqueta: título provisional más legible («- 02 Ceca de ti_C_major__bpm_90» → «Ceca de ti»)
  for (const p of await db.select().from(stationTracks).where(eq(stationTracks.tituloProvisional, true))) {
    const legible = tituloDesdeNombre(p.storageKey);
    if (p.title === p.storageKey.replace(/\.[^.]+$/, '') && legible !== p.title) {
      await db.update(stationTracks).set({ title: legible }).where(eq(stationTracks.id, p.id));
      corregidas++;
    }
  }
  return { revisadas: pistas.length, corregidas };
}
