import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_URL } from './api';

export type TipoAviso = 'noticia' | 'agenda' | 'radio' | 'general';
// obligatorio: siempre llega (las transmisiones en vivo); no se puede apagar en la app ni en el servidor
export const TIPOS: { valor: TipoAviso; texto: string; descripcion: string; obligatorio?: boolean }[] = [
  { valor: 'radio', texto: 'Radio en vivo', descripcion: 'Cuando empieza una transmisión en vivo. Siempre activo.', obligatorio: true },
  { valor: 'noticia', texto: 'Noticias', descripcion: 'Cuando publiquemos una noticia nueva' },
  { valor: 'agenda', texto: 'Agenda', descripcion: 'Actividades y eventos nuevos' },
  { valor: 'general', texto: 'Avisos generales', descripcion: 'Mensajes del ministerio' },
];

export type Aviso = { id: string; titulo: string; texto: string; tipo: TipoAviso; enlace: string; creadaAt: string; leida: boolean };
type Respuesta = { tipos: TipoAviso[]; notificaciones: Aviso[]; sinLeer: number };

const CLAVE = 'luz.dispositivo';

/** Id anónimo del teléfono: no es una cuenta ni lleva datos personales. Se crea una vez y se guarda. */
export async function idDispositivo(): Promise<string> {
  let id = await AsyncStorage.getItem(CLAVE);
  if (!id) {
    const letras = 'abcdefghijklmnopqrstuvwxyz0123456789';
    id = Array.from({ length: 32 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
    await AsyncStorage.setItem(CLAVE, id);
  }
  return id;
}

async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${ruta}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

const CLAVE_CONSULTA = ['avisos'] as const;

export function useAvisos() {
  return useQuery({
    queryKey: CLAVE_CONSULTA,
    queryFn: async () => {
      const id = await idDispositivo();
      return pedir<Respuesta>(`/public/notificaciones?dispositivo=${id}`);
    },
    refetchInterval: 120_000,
  });
}

export function useMarcarLeidas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids?: string[]) => {
      const dispositivo = await idDispositivo();
      return pedir('/public/notificaciones/leer', { method: 'POST', body: JSON.stringify({ dispositivo, ids }) });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE_CONSULTA }),
  });
}

export function useVaciarAvisos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const dispositivo = await idDispositivo();
      return pedir('/public/notificaciones/vaciar', { method: 'POST', body: JSON.stringify({ dispositivo }) });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE_CONSULTA }),
  });
}

export function useGuardarTipos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (tipos: TipoAviso[]) => {
      const id = await idDispositivo();
      return pedir(`/public/notificaciones/dispositivos/${id}`, { method: 'PUT', body: JSON.stringify({ tipos }) });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE_CONSULTA }),
  });
}
