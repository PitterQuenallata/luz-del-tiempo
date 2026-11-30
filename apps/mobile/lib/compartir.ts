import * as Clipboard from 'expo-clipboard';
import { Linking, Share } from 'react-native';

/**
 * Compartir emisoras, noticias y actividades. El mensaje usa el formato de WhatsApp
 * (*negrita*) y termina con el enlace de la web, que abre la app si está instalada.
 */

export const WEB = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://luzdeltiempo.blakor.tech').replace(/\/$/, '');

export type Contenido = {
  /** Qué se comparte, para el título de la hoja («Compartir emisora») */
  tipo: 'emisora' | 'noticia' | 'actividad';
  titulo: string;
  /** Una o dos líneas: programa, resumen o fecha */
  detalle?: string | null;
  /** Ruta de la web: /emisora/slug, /noticias/slug, /agenda/slug */
  ruta: string;
  imagen?: string | null;
};

const INVITACION: Record<Contenido['tipo'], string> = {
  emisora: 'Escúchala en vivo:',
  noticia: 'Léela aquí:',
  actividad: 'Mira los detalles aquí:',
};

export const enlaceWeb = (c: Contenido) => `${WEB}${c.ruta}`;

export function mensaje(c: Contenido): string {
  const detalle = c.detalle?.trim();
  return [`*${c.titulo.trim()}*`, detalle || null, '', INVITACION[c.tipo], enlaceWeb(c), '', '_La Luz del Tiempo_']
    .filter((l) => l !== null)
    .join('\n');
}

/** Abre WhatsApp con el mensaje listo. Si no está instalado, abre wa.me (WhatsApp Web o la tienda). */
export async function porWhatsApp(c: Contenido): Promise<void> {
  const texto = encodeURIComponent(mensaje(c));
  try {
    await Linking.openURL(`whatsapp://send?text=${texto}`);
  } catch {
    await Linking.openURL(`https://wa.me/?text=${texto}`).catch(() => undefined);
  }
}

export async function copiarEnlace(c: Contenido): Promise<void> {
  await Clipboard.setStringAsync(enlaceWeb(c));
}

/** La hoja del sistema (Telegram, Facebook, correo, etc.) */
export async function porOtrasApps(c: Contenido): Promise<void> {
  await Share.share({ message: mensaje(c), title: c.titulo }).catch(() => undefined);
}
