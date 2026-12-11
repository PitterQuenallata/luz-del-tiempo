import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { DONACION_METODOS, donacionMetodoSchema, necesidadSchema } from '@luz/shared';
import type { DonacionMetodoInput } from '@luz/shared';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Switch } from '../../../shared/components/ui/switch';
import { ApiMetodoDonacion, ApiNecesidad, luzApi } from '../../../shared/api/luz-api';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { useDonaciones } from '../../gestion/hooks/use-gestion';
import { EtiquetaCampo, claseTextarea } from '../../contenido/components/dialogo-contenido';
import { ImagenCampo } from '../../contenido/components/imagen-campo';

const ETIQUETA_METODO: Record<(typeof DONACION_METODOS)[number], string> = {
  qr: 'QR interbancario',
  bank: 'Transferencia o depósito',
  paypal: 'PayPal',
  remittance: 'Remesa (Western Union, MoneyGram)',
};

interface FilaMetodo { activo: boolean; title: string; detail: string; lines: string; imageUrl: string | null }

const filaDe = (id: (typeof DONACION_METODOS)[number], m?: ApiMetodoDonacion): FilaMetodo => ({
  activo: Boolean(m),
  title: m?.title ?? ETIQUETA_METODO[id],
  detail: m?.detail ?? '',
  lines: (m?.lines ?? []).join('\n'),
  imageUrl: m?.imageUrl ?? null,
});

// Pestaña Donativo de /sitio: cada forma de donar en su tarjeta, y las necesidades del ministerio.
// Los pagos registrados se llevan aparte, en Administración → Pagos.
export const DonativoTab: React.FC = () => {
  const { data, isLoading, error } = useDonaciones();
  const qc = useQueryClient();
  const [metodos, setMetodos] = useState<Record<string, FilaMetodo>>({});
  const [guardando, setGuardando] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const guardados = new Map<string, ApiMetodoDonacion>(data.metodos.map((m) => [m.id, m]));
    setMetodos(Object.fromEntries(DONACION_METODOS.map((id) => [id, filaDe(id, guardados.get(id))])));
  }, [data]);

  const guardarMetodo = async (id: (typeof DONACION_METODOS)[number]) => {
    const f = metodos[id];
    if (!f) return;
    // La API guarda el conjunto completo: se manda lo que está activo tal como está en pantalla
    const lista: DonacionMetodoInput[] = DONACION_METODOS.filter((x) => metodos[x]?.activo).map((x) => ({
      id: x,
      title: metodos[x].title.trim(),
      detail: metodos[x].detail.trim(),
      lines: metodos[x].lines.split('\n').map((l) => l.trim()).filter(Boolean),
      imageUrl: metodos[x].imageUrl,
    }));
    for (const m of lista) {
      const r = donacionMetodoSchema.safeParse(m);
      if (!r.success) return pillToast.error(`${ETIQUETA_METODO[m.id]}: ${r.error.issues[0]?.message ?? 'revisa los datos'}`);
    }
    setGuardando(id);
    try {
      await luzApi.setMetodosDonacion(lista);
      await qc.invalidateQueries({ queryKey: ['gestion'] });
      pillToast.success(f.activo ? `${ETIQUETA_METODO[id]} guardado` : `${ETIQUETA_METODO[id]} ocultado`);
    } catch (err) {
      pillToast.error('No se pudo guardar', err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setGuardando(null);
    }
  };

  if (error) return <p className="p-4 text-xs text-red-400">No se pudieron cargar las donaciones. Puede que tu usuario no tenga el permiso «Donaciones».</p>;
  if (isLoading) return <p className="p-4 text-xs text-muted-foreground">Cargando…</p>;

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        Lo que se ve en la página Donar de la web. Activa solo las formas que el ministerio ya puede recibir.
        Los pagos que llegan se anotan en Administración → Pagos.
      </p>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {DONACION_METODOS.map((id) => {
          const f = metodos[id];
          if (!f) return null;
          const set = (patch: Partial<FilaMetodo>) => setMetodos((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
          return (
            <Card key={id} className="border-border">
              <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
                <CardTitle className="text-sm font-semibold">{ETIQUETA_METODO[id]}</CardTitle>
                <div className="flex items-center gap-2">
                  <EtiquetaCampo htmlFor={`metodo-${id}`}>Mostrar</EtiquetaCampo>
                  <Switch id={`metodo-${id}`} checked={f.activo} onCheckedChange={(v) => set({ activo: v })} />
                </div>
              </CardHeader>
              {f.activo && (
                <CardContent className="space-y-3 text-xs">
                  {id === 'qr' ? (
                    <div className="grid items-start gap-4 sm:grid-cols-[180px_1fr]">
                      <ImagenCampo
                        etiqueta="Imagen del QR" carpeta="donativos"
                        valor={f.imageUrl}
                        onChange={(url) => set({ imageUrl: url })}
                        ratio={1}
                        etiquetaRatio="1:1"
                        maxAncho={800}
                        editarAlSubir
                        recomendacion="El QR del banco o la billetera que la gente escanea en la web."
                      />
                      <div className="space-y-3">
                        <div>
                          <EtiquetaCampo htmlFor={`metodo-titulo-${id}`}>Título</EtiquetaCampo>
                          <Input id={`metodo-titulo-${id}`} value={f.title} onChange={(e) => set({ title: e.target.value })} className="text-xs" />
                        </div>
                        <div>
                          <EtiquetaCampo htmlFor={`metodo-detalle-${id}`}>Detalle</EtiquetaCampo>
                          <Input id={`metodo-detalle-${id}`} value={f.detail} onChange={(e) => set({ detail: e.target.value })} className="text-xs" />
                        </div>
                        <div>
                          <EtiquetaCampo htmlFor={`metodo-lineas-${id}`}>Datos (una línea por dato)</EtiquetaCampo>
                          <textarea id={`metodo-lineas-${id}`} rows={3} value={f.lines} onChange={(e) => set({ lines: e.target.value })} className={claseTextarea} />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <EtiquetaCampo htmlFor={`metodo-titulo-${id}`}>Título</EtiquetaCampo>
                          <Input id={`metodo-titulo-${id}`} value={f.title} onChange={(e) => set({ title: e.target.value })} className="text-xs" />
                        </div>
                        <div>
                          <EtiquetaCampo htmlFor={`metodo-detalle-${id}`}>Detalle</EtiquetaCampo>
                          <Input id={`metodo-detalle-${id}`} value={f.detail} onChange={(e) => set({ detail: e.target.value })} className="text-xs" />
                        </div>
                      </div>
                      <div>
                        <EtiquetaCampo htmlFor={`metodo-lineas-${id}`}>Datos (una línea por dato)</EtiquetaCampo>
                        <textarea id={`metodo-lineas-${id}`} rows={3} value={f.lines} onChange={(e) => set({ lines: e.target.value })} className={claseTextarea} />
                      </div>
                    </>
                  )}
                  <div className="flex justify-end">
                    <Button type="button" size="sm" className="text-xs" disabled={guardando === id} onClick={() => guardarMetodo(id)}>
                      {guardando === id ? 'Guardando…' : 'Guardar'}
                    </Button>
                  </div>
                </CardContent>
              )}
              {!f.activo && (
                <CardContent className="text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-muted-foreground">No se muestra en la web.</p>
                    <Button type="button" variant="outline" size="sm" className="text-xs" disabled={guardando === id} onClick={() => guardarMetodo(id)}>
                      {guardando === id ? 'Guardando…' : 'Guardar'}
                    </Button>
                  </div>
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>

      <NecesidadesCard necesidadesIniciales={data?.necesidades ?? []} />
    </div>
  );
};

// Necesidades del ministerio («los motivos»): lo que se pide a la comunidad, en texto.
const NecesidadesCard: React.FC<{ necesidadesIniciales: ApiNecesidad[] }> = ({ necesidadesIniciales }) => {
  const qc = useQueryClient();
  const [necesidades, setNecesidades] = useState<ApiNecesidad[]>(necesidadesIniciales);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => setNecesidades(necesidadesIniciales), [necesidadesIniciales]);

  const guardar = async () => {
    for (const n of necesidades) {
      const r = necesidadSchema.safeParse(n);
      if (!r.success) return pillToast.error(r.error.issues[0]?.message ?? 'Revisa las necesidades.');
    }
    setGuardando(true);
    try {
      await luzApi.setNecesidades(necesidades.map((n) => ({ title: n.title.trim(), detail: n.detail.trim() })));
      await qc.invalidateQueries({ queryKey: ['gestion'] });
      pillToast.success('Necesidades guardadas');
    } catch (err) {
      pillToast.error('No se pudieron guardar', err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Card className="border-border">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-sm font-semibold">Necesidades del ministerio (los motivos)</CardTitle>
          <CardDescription className="text-xs">Lo que se pide a la comunidad, en texto.</CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" className="text-xs" onClick={() => setNecesidades((n) => [...n, { title: '', detail: '' }])}>
          <Plus className="h-3.5 w-3.5 mr-1" />
          Agregar
        </Button>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {necesidades.length === 0 && <p className="text-muted-foreground">Todavía no hay necesidades.</p>}
        {necesidades.map((n, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-start">
            <Input aria-label="Título de la necesidad" value={n.title} onChange={(e) => setNecesidades((prev) => prev.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder="Equipo de sonido" className="text-xs" />
            <Input aria-label="Detalle de la necesidad" value={n.detail} onChange={(e) => setNecesidades((prev) => prev.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)))} placeholder="Para la radio y los cultos" className="text-xs" />
            <Button type="button" variant="ghost" size="sm" aria-label="Quitar necesidad" onClick={() => setNecesidades((prev) => prev.filter((_, j) => j !== i))}>
              <Trash2 className="h-3.5 w-3.5 text-red-400" />
            </Button>
          </div>
        ))}
        <div className="flex justify-end">
          <Button type="button" size="sm" className="text-xs" disabled={guardando} onClick={guardar}>
            {guardando ? 'Guardando…' : 'Guardar necesidades'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
