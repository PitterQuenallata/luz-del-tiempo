import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { luzApi } from '../../../shared/api/luz-api';
import { pillToast } from '../../../shared/components/ui/pill-toast';

// Todas las claves empiezan con 'gestion' para invalidarlas juntas.
const mensaje = (err: unknown) => (err instanceof Error ? err.message : 'Inténtalo de nuevo.');

export const useListaGestion = <T,>(clave: string, fn: () => Promise<T>) =>
  useQuery({ queryKey: ['gestion', clave], queryFn: fn });

export function useMutacionGestion<TIn, TOut = unknown>(fn: (input: TIn) => Promise<TOut>, ok: string, error: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['gestion'] });
      pillToast.success(ok);
    },
    onError: (err) => pillToast.error(error, mensaje(err)),
  });
}

export const useNoticias = () => useListaGestion('noticias', () => luzApi.listNoticias());
export const useActividades = () => useListaGestion('actividades', () => luzApi.listActividades());
export const useSeries = () => useListaGestion('series', () => luzApi.listSeries());
export const useVideos = () => useListaGestion('videos', () => luzApi.listVideos());
export const useEnVivo = () => useQuery({ queryKey: ['gestion', 'en-vivo'], queryFn: () => luzApi.getEnVivo() });
export const useEstaciones = () => useListaGestion('estaciones', () => luzApi.listEstaciones());
export const useRadios = () => useListaGestion('radios', () => luzApi.listRadios());
export const useProgramas = (emisoraId: string | null) =>
  useQuery({
    queryKey: ['gestion', 'programas', emisoraId ?? ''],
    queryFn: () => luzApi.listProgramas(emisoraId as string),
    enabled: Boolean(emisoraId),
  });
export const useDonaciones = () => useListaGestion('donaciones', () => luzApi.getDonaciones());
export const usePagos = () => useListaGestion('pagos', async () => (await luzApi.listPagos()).pagos);
export const usePagosOpciones = () => useListaGestion('pagos-opciones', async () => (await luzApi.listPagosOpciones()).actividades);

// Agenda: ficha completa, sedes e inscritos
export const useActividad = (id: string | null) =>
  useQuery({ queryKey: ['gestion', 'actividad', id], queryFn: () => luzApi.getActividad(id as string), enabled: Boolean(id) });
export const useSedes = () => useListaGestion('sedes', () => luzApi.listSedes());
export const useInscritos = (actividadId: string | null) =>
  useQuery({ queryKey: ['gestion', 'inscritos', actividadId], queryFn: () => luzApi.listInscritos(actividadId as string), enabled: Boolean(actividadId) });
