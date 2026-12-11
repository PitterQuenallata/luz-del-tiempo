import { useLocation } from '@tanstack/react-router';

// Vuelve a la lista o abre una página de edición.
export { irA } from '../../../shared/lib/historial';

// Parámetro de la dirección actual (/sitio?tab=agenda&editar=…), reactivo al cambiar la ruta.
// Con él las listas abren su editor en modal sin salir de /sitio.
export const useParamHash = (nombre: string): string | null => {
  const location = useLocation();
  return new URLSearchParams(location.searchStr ?? '').get(nombre);
};
