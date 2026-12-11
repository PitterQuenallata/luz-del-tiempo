import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { config } from './config.js';

export const EXTENSIONES = ['.mp3', '.ogg', '.opus', '.m4a', '.aac', '.flac', '.wav'];

const carpeta = (slug: string) => path.join(config.musicDir, slug);

/** Nombre de archivo seguro: sin rutas, sin caracteres raros. */
export function nombreSeguro(original: string): string | null {
  const ext = path.extname(original).toLowerCase();
  if (!EXTENSIONES.includes(ext)) return null;
  const base = path
    .basename(original, path.extname(original))
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .trim()
    .slice(0, 100);
  return `${base || 'audio'}${ext}`;
}

export async function listarAudios(slug: string) {
  try {
    const nombres = await readdir(carpeta(slug));
    const audios = await Promise.all(
      nombres
        .filter((n) => EXTENSIONES.includes(path.extname(n).toLowerCase()))
        .map(async (nombre) => {
          const s = await stat(path.join(carpeta(slug), nombre));
          return { file: nombre, sizeBytes: s.size, uploadedAt: s.mtime.toISOString() };
        }),
    );
    return audios.sort((a, b) => a.file.localeCompare(b.file));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

export async function espacioUsado(slug: string) {
  return (await listarAudios(slug)).reduce((total, a) => total + a.sizeBytes, 0);
}

/** Error de subida (límite superado o cuerpo distinto al Content-Length). */
export class SubidaError extends Error {
  constructor(public codigo: 'archivo_muy_grande' | 'cuerpo_incompleto') {
    super(codigo);
  }
}

/**
 * Guarda el audio recibido como flujo, sin cargarlo en memoria: escribe un temporal oculto y lo renombra,
 * para que el AutoDJ no tome un archivo a medias. Cuenta los bytes: si pasan de `esperado` (el Content-Length)
 * o del máximo, o el flujo falla, borra el temporal. Devuelve el nombre final y el tamaño real.
 */
export async function guardarAudio(slug: string, nombre: string, flujo: ReadableStream<Uint8Array>, esperado: number, maximo: number) {
  await mkdir(carpeta(slug), { recursive: true });
  const tmp = path.join(carpeta(slug), `.subiendo-${Date.now()}-${randomBytes(4).toString('hex')}`);
  let bytes = 0;
  const contador = new Transform({
    transform(trozo: Buffer, _enc, cb) {
      bytes += trozo.length;
      cb(bytes > esperado || bytes > maximo ? new SubidaError('archivo_muy_grande') : null, trozo);
    },
  });
  try {
    await pipeline(Readable.fromWeb(flujo as import('node:stream/web').ReadableStream<Uint8Array>), contador, createWriteStream(tmp));
    if (bytes !== esperado) throw new SubidaError('cuerpo_incompleto');
    let final = nombre;
    const ext = path.extname(nombre);
    for (let n = 2; await existe(path.join(carpeta(slug), final)); n++) {
      final = `${path.basename(nombre, ext)} (${n})${ext}`;
    }
    await rename(tmp, path.join(carpeta(slug), final));
    return { file: final, sizeBytes: bytes };
  } catch (err) {
    await unlink(tmp).catch(() => undefined);
    throw err;
  }
}

/** Ruta de un audio ya guardado (solo nombres sin carpetas y con extensión de audio). */
export function rutaAudio(slug: string, nombre: string): string | null {
  if (nombre !== path.basename(nombre) || !EXTENSIONES.includes(path.extname(nombre).toLowerCase())) return null;
  return path.join(carpeta(slug), nombre);
}

export async function borrarAudio(slug: string, nombre: string) {
  if (nombre !== path.basename(nombre)) return false;
  try {
    await unlink(path.join(carpeta(slug), nombre));
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}

/** Formatos que vale la pena pasar a MP3 (sin pérdida: ocupan mucho). */
export const CONVERTIBLES = ['.wav', '.flac'];
export const CALIDADES_MP3 = [128, 192, 256, 320] as const;

/**
 * Convierte un audio WAV/FLAC de la estación a MP3 con la calidad pedida (conserva sus etiquetas).
 * Escribe un temporal oculto, lo renombra y borra el original: el AutoDJ nunca ve un archivo a medias.
 * Devuelve el nombre nuevo (con « (2)» si ya había un MP3 con ese nombre) y los tamaños.
 */
export async function convertirAMp3(slug: string, nombre: string, kbps: number) {
  const origen = rutaAudio(slug, nombre);
  if (!origen || !CONVERTIBLES.includes(path.extname(nombre).toLowerCase())) return { error: 'no_convertible' as const };
  if (!(await existe(origen))) return { error: 'no_existe' as const };
  const antes = (await stat(origen)).size;
  const base = path.basename(nombre, path.extname(nombre));
  let final = `${base}.mp3`;
  for (let n = 2; await existe(path.join(carpeta(slug), final)); n++) final = `${base} (${n}).mp3`;
  const tmp = path.join(carpeta(slug), `.convirtiendo-${Date.now()}.mp3`);
  try {
    await promisify(execFile)('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', '-i', origen, '-vn', '-map_metadata', '0', '-codec:a', 'libmp3lame', '-b:a', `${kbps}k`, '-id3v2_version', '3', tmp], { timeout: 10 * 60_000 });
  } catch (err) {
    await unlink(tmp).catch(() => undefined);
    return { error: 'fallo_conversion' as const, detalle: (err as Error).message.slice(0, 300) };
  }
  await rename(tmp, path.join(carpeta(slug), final));
  await unlink(origen);
  return { file: final, sizeBytes: (await stat(path.join(carpeta(slug), final))).size, antesBytes: antes };
}

async function existe(ruta: string) {
  try {
    await stat(ruta);
    return true;
  } catch {
    return false;
  }
}
