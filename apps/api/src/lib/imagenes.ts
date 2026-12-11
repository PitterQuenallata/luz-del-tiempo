import { unlink } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

// Imágenes subidas desde el panel: uploads/contenido/<carpeta>/<uuid>.jpg (o planas, las antiguas).
export const CARPETA_CONTENIDO = join(process.cwd(), 'uploads', 'contenido');
export const PREFIJO_IMAGENES = '/api/v1/contenido/imagenes/';

// Carpetas permitidas al subir (cada una agrupa las imágenes de una sección)
export const CARPETAS_IMAGEN = ['portada', 'areas', 'galeria', 'personas', 'noticias', 'actividades', 'pagos', 'emisoras', 'estaciones', 'donativos'] as const;
export const CARPETA_IMAGEN_PREDETERMINADA = 'general';
export const esCarpetaImagen = (c: string) => c === CARPETA_IMAGEN_PREDETERMINADA || (CARPETAS_IMAGEN as readonly string[]).includes(c);

// Borra el archivo solo si la URL es una de nuestras imágenes. Ignora cualquier error.
export async function borrarImagenSubida(url: string | null | undefined): Promise<void> {
  if (!url || !url.startsWith(PREFIJO_IMAGENES)) return;
  try {
    const relativa = decodeURIComponent(url.slice(PREFIJO_IMAGENES.length).split('?')[0]);
    const base = resolve(CARPETA_CONTENIDO);
    const ruta = resolve(base, relativa);
    if (!ruta.startsWith(base + sep)) return; // nunca fuera de uploads/contenido
    await unlink(ruta);
  } catch {
    /* ya no existía o no se pudo borrar: no es motivo para fallar */
  }
}

type Url = string | null | undefined;

// Borra las imágenes que estaban antes y ya no están después (reemplazadas o quitadas)
export async function borrarImagenesReemplazadas(antes: Url[], despues: Url[]): Promise<void> {
  const quedan = new Set(despues.filter(Boolean));
  for (const u of new Set(antes)) if (u && !quedan.has(u)) await borrarImagenSubida(u);
}

// Borra todas las imágenes de un registro eliminado
export async function borrarImagenes(urls: Url[]): Promise<void> {
  for (const u of new Set(urls)) await borrarImagenSubida(u);
}
