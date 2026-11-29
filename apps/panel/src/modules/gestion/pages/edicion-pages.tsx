import React from 'react';
import { useParams } from '@tanstack/react-router';
import { Card, CardContent } from '../../../shared/components/ui/card';
import { ModoEdicion } from '../../contenido/components/dialogo-contenido';
import { irA } from '../lib/navegar';
import { useEstaciones, useProgramas, useRadios } from '../hooks/use-gestion';
import { EmisoraFormPage } from '../../radio/pages/emisora-form-page';
import { EstacionDialog } from '../../radio/components/estacion-dialog';
import { ProgramaDialog } from '../../radio/components/programa-dialog';

// Radio sigue con páginas propias de edición; el contenido del sitio web se edita
// en modales grandes dentro de /sitio (ver las pestañas y el parámetro ?editar=).

const Pagina: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ModoEdicion.Provider value="pagina">
    <div className="space-y-6 pb-16">
      <div className="mx-auto w-full max-w-3xl">{children}</div>
    </div>
  </ModoEdicion.Provider>
);

const Cargando = () => <p className="p-4 text-xs text-muted-foreground">Cargando…</p>;

const NoEncontrado: React.FC<{ volver: string }> = ({ volver }) => (
  <Card className="mx-auto w-full max-w-3xl border-border">
    <CardContent className="p-6 text-xs space-y-3">
      <p>Este elemento ya no existe.</p>
      <button type="button" className="text-primary underline cursor-pointer" onClick={() => irA(volver)}>Volver a la lista</button>
    </CardContent>
  </Card>
);

// Las rutas de alta (/noticias/nueva, /videos/nuevo…) no traen parámetro: se tratan como 'nueva'
const useIdRuta = () => {
  const p = useParams({ strict: false }) as { id?: string; programaId?: string };
  return { id: p.id ?? 'nueva', programaId: p.programaId ?? 'nuevo' };
};

// Hace que un formulario se monte de nuevo al cambiar de registro (evita valores viejos)
const Entre = ({ children, clave }: { children: React.ReactNode; clave: string }) => <React.Fragment key={clave}>{children}</React.Fragment>;

export const RadioEdicionPage = () => {
  const { id = '' } = useIdRuta();
  const { data, isLoading } = useRadios();
  if (id !== 'nueva' && isLoading) return <Cargando />;
  const emisora = id === 'nueva' ? null : (data ?? []).find((e) => e.id === id) ?? null;
  if (id !== 'nueva' && !emisora) return <NoEncontrado volver="/emisoras" />;
  // Sin el contenedor Pagina: la emisora ocupa el mismo ancho que la lista de Emisoras.
  return (
    <Entre clave={id}>
      <EmisoraFormPage emisora={emisora} />
    </Entre>
  );
};

export const EstacionEdicionPage = () => {
  const { id = '' } = useIdRuta();
  const estaciones = useEstaciones();
  const radios = useRadios();
  if (id !== 'nueva' && estaciones.isLoading) return <Cargando />;
  const estacion = id === 'nueva' ? null : (estaciones.data ?? []).find((e) => e.id === id) ?? null;
  if (id !== 'nueva' && !estacion) return <NoEncontrado volver="/emisoras" />;
  const radioIdInicial = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('emisora') ?? undefined;
  return (
    <Pagina>
      <Entre clave={id}>
        <EstacionDialog estacion={estacion} emisoras={radios.data ?? []} radioIdInicial={radioIdInicial} onClose={() => irA('/emisoras')} />
      </Entre>
    </Pagina>
  );
};

export const ProgramaEdicionPage = () => {
  const { id = '', programaId = 'nuevo' } = useIdRuta();
  const { data, isLoading } = useProgramas(id);
  if (programaId !== 'nuevo' && isLoading) return <Cargando />;
  const programa = programaId === 'nuevo' ? null : (data ?? []).find((p) => p.id === programaId) ?? null;
  if (programaId !== 'nuevo' && !programa) return <NoEncontrado volver="/emisoras" />;
  return (
    <Pagina>
      <Entre clave={programaId}>
        <ProgramaDialog emisoraId={id} programa={programa} onClose={() => irA('/emisoras')} />
      </Entre>
    </Pagina>
  );
};
