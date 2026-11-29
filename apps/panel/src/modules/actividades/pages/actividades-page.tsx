import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { AGENDA_TIPO_ETIQUETA } from '@luz/shared';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { confirmar } from '../../../shared/lib/confirm';
import { ApiActividadResumen, luzApi } from '../../../shared/api/luz-api';
import { useAreas } from '../../contenido/hooks/use-contenido';
import { useActividades, useMutacionGestion } from '../../gestion/hooks/use-gestion';
import { fechaLegible } from '../../gestion/lib/fechas';
import { CalendarioActividades } from '../components/calendario-actividades';
import { ActividadEditorPage } from './actividad-editor-page';
import { cn } from '../../../shared/lib/utils';
import { irA, useParamHash } from '../../gestion/lib/navegar';
import { urlMedia } from '../../../shared/api/luz-api';

const ESTADO_ETIQUETA: Record<ApiActividadResumen['status'], string> = { borrador: 'Borrador', publicada: 'Publicada', cancelada: 'Cancelada' };

// Agenda: campañas, escuelas, talleres, cursos y eventos, con sus fechas, inscritos y estado.
export const ActividadesPage: React.FC = () => {
  const { data, isLoading, error } = useActividades();
  const [vista, setVista] = useState<'lista' | 'calendario'>('lista');
  const areas = useAreas();
  const eliminar = useMutacionGestion((id: string) => luzApi.deleteActividad(id), 'Actividad eliminada', 'No se pudo eliminar la actividad');
  // ?editar=nueva|id abre el editor en modal grande
  const editar = useParamHash('editar');
  const cerrar = () => irA('/sitio?tab=agenda');

  const nombreArea = useMemo(() => new Map((areas.data ?? []).map((a) => [a.id, a.name])), [areas.data]);
  const actividades = data ?? [];

  const borrar = async (a: ApiActividadResumen) => {
    const ok = await confirmar({ title: `¿Eliminar la actividad "${a.title}"?`, type: 'danger', confirmText: 'Eliminar' });
    if (ok) eliminar.mutate(a.id);
  };

  // Cuerpo de la pestaña Agenda de /sitio.
  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-secondary/50 border border-border">
        {([['lista', 'Lista'], ['calendario', 'Calendario']] as const).map(([id, texto]) => (
          <button key={id} type="button" onClick={() => setVista(id)} className={cn('px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors', vista === id ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground hover:text-foreground')}>
            {texto}
          </button>
        ))}
      </div>

      {vista === 'calendario' && <CalendarioActividades />}

      {vista === 'lista' && (
      <Card className="border-border">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold">Todas las actividades</CardTitle>
            <CardDescription className="text-xs">Por fecha de inicio. Las que no están publicadas no se ven en la web ni en la app.</CardDescription>
          </div>
          <Button type="button" size="sm" className="text-xs" onClick={() => irA('/sitio?tab=agenda&editar=nueva')}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Nueva actividad
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {error ? (
            <p className="p-4 text-xs text-red-400">No se pudieron cargar las actividades.</p>
          ) : isLoading ? (
            <p className="p-4 text-xs text-muted-foreground">Cargando…</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y border-border/60 bg-secondary/30 text-left">
                  <th className="px-4 py-2.5 font-medium">Imagen</th>
                  <th className="px-4 py-2.5 font-medium">Actividad</th>
                  <th className="px-4 py-2.5 font-medium">Tipo</th>
                  <th className="px-4 py-2.5 font-medium">Primera fecha</th>
                  <th className="px-4 py-2.5 font-medium">Áreas</th>
                  <th className="px-4 py-2.5 font-medium">Inscritos</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                  <th className="px-4 py-2.5 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {actividades.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">Todavía no hay actividades.</td></tr>
                )}
                {actividades.map((a) => (
                  <tr key={a.id} onClick={() => irA(`/sitio?tab=agenda&editar=${a.id}`)} className="border-b border-border/40 cursor-pointer transition-colors hover:bg-muted/40">
                    <td className="px-4 py-2.5">{a.coverUrl ? (
                      <img src={urlMedia(a.coverUrl)} alt="" className="h-16 w-12 rounded-md object-cover border border-border" />
                    ) : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold">{a.title}</p>
                      <p className="font-mono text-muted-foreground">/agenda/{a.slug}</p>
                    </td>
                    <td className="px-4 py-2.5">{AGENDA_TIPO_ETIQUETA[a.kind as keyof typeof AGENDA_TIPO_ETIQUETA] ?? a.kind}</td>
                    <td className="px-4 py-2.5">{a.primeraFecha ? fechaLegible(a.primeraFecha) : '—'}{a.sesiones > 1 ? ` · ${a.sesiones} sesiones` : ''}</td>
                    <td className="px-4 py-2.5">{a.areaIds.map((id) => nombreArea.get(id)).filter(Boolean).join(', ') || '—'}</td>
                    <td className="px-4 py-2.5">{a.inscritos}</td>
                    <td className="px-4 py-2.5">{ESTADO_ETIQUETA[a.status]}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        <Button type="button" variant="ghost" size="sm" aria-label="Editar" onClick={(e) => { e.stopPropagation(); irA(`/sitio?tab=agenda&editar=${a.id}`); }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" variant="ghost" size="sm" aria-label="Eliminar" onClick={(e) => { e.stopPropagation(); borrar(a); }}>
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
      </Card>
      )}

      {editar && <ActividadEditorPage id={editar === 'nueva' ? null : editar} onClose={cerrar} />}
    </div>
  );
};
