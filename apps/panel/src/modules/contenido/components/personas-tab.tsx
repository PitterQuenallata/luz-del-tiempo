import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { confirmar } from '../../../shared/lib/confirm';
import { ApiPersona, luzApi } from '../../../shared/api/luz-api';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { useEliminarPersona, usePersonas } from '../hooks/use-contenido';
import { irA, useParamHash } from '../../gestion/lib/navegar';
import { PersonaDialog } from './persona-dialog';
import { EtiquetaCampo, claseTextarea, ErrorCampo } from './dialogo-contenido';
import { urlMedia } from '../../../shared/api/luz-api';

// Pestaña Quiénes somos: la misión e historia de la página /nosotros y las personas del equipo.
export const PersonasTab: React.FC = () => {
  const { data, isLoading, error } = usePersonas();
  const eliminar = useEliminarPersona();
  const editar = useParamHash('editar');
  const cerrar = () => irA('/sitio?tab=personas');

  const personas = data ?? [];
  const siguiente = personas.length ? Math.max(...personas.map((p) => p.sortOrder)) + 1 : 0;
  const editando = editar === 'nueva' ? null : personas.find((p) => p.id === editar) ?? undefined;

  const borrar = async (p: ApiPersona) => {
    const ok = await confirmar({ title: `¿Eliminar a ${p.name}?`, type: 'danger', confirmText: 'Eliminar' });
    if (ok) eliminar.mutate(p.id);
  };

  return (
    <div className="space-y-6">
      <QuienesSomosCard />

      <Card className="border-border">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-sm font-semibold">El equipo</CardTitle>
          <CardDescription className="text-xs">Predicadores, autores y locutores que salen en la página Quiénes somos.</CardDescription>
        </div>
        <Button type="button" size="sm" className="text-xs" onClick={() => irA('/sitio?tab=personas&editar=nueva')}>
          <Plus className="h-3.5 w-3.5 mr-1.5" />
          Nueva persona
        </Button>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {error ? (
          <p className="p-4 text-xs text-red-400">No se pudieron cargar las personas.</p>
        ) : isLoading ? (
          <p className="p-4 text-xs text-muted-foreground">Cargando…</p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-y border-border/60 bg-secondary/30 text-left">
                <th className="px-4 py-2.5 font-medium">Persona</th>
                <th className="px-4 py-2.5 font-medium">Cargo</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
                <th className="px-4 py-2.5 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {personas.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">Todavía no hay personas.</td></tr>
              )}
              {personas.map((p) => (
                <tr key={p.id} onClick={() => irA(`/sitio?tab=personas&editar=${p.id}`)} className="border-b border-border/40 cursor-pointer transition-colors hover:bg-muted/40">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      {p.photoUrl ? (
                        <img src={urlMedia(p.photoUrl)} alt="" className="h-9 w-9 rounded-full object-cover border border-border" />
                      ) : (
                        <div className="h-9 w-9 rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold">{p.name.charAt(0)}</div>
                      )}
                      <span className="font-semibold">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">{p.roleTitle}</td>
                  <td className="px-4 py-2.5">{p.isPublished ? 'Publicada' : 'Oculta'}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      <Button type="button" variant="ghost" size="sm" aria-label="Editar" onClick={() => irA(`/sitio?tab=personas&editar=${p.id}`)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-label="Eliminar" onClick={(e) => { e.stopPropagation(); borrar(p); }}>
                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>

      {editar && editando !== undefined && (
        <PersonaDialog persona={editando} siguienteOrden={siguiente} onClose={cerrar} />
      )}
      </Card>
    </div>
  );
};

// Misión (frase grande) e historia (párrafos) de la página Quiénes somos.
// Se guardan en el mismo ajuste que «Contacto y pie»; aquí solo se tocan estos dos campos.
const QuienesSomosCard: React.FC = () => {
  const qc = useQueryClient();
  const consulta = useQuery({ queryKey: ['gestion', 'sitio'], queryFn: () => luzApi.getSitio() });
  const [mision, setMision] = useState('');
  const [historia, setHistoria] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!consulta.data) return;
    setMision(consulta.data.datos.mission ?? '');
    setHistoria((consulta.data.datos.history ?? []).join('\n\n'));
  }, [consulta.data]);

  const guardar = async () => {
    if (!consulta.data) return;
    setGuardando(true);
    try {
      await luzApi.setSitio({
        ...consulta.data.datos,
        mission: mision.trim(),
        history: historia.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
      });
      await qc.invalidateQueries({ queryKey: ['gestion', 'sitio'] });
      pillToast.success('Página Quiénes somos guardada');
    } catch (err) {
      pillToast.error('No se pudo guardar', err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Card className="border-border">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">La página Quiénes somos</CardTitle>
        <CardDescription className="text-xs">La frase grande que abre la página y su historia. El equipo se edita abajo.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        {consulta.isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : consulta.error ? (
          <p className="text-red-400">No se pudo cargar.</p>
        ) : (
          <>
            <div>
              <EtiquetaCampo htmlFor="qs-mision">Misión (la frase grande)</EtiquetaCampo>
              <textarea id="qs-mision" rows={2} value={mision} onChange={(e) => setMision(e.target.value)} maxLength={200} className={claseTextarea} placeholder="Llevar esperanza, salud y la Palabra de Dios a cada hogar…" />
            </div>
            <div>
              <EtiquetaCampo htmlFor="qs-historia">Historia (un párrafo por bloque, separados por una línea vacía)</EtiquetaCampo>
              <textarea id="qs-historia" rows={6} value={historia} onChange={(e) => setHistoria(e.target.value)} className={claseTextarea} placeholder="Empezamos como una radio pequeña…" />
            </div>
            <ErrorCampo texto={null} />
            <div className="flex justify-end">
              <Button type="button" size="sm" className="text-xs" disabled={guardando} onClick={guardar}>
                {guardando ? 'Guardando…' : 'Guardar misión e historia'}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};
