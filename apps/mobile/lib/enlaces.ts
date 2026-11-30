import { router } from 'expo-router';
import { Linking } from 'react-native';

/**
 * Enlaces de avisos y notificaciones: si la sección existe en la app, se abre ahí; si no, en el navegador.
 * Acepta rutas de la web («/agenda/retiro») y direcciones completas de nuestra web
 * («https://luzdeltiempo.blakor.tech/radio»). Cualquier otra dirección se abre en el navegador.
 */

// Dominios de nuestra web (además de la dirección configurada para la app)
const NUESTRAS = [
  'luzdeltiempo.blakor.tech',
  'laluzdeltiempo.org',
  'www.laluzdeltiempo.org',
  'localhost:5173',
  ...(process.env.EXPO_PUBLIC_WEB_URL ? [process.env.EXPO_PUBLIC_WEB_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '')] : []),
];

/** Ruta de la app para una ruta de la web, o null si la app no tiene esa sección. */
export function rutaEnApp(rutaWeb: string): string | null {
  const [ruta = '/', consulta = ''] = rutaWeb.split('?');
  const partes = ruta.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [seccion, slug] = partes;
  const parametros = new URLSearchParams(consulta);
  switch (seccion) {
    case undefined:
    case 'radio':
      return '/';
    // Un aviso de «en vivo» lleva a la emisora y empieza a sonar (el aviso dice «Toca para escuchar»)
    case 'emisora':
      return slug ? `/?emisora=${encodeURIComponent(slug)}&escuchar=1` : '/';
    case 'programacion': {
      const dia = parametros.get('dia') ?? parametros.get('day');
      return dia ? `/programacion?dia=${dia}` : '/programacion';
    }
    case 'noticias':
      return slug ? `/noticia/${encodeURIComponent(slug)}` : '/noticias';
    case 'agenda':
    case 'actividades':
      return slug ? `/actividad/${encodeURIComponent(slug)}` : '/agenda';
    case 'areas':
      return slug ? `/areas/${encodeURIComponent(slug)}` : '/areas';
    case 'videos':
      return '/videos';
    case 'nosotros':
      return '/mas/quienes-somos';
    case 'donar':
      return '/mas/donar';
    case 'contacto':
      return '/mas/contacto';
    // Privacidad es un texto legal: se lee en la web (una sola versión)
    default:
      return null;
  }
}

/** Abre un enlace: dentro de la app si se puede, si no en el navegador. Devuelve false si no había enlace. */
export function abrirEnlace(enlace: string | null | undefined): boolean {
  const texto = (enlace ?? '').trim();
  if (!texto) return false;
  if (texto.startsWith('/')) {
    const ruta = rutaEnApp(texto);
    if (ruta) router.push(ruta as never);
    else void Linking.openURL(`https://${NUESTRAS[0]}${texto}`);
    return true;
  }
  try {
    const url = new URL(texto);
    if (NUESTRAS.includes(url.host)) {
      const ruta = rutaEnApp(`${url.pathname}${url.search}`);
      if (ruta) {
        router.push(ruta as never);
        return true;
      }
    }
  } catch {
    /* no es una dirección válida: se intenta abrir tal cual */
  }
  void Linking.openURL(texto);
  return true;
}
