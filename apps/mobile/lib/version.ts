import Constants from 'expo-constants';
import { API_URL } from './api';

/** Lo que devuelve la API (control de versiones, ajuste del panel). */
export type VersionApp = { minima: string; ultima: string; url: string; mensaje: string };

/** Compara versiones «1.2.3»: negativo si a < b, 0 si son iguales, positivo si a > b. */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Versión instalada (la de app.json). */
export const versionInstalada = (): string => Constants.expoConfig?.version ?? '0.0.0';

/** Pregunta a la API. Si no hay red, devuelve null y la app sigue funcionando sin aviso. */
export async function consultarVersion(): Promise<VersionApp | null> {
  try {
    const res = await fetch(`${API_URL}/public/app/version`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as VersionApp;
  } catch {
    return null;
  }
}
