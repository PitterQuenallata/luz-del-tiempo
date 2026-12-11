import { irA } from '../../lib/historial';
import React from 'react';

export interface Miga {
  label: string;
  // Ruta interna del panel (hash history); si falta, el texto no es clicable
  to?: string;
}

// Migajas de la cabecera de cada página («Principal / Inicio»). Los padres enlazan a su sección.
export const Migajas: React.FC<{ items: Miga[] }> = ({ items }) => (
  <p className="text-xs text-muted-foreground font-mono mb-1.5">
    {items.map((miga, i) => (
      <React.Fragment key={`${miga.label}-${i}`}>
        {i > 0 && ' / '}
        {miga.to ? (
          <button
            type="button"
            onClick={() => {
              irA(miga.to ?? "/");
            }}
            className="hover:text-foreground hover:underline underline-offset-2 cursor-pointer transition-colors"
          >
            {miga.label}
          </button>
        ) : (
          miga.label
        )}
      </React.Fragment>
    ))}
  </p>
);
