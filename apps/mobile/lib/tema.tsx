import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { claro, oscuro, type Paleta } from '@/lib/theme';

/**
 * Tema de la app: claro, oscuro o el del sistema (por defecto). La elección se guarda en el teléfono.
 * Con «claro» u «oscuro» también se fija el modo de la ventana (barra de estado, teclado, menús del sistema).
 */
export type Preferencia = 'sistema' | 'claro' | 'oscuro';

type Tema = { preferencia: Preferencia; esOscuro: boolean; colores: Paleta; elegir: (p: Preferencia) => void };

const CLAVE = 'luz.tema';
const Contexto = createContext<Tema | null>(null);

export function TemaProvider({ children }: { children: ReactNode }) {
  const [preferencia, setPreferencia] = useState<Preferencia>('sistema');
  const sistema = useColorScheme();

  useEffect(() => {
    AsyncStorage.getItem(CLAVE)
      .then((v) => {
        if (v === 'claro' || v === 'oscuro' || v === 'sistema') setPreferencia(v);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    // 'unspecified' devuelve el control al sistema
    Appearance.setColorScheme(preferencia === 'claro' ? 'light' : preferencia === 'oscuro' ? 'dark' : 'unspecified');
  }, [preferencia]);

  const elegir = useCallback((p: Preferencia) => {
    setPreferencia(p);
    AsyncStorage.setItem(CLAVE, p).catch(() => undefined);
  }, []);

  const esOscuro = preferencia === 'oscuro' || (preferencia === 'sistema' && sistema !== 'light');
  const valor = useMemo<Tema>(() => ({ preferencia, esOscuro, colores: esOscuro ? oscuro : claro, elegir }), [preferencia, esOscuro, elegir]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useTema(): Tema {
  const t = useContext(Contexto);
  if (!t) throw new Error('useTema debe usarse dentro de <TemaProvider>');
  return t;
}

/** Paleta del tema activo. */
export const useColores = (): Paleta => useTema().colores;

/** Estilos que dependen de la paleta: se rehacen solo cuando cambia el tema. */
export function useEstilos<T>(hacer: (c: Paleta) => T): T {
  const colores = useColores();
  return useMemo(() => hacer(colores), [hacer, colores]);
}
