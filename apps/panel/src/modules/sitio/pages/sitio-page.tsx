import React from 'react';
import { useLocation } from '@tanstack/react-router';
import { ExternalLink } from 'lucide-react';
import { cn } from '../../../shared/lib/utils';
import { irA } from '../../gestion/lib/navegar';
import { Migajas } from '../../../shared/components/layout/migajas';
import { WEB_URL } from '../../../shared/lib/web-url';
import { HeroTab } from '../../contenido/components/hero-tab';
import { AreasTab } from '../../contenido/components/areas-tab';
import { PersonasTab } from '../../contenido/components/personas-tab';
import { NoticiasPage } from '../../noticias/pages/noticias-page';
import { ActividadesPage } from '../../actividades/pages/actividades-page';
import { VideosPage } from '../../videos/pages/videos-page';
import { EnVivoPage } from '../../en-vivo/pages/en-vivo-page';
import { DonativoTab } from '../../donaciones/components/donativo-tab';
import { DatosMinisterioPage } from './datos-ministerio-page';

type Pestana = 'portada' | 'areas' | 'personas' | 'noticias' | 'agenda' | 'videos' | 'en-vivo' | 'donativo' | 'datos';

const PESTANAS: { id: Pestana; label: string }[] = [
  { id: 'portada', label: 'Portada' },
  { id: 'areas', label: 'Áreas' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'videos', label: 'Videos' },
  { id: 'noticias', label: 'Noticias' },
  { id: 'personas', label: 'Quiénes somos' },
  { id: 'donativo', label: 'Donativo' },
  { id: 'en-vivo', label: 'En vivo' },
  { id: 'datos', label: 'Contacto y pie' },
];

const pestanaDesdeHash = (searchStr: string): Pestana => {
  const tab = new URLSearchParams(searchStr).get('tab') ?? 'portada';
  return PESTANAS.some((p) => p.id === tab) ? (tab as Pestana) : 'portada';
};

// Dónde se ve cada pestaña en la web pública (para el botón «Ver en la web»)
const WEB_RUTA: Record<Pestana, string> = {
  portada: '/',
  areas: '/areas',
  personas: '/nosotros',
  noticias: '/noticias',
  agenda: '/agenda',
  videos: '/videos',
  'en-vivo': '/',
  donativo: '/donar',
  datos: '/contacto',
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Migajas items={[{ label: 'Principal', to: '/dashboard' }, { label: 'Sitio web' }]} />
          <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">Sitio web</h1>
          <p className="text-sm text-muted-foreground mt-1">Todo lo que se ve en la página pública, sin programar.</p>
        </div>
        <a
          href={`${WEB_URL}${WEB_RUTA[pestana]}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-xs font-medium hover:bg-muted/60 transition-colors"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Ver en la web
        </a>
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
      {pestana === 'donativo' && <DonativoTab />}
      {pestana === 'datos' && <DatosMinisterioPage />}
    </div>
  );
};
