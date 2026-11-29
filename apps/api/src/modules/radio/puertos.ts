import { sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { stations } from '../../db/schema.js';

/**
 * Puertos de la radio, como AzuraCast: cada estación reserva un bloque de 10 dentro del rango.
 * base → oyentes (su Icecast); base+4 → control de Liquidsoap; base+5 → locutores (DJ).
 * La API es la única que los asigna; se guardan en `stations` (con restricciones UNIQUE en la base).
 */
export const PUERTO_BASE_MIN = Number(process.env.RADIO_PUERTO_MIN ?? 8000);
export const PUERTO_BASE_MAX = Number(process.env.RADIO_PUERTO_MAX ?? 8199);
const TAMANO_BLOQUE = 10;
const INTENTOS = 5;

export function puertosDeBloque(base: number) {
  return { icecastPort: base, controlPort: base + 4, harborPort: base + 5 };
}

export class PuertosAgotadosError extends Error {
  constructor() {
    super('No quedan bloques de puertos libres en el rango de la radio');
  }
}

type PuertosUsados = { icecastPort: number | null; controlPort: number | null; harborPort: number | null };

/** Primer bloque de 10 sin ningún puerto ocupado; null si no queda ninguno. Los 0 (archivos) no ocupan nada. */
export function primerBloqueLibre(usados: PuertosUsados[]): number | null {
  const ocupados = new Set<number>();
  for (const u of usados) {
    for (const p of [u.icecastPort, u.controlPort, u.harborPort]) if (p && p > 0) ocupados.add(p);
  }
  for (let base = PUERTO_BASE_MIN; base + TAMANO_BLOQUE - 1 <= PUERTO_BASE_MAX; base += TAMANO_BLOQUE) {
    let libre = true;
    for (let p = base; p < base + TAMANO_BLOQUE; p++) {
      if (ocupados.has(p)) {
        libre = false;
        break;
      }
    }
    if (libre) return base;
  }
  return null;
}

type ValoresEstacion = Omit<typeof stations.$inferInsert, 'icecastPort' | 'controlPort' | 'harborPort'>;

/** ¿El error es de una restricción UNIQUE de puertos? (node-postgres puede envolverlo en `cause`) */
function esChoquePuerto(err: unknown): boolean {
  let e = err as { code?: string; constraint?: string; cause?: unknown } | undefined;
  for (let i = 0; i < 3 && e; i++) {
    if (e.code === '23505') return typeof e.constraint === 'string' && e.constraint.startsWith('stations_') && e.constraint.endsWith('_port_idx');
    e = e.cause as typeof e;
  }
  return false;
}

/**
 * Crea una estación y le asigna su bloque de puertos en la misma transacción.
 * - Un candado de transacción hace que dos altas simultáneas no tomen el mismo bloque.
 * - Si igualmente choca una restricción UNIQUE de puerto, se reintenta: se vuelve a leer lo ocupado y se elige otro bloque.
 */
export async function crearEstacionConPuertos(valores: ValoresEstacion) {
  for (let intento = 1; ; intento++) {
    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('stations_puertos'))`);
        const usados = await tx
          .select({ icecastPort: stations.icecastPort, controlPort: stations.controlPort, harborPort: stations.harborPort })
          .from(stations);
        const base = primerBloqueLibre(usados);
        if (base === null) throw new PuertosAgotadosError();
        const [fila] = await tx.insert(stations).values({ ...valores, ...puertosDeBloque(base) }).returning();
        return fila!;
      });
    } catch (err) {
      if (!esChoquePuerto(err) || intento >= INTENTOS) throw err;
    }
  }
}
