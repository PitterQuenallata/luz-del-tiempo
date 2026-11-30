import React from 'react';

import { Badge } from '../../../shared/components/ui/badge';
import type { ApiVolumenAlAire } from '../../../shared/api/luz-api';
import { cn } from '../../../shared/lib/utils';

/**
 * Medidor de volumen de lo que sale al aire, en LUFS (sonoridad percibida, EBU R128).
 * La radio lleva cada audio a -16 LUFS; el locutor en vivo se nivela en el momento.
 * Escala de -36 a 0: a la izquierda es bajo, en la marca está bien, a la derecha es fuerte.
 */

const MIN = -36;
const MAX = 0;
const pct = (v: number) => `${Math.min(100, Math.max(0, ((v - MIN) / (MAX - MIN)) * 100))}%`;

export type Nivel = { texto: string; variante: 'success' | 'warning' | 'destructive' | 'outline'; color: string; consejo: string };

/** Qué tan bien está el volumen respecto del objetivo. */
export function nivelDeVolumen(valor: number | null, objetivo = -16): Nivel {
  if (valor === null) return { texto: 'Sin señal', variante: 'outline', color: 'bg-muted-foreground/40', consejo: 'No sale audio ahora (silencio o emisora fuera del aire).' };
  if (valor < objetivo - 8) return { texto: 'Muy bajo', variante: 'warning', color: 'bg-amber-500', consejo: 'Los oyentes tienen que subir mucho el volumen. Revisa el audio o el micrófono.' };
  if (valor < objetivo - 4) return { texto: 'Bajo', variante: 'warning', color: 'bg-amber-400', consejo: 'Algo más bajo que el resto de la radio.' };
  if (valor > objetivo + 5) return { texto: 'Muy fuerte', variante: 'destructive', color: 'bg-red-500', consejo: 'Puede sonar saturado. Baja la ganancia en la consola o el emisor.' };
  if (valor > objetivo + 2.5) return { texto: 'Fuerte', variante: 'warning', color: 'bg-amber-500', consejo: 'Un poco por encima del nivel de la radio.' };
  return { texto: 'Bien', variante: 'success', color: 'bg-emerald-500', consejo: 'Al mismo nivel que el resto de la radio.' };
}

const lufs = (v: number | null) => (v === null ? '—' : v.toFixed(1));

export const MedidorVolumen: React.FC<{ volumen: ApiVolumenAlAire | null | undefined; compacto?: boolean; className?: string }> = ({ volumen, compacto = false, className }) => {
  const objetivo = volumen?.objetivo ?? -16;
  const corto = volumen?.corto ?? null;
  const momentaneo = volumen?.momentaneo ?? null;
  const nivel = nivelDeVolumen(corto, objetivo);

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-1.5">
          <span className={cn('font-mono font-bold tabular-nums leading-none', compacto ? 'text-xl' : 'text-3xl')}>{lufs(corto)}</span>
          <span className="text-xs text-muted-foreground">LUFS</span>
        </div>
        <Badge variant={nivel.variante} className="text-[10px]">{nivel.texto}</Badge>
      </div>

      {/* Barra: zonas de fondo, nivel de los últimos 3 s y aguja rápida (0,4 s) */}
      <div className="relative h-2.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={corto ?? MIN} aria-label="Volumen al aire en LUFS">
        <div className="absolute inset-y-0 rounded-full transition-[width] duration-700 ease-out" style={{ width: corto === null ? '0%' : pct(corto) }}>
          <div className={cn('h-full w-full rounded-full', nivel.color)} />
        </div>
        {momentaneo !== null && <div className="absolute inset-y-0 w-0.5 bg-foreground/70 transition-[left] duration-300 ease-out" style={{ left: pct(momentaneo) }} />}
        {/* Marca del objetivo */}
        <div className="absolute -inset-y-0.5 w-0.5 bg-foreground" style={{ left: pct(objetivo) }} title={`Objetivo: ${objetivo} LUFS`} />
      </div>
      <div className="relative h-3 font-mono text-[10px] text-muted-foreground">
        <span className="absolute left-0">{MIN}</span>
        <span className="absolute -translate-x-1/2" style={{ left: pct(objetivo) }}>{objetivo}</span>
        <span className="absolute right-0">0</span>
      </div>

      {!compacto && (
        <>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-border px-3 py-2">
              <dt className="text-muted-foreground">Momentáneo</dt>
              <dd className="font-mono tabular-nums">{lufs(momentaneo)} LUFS</dd>
            </div>
            <div className="rounded-lg border border-border px-3 py-2">
              <dt className="text-muted-foreground">Promedio del audio</dt>
              <dd className="font-mono tabular-nums">{lufs(volumen?.pista ?? null)} LUFS</dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">{nivel.consejo}</p>
        </>
      )}
    </div>
  );
};
