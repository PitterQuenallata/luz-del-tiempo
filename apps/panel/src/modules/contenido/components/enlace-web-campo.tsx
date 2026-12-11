import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Input } from '../../../shared/components/ui/input';
import { luzApi } from '../../../shared/api/luz-api';

// Secciones fijas de la web pública (las rutas de apps/web/src/main.tsx)
const SECCIONES: { valor: string; texto: string }[] = [
  { valor: '#envivo', texto: 'Escuchar en vivo (reproductor de la portada)' },
  { valor: '/', texto: 'Inicio' },
  { valor: '/radio', texto: 'Radio' },
  { valor: '/programacion', texto: 'Programación' },
  { valor: '/agenda', texto: 'Agenda (actividades)' },
  { valor: '/areas', texto: 'Áreas' },
  { valor: '/noticias', texto: 'Noticias' },
  { valor: '/videos', texto: 'Videos' },
  { valor: '/nosotros', texto: 'Quiénes somos' },
  { valor: '/donar', texto: 'Donar' },
  { valor: '/contacto', texto: 'Contacto' },
];
const OTRA = '__otra__';

interface EnlaceWebCampoProps {
  id: string;
  valor: string;
  onChange: (enlace: string) => void;
  onBlur?: () => void;
}

// A dónde lleva un botón de la web: se elige de la lista (secciones, áreas, actividades, noticias y emisoras
// publicadas). Para algo que no está en la lista, «Otra dirección…» deja escribirla (p. ej. un enlace externo).
export const EnlaceWebCampo: React.FC<EnlaceWebCampoProps> = ({ id, valor, onChange, onBlur }) => {
  const areas = useQuery({ queryKey: ['gestion', 'enlaces', 'areas'], queryFn: () => luzApi.listAreas() });
  const actividades = useQuery({ queryKey: ['gestion', 'enlaces', 'actividades'], queryFn: () => luzApi.listActividades() });
  const noticias = useQuery({ queryKey: ['gestion', 'enlaces', 'noticias'], queryFn: () => luzApi.listNoticias() });
  const estaciones = useQuery({ queryKey: ['gestion', 'enlaces', 'estaciones'], queryFn: () => luzApi.listEstaciones() });

  const grupos = useMemo(
    () => [
      { titulo: 'Secciones', opciones: SECCIONES },
      { titulo: 'Áreas', opciones: (areas.data ?? []).map((a) => ({ valor: `/areas/${a.slug}`, texto: a.name })) },
      {
        titulo: 'Actividades publicadas',
        opciones: (actividades.data ?? []).filter((a) => a.status === 'publicada').map((a) => ({ valor: `/agenda/${a.slug}`, texto: a.title })),
      },
      {
        titulo: 'Noticias publicadas',
        opciones: (noticias.data ?? []).filter((n) => n.status === 'published').map((n) => ({ valor: `/noticias/${n.slug}`, texto: n.title })),
      },
      {
        titulo: 'Emisoras',
        opciones: (estaciones.data ?? []).filter((e) => e.status === 'active').map((e) => ({ valor: `/emisora/${e.slug}`, texto: e.name })),
      },
    ],
    [areas.data, actividades.data, noticias.data, estaciones.data],
  );

  const enLista = grupos.some((g) => g.opciones.some((o) => o.valor === valor));
  const cargando = areas.isLoading || actividades.isLoading || noticias.isLoading || estaciones.isLoading;
  // Un enlace guardado que no está en la lista se muestra como «Otra dirección»
  const [otra, setOtra] = useState(false);
  const mostrarOtra = otra || (!cargando && !enLista && valor !== '');

  return (
    <div className="space-y-2">
      <select
        id={id}
        value={mostrarOtra ? OTRA : valor}
        onChange={(e) => {
          if (e.target.value === OTRA) {
            setOtra(true);
            return;
          }
          setOtra(false);
          onChange(e.target.value);
        }}
        onBlur={onBlur}
        className="h-9 w-full px-3 rounded-xl border border-border bg-background text-xs"
      >
        {!enLista && !mostrarOtra && <option value={valor}>{cargando ? 'Cargando…' : 'Elige a dónde lleva'}</option>}
        {grupos.map((g) =>
          g.opciones.length ? (
            <optgroup key={g.titulo} label={g.titulo}>
              {g.opciones.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.texto}
                </option>
              ))}
            </optgroup>
          ) : null,
        )}
        <option value={OTRA}>Otra dirección…</option>
      </select>
      {mostrarOtra && (
        <Input
          aria-label="Otra dirección"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder="/ruta de la web o https://…"
          className="text-xs font-mono"
        />
      )}
    </div>
  );
};
