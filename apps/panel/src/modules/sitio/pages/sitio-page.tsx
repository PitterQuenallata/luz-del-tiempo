import React from 'react';
import { useLocation } from '@tanstack/react-router';
import { cn } from '../../../shared/lib/utils';
import { irA } from '../../gestion/lib/navegar';
import { HeroTab } from '../../contenido/components/hero-tab';
import { AreasTab } from '../../contenido/components/areas-tab';
import { PersonasTab } from '../../contenido/components/personas-tab';
import { NoticiasPage } from '../../noticias/pages/noticias-page';
import { ActividadesPage } from '../../actividades/pages/actividades-page';
import { VideosPage } from '../../videos/pages/videos-page';
import { EnVivoPage } from '../../en-vivo/pages/en-vivo-page';
import { DatosMinisterioPage } from './datos-ministerio-page';

type Pestana = 'portada' | 'areas' | 'personas' | 'noticias' | 'agenda' | 'videos' | 'en-vivo' | 'datos';

const PESTANAS: { id: Pestana; label: string }[] = [
  { id: 'portada', label: 'Portada' },
  { id: 'areas', label: 'Áreas' },
  { id: 'personas', label: 'Personas' },
  { id: 'noticias', label: 'Noticias' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'videos', label: 'Videos' },
  { id: 'en-vivo', label: 'En vivo' },
  { id: 'datos', label: 'Datos del ministerio' },
];

const pestanaDesdeHash = (searchStr: string): Pestana => {
  const tab = new URLSearchParams(searchStr).get('tab') ?? 'portada';
  return PESTANAS.some((p) => p.id === tab) ? (tab as Pestana) : 'portada';
};

// Todo lo que se ve en la web pública, en una sola página con pestañas (#/sitio?tab=agenda).
export const SitioPage: React.FC = () => {
  const location = useLocation();
  const pestana = pestanaDesdeHash(location.searchStr ?? '');

  const cambiar = (p: Pestana) => {
    irA(p === 'portada' ? '/sitio' : `/sitio?tab=${p}`);
  };

  return (
    <div className="space-y-8 pb-16">
      <div>
        <p className="text-xs text-muted-foreground font-mono mb-1.5">Principal / Sitio web</p>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">Sitio web</h1>
        <p className="text-sm text-muted-foreground mt-1">Todo lo que se ve en la página pública, sin programar.</p>
      </div>

      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-secondary/50 border border-border flex-wrap">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => cambiar(p.id)}
            className={cn(
              'px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors',
              pestana === p.id ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {pestana === 'portada' && <HeroTab />}
      {pestana === 'areas' && <AreasTab />}
      {pestana === 'personas' && <PersonasTab />}
      {pestana === 'noticias' && <NoticiasPage />}
      {pestana === 'agenda' && <ActividadesPage />}
      {pestana === 'videos' && <VideosPage />}
      {pestana === 'en-vivo' && <EnVivoPage />}
      {pestana === 'datos' && <DatosMinisterioPage />}
    </div>
  );
};
