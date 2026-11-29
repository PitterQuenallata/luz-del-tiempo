import { db } from '../../db/index.js';
import { notificaciones, stations } from '../../db/schema.js';
import { enviarPush } from './push.js';

/** Dirección pública de la web: los avisos llevan enlaces a ella. */
const WEB = (process.env.PUBLIC_WEB_URL ?? 'https://luzdeltiempo.blakor.tech').replace(/\/$/, '');
export const enlaceWeb = (ruta: string) => `${WEB}${ruta}`;

/** Crea un aviso para el centro de notificaciones (las apps lo ven en su lista). */
export async function avisar(tipo: 'noticia' | 'agenda' | 'radio' | 'general', titulo: string, texto: string, enlace: string) {
  const aviso = { tipo, titulo: titulo.slice(0, 120), texto: texto.slice(0, 500), enlace };
  await db.insert(notificaciones).values(aviso);
  // Con la app cerrada: se manda en segundo plano; si falla, el aviso igual queda en el centro de notificaciones
  enviarPush(aviso).catch((err) => console.error('[push]', err instanceof Error ? err.message : err));
}

// Última vez que se avisó de cada emisora, y si estaba al aire en el muestreo anterior.
const alAire = new Map<string, boolean>();
const ultimoAviso = new Map<string, number>();
const ESPERA_MS = 30 * 60_000;

/**
 * Aviso cuando una emisora pasa de apagada a al aire. La primera vez solo recuerda el estado (no avisa al arrancar).
 * Se llama en cada muestreo de oyentes (cada pocos minutos).
 */
export async function avisarEmisorasAlAire(estadoPorSlug: Map<string, boolean>) {
  const filas = await db.select({ slug: stations.slug, name: stations.name, mountPoint: stations.mountPoint }).from(stations);
  for (const f of filas) {
    const ahora = estadoPorSlug.get(f.slug) ?? false;
    const antes = alAire.get(f.slug);
    alAire.set(f.slug, ahora);
    if (antes === undefined || !ahora || antes) continue;
    if (!f.mountPoint) continue;
    const ultimo = ultimoAviso.get(f.slug) ?? 0;
    if (Date.now() - ultimo < ESPERA_MS) continue;
    ultimoAviso.set(f.slug, Date.now());
    await avisar('radio', `${f.name} está al aire`, 'Escúchala en vivo desde la app o la web.', enlaceWeb('/radio'));
  }
}
