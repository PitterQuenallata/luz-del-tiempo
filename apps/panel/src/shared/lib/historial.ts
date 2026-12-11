import { createBrowserHistory } from '@tanstack/react-router';

// Rutas normales (/emisoras), sin # . Un enlace viejo con # (/#/emisoras) se convierte solo, sin recargar.
if (typeof window !== 'undefined' && window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', window.location.hash.slice(1));
}

export const historial = createBrowserHistory();

/** Va a una ruta del panel ("/sitio?tab=agenda") sin recargar la página */
export const irA = (ruta: string) => historial.push(ruta.replace(/^#/, '') || '/');

/** Parámetros de la dirección actual (?tab=…&editar=…) */
export const parametrosRuta = () => new URLSearchParams(window.location.search);
