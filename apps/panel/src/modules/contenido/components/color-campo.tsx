import React, { useEffect, useState } from 'react';
import { Input } from '../../../shared/components/ui/input';

/** "#abc" o "abc" → "#aabbcc"; null si no es un color válido */
function normalizarHex(texto: string): string | null {
  const t = texto.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(t)) return `#${t}`;
  if (/^[0-9a-f]{3}$/.test(t)) return `#${t.split('').map((c) => c + c).join('')}`;
  return null;
}

interface ColorCampoProps {
  id: string;
  valor: string;
  onChange: (hex: string) => void;
}

// Color con selector visual y su código (#e2a927). Se puede escribir o pegar el código directamente.
export const ColorCampo: React.FC<ColorCampoProps> = ({ id, valor, onChange }) => {
  const [texto, setTexto] = useState(valor);
  // Si el color cambia desde el selector, se actualiza el código escrito
  useEffect(() => setTexto(valor), [valor]);
  const valido = normalizarHex(texto) !== null;

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label="Elegir color"
        value={normalizarHex(valor) ?? '#000000'}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-12 shrink-0 rounded-lg border border-border bg-background cursor-pointer"
      />
      <Input
        id={id}
        value={texto}
        maxLength={7}
        spellCheck={false}
        placeholder="#e2a927"
        aria-invalid={!valido}
        onChange={(e) => {
          const t = e.target.value.startsWith('#') || e.target.value === '' ? e.target.value : `#${e.target.value}`;
          setTexto(t);
          const hex = normalizarHex(t);
          if (hex && t.replace(/^#/, '').length === 6) onChange(hex);
        }}
        onBlur={() => {
          const hex = normalizarHex(texto);
          if (hex) {
            setTexto(hex);
            onChange(hex);
          } else {
            setTexto(valor);
          }
        }}
        className={`w-28 font-mono text-xs uppercase ${valido ? '' : 'border-red-400 focus-visible:ring-red-400'}`}
      />
    </div>
  );
};
