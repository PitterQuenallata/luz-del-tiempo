import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, Download, Play, RefreshCw, ScrollText, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Badge } from '../../../shared/components/ui/badge';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { luzApi } from '../../../shared/api/luz-api';
import { Pestanas, pestanaDesdeHash, fijarPestanaEnHash, PestanaItem } from '../../../shared/components/ui/pestanas';
import { useEstaciones } from '../../gestion/hooks/use-gestion';
import { useSession } from '../../auth/hooks/use-session';
import { VersionesEmisor } from '../../radio/components/versiones-emisor';

const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-BO', { timeZone: 'America/La_Paz' }) : 'Nunca');
const megas = (bytes: number) => (bytes / 1024 / 1024).toFixed(bytes > 1024 * 1024 ? 1 : 2) + ' MB';

type Pestana = 'copias' | 'registros' | 'versiones';
const PESTANAS: PestanaItem<Pestana>[] = [
  { id: 'copias', label: 'Copias y tareas' },
  { id: 'registros', label: 'Registros de la radio' },
  { id: 'versiones', label: 'Versiones de las apps' },
];

export const SistemaPage: React.FC = () => {
  const [pestana, setPestana] = useState<Pestana>(() => pestanaDesdeHash(PESTANAS));
  const cambiar = (id: Pestana) => { setPestana(id); fijarPestanaEnHash(id); };
  const qc = useQueryClient();
  const [proceso, setProceso] = React.useState('sistema');
  const estaciones = useEstaciones();
  const registros = useQuery({ queryKey: ['sistema', 'registros', proceso], queryFn: () => luzApi.registrosRadio(proceso), refetchInterval: 10000 });
  const ajustes = useQuery({ queryKey: ['sistema', 'ajustes'], queryFn: () => luzApi.ajustesSistema() });
  const sesion = useSession();
  const puedePublicarEmisor = (sesion.data?.permisos ?? []).includes('servidores:configurar');
  const [form, setForm] = useState({ respaldoActivo: true, respaldoHora: '03:00', respaldoDiasRetencion: 14, muestrasDiasRetencion: 180, copiaExternaDestino: '', appVersionMinima: '1.0.0', appVersionUltima: '1.0.0', appUrlActualizacion: '', appMensajeActualizacion: '' });
  useEffect(() => { if (ajustes.data) setForm(ajustes.data.ajustes); }, [ajustes.data]);
  const guardarAjustes = useMutation({
    mutationFn: () => luzApi.guardarAjustesSistema(form),
    onSuccess: () => { pillToast.success('Ajustes guardados'); qc.invalidateQueries({ queryKey: ['sistema'] }); },
    onError: (e: unknown) => pillToast.error('No se pudieron guardar', e instanceof Error ? e.message : undefined),
  });
  const tareas = useQuery({ queryKey: ['sistema', 'tareas'], queryFn: () => luzApi.tareasSistema(), refetchInterval: 30000 });
  const respaldos = useQuery({ queryKey: ['sistema', 'respaldos'], queryFn: () => luzApi.respaldosSistema() });

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['sistema'] });
  };

  const ejecutarTarea = useMutation({
    mutationFn: (clave: string) => luzApi.ejecutarTareaSistema(clave),
    onSuccess: () => { pillToast.success('Tarea ejecutada'); refrescar(); },
    onError: () => pillToast.error('No se pudo ejecutar la tarea'),
  });

  const crearRespaldo = useMutation({
    mutationFn: () => luzApi.crearRespaldoSistema(),
    onSuccess: (r) => { pillToast.success('Copia creada', r.nombre); refrescar(); },
    onError: () => pillToast.error('No se pudo crear la copia', 'Revisa que pg_dump esté instalado en la API.'),
  });

  const borrarRespaldo = useMutation({
    mutationFn: (nombre: string) => luzApi.borrarRespaldoSistema(nombre),
    onSuccess: () => { pillToast.success('Copia borrada'); refrescar(); },
    onError: () => pillToast.error('No se pudo borrar la copia'),
  });

  const descargar = async (nombre: string) => {
    try {
      const blob = await luzApi.descargarRespaldoSistema(nombre);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      pillToast.error('No se pudo descargar la copia');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-muted-foreground">Administración / Sistema</p>
        <h1 className="text-2xl font-semibold">Sistema</h1>
        <p className="text-sm text-muted-foreground">Copias de seguridad, tareas de fondo y registros de la radio.</p>
      </div>

      <Pestanas valor={pestana} items={PESTANAS} alCambiar={cambiar} />

      {pestana === 'copias' && (
        <div className="space-y-6">
      <Card className="border-border">
        <CardHeader className="space-y-1">
          <CardTitle className="text-sm font-semibold">Ajustes de copias y limpieza</CardTitle>
          <CardDescription className="text-xs">Cuándo se hace la copia y cuánto tiempo se guarda. Se aplican sin reiniciar nada.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.respaldoActivo} onChange={(e) => setForm({ ...form, respaldoActivo: e.target.checked })} />
            Copia de seguridad automática cada día
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Hora de la copia (La Paz)</span>
              <input type="time" value={form.respaldoHora} onChange={(e) => setForm({ ...form, respaldoHora: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Guardar copias (días)</span>
              <input type="number" min={1} max={365} value={form.respaldoDiasRetencion} onChange={(e) => setForm({ ...form, respaldoDiasRetencion: Number(e.target.value) })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Guardar oyentes (días)</span>
              <input type="number" min={7} max={3650} value={form.muestrasDiasRetencion} onChange={(e) => setForm({ ...form, muestrasDiasRetencion: Number(e.target.value) })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground">Copia externa (opcional): destino donde se envía cada copia</span>
            <input type="text" value={form.copiaExternaDestino} placeholder="usuario@servidor:/ruta/ o vacío para apagarla" onChange={(e) => setForm({ ...form, copiaExternaDestino: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm" />
            <span className="block text-[11px] text-muted-foreground">Se envía con rsync por SSH (clave sin contraseña). Las copias viejas del destino no se borran solas.</span>
          </label>
          <div className="flex justify-end">
            <Button size="sm" className="text-xs" onClick={() => guardarAjustes.mutate()} disabled={guardarAjustes.isPending}>Guardar ajustes</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-border">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold">Tareas de fondo</CardTitle>
            <CardDescription className="text-xs">Corren solas en la API. Aquí ves cuándo se ejecutaron y si salieron bien.</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={refrescar} aria-label="Actualizar"><RefreshCw className="h-3.5 w-3.5" /></Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {(tareas.data?.tareas ?? []).map((t, i) => (
            <div key={i} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t.nombre}</p>
                <p className="text-xs text-muted-foreground">{t.detalle} · Última: {fecha(t.ultimaEjecucion)}</p>
                {t.ultimoResultado === 'error' && <p className="text-xs text-red-500">Último intento falló</p>}
              </div>
              <div className="flex items-center gap-2">
                {t.ultimoResultado && <Badge variant={t.ultimoResultado === 'ok' ? 'success' : 'warning'} className="text-[10px]">{t.ultimoResultado === 'ok' ? 'Correcta' : 'Error'}</Badge>}
                <Button variant="outline" size="sm" className="text-xs" onClick={() => ejecutarTarea.mutate(t.clave)} disabled={ejecutarTarea.isPending}>
                  <Play className="h-3.5 w-3.5" /> Ejecutar ahora
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-border">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2"><DatabaseBackup className="h-4 w-4" /> Copias de seguridad</CardTitle>
            <CardDescription className="text-xs">Base de datos, configuración de la radio y fotos (sin audios ni instaladores). Se guardan 14 días. Descárgalas para tenerlas en tu PC.</CardDescription>
          </div>
          <Button size="sm" className="text-xs" onClick={() => crearRespaldo.mutate()} disabled={crearRespaldo.isPending}>
            {crearRespaldo.isPending ? 'Creando…' : 'Crear copia ahora'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {(respaldos.data?.respaldos ?? []).length === 0 && <p className="text-sm text-muted-foreground">Todavía no hay copias.</p>}
          {(respaldos.data?.respaldos ?? []).map((r) => (
            <div key={r.nombre} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs">{r.nombre}</p>
                <p className="text-xs text-muted-foreground">{fecha(r.creado)} · {megas(r.bytes)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="text-xs" onClick={() => descargar(r.nombre)}><Download className="h-3.5 w-3.5" /> Descargar</Button>
                <Button variant="ghost" size="sm" aria-label="Borrar copia" onClick={() => borrarRespaldo.mutate(r.nombre)}><Trash2 className="h-3.5 w-3.5 text-red-400" /></Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
        </div>
      )}

      {pestana === 'versiones' && (
        <div className="space-y-6">
          <Card className="border-border">
            <CardHeader className="space-y-1">
              <CardTitle className="text-sm font-semibold">App de Android (La Luz del Tiempo)</CardTitle>
              <CardDescription className="text-xs">La app compara su versión al abrirse. Por debajo de la mínima obliga a actualizar; entre la mínima y la última, avisa.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3 rounded-xl border border-border p-3">
            <div>
              <p className="text-sm font-medium">Actualizaciones de la app</p>
              <p className="text-[11px] text-muted-foreground">Si la versión instalada es menor que la mínima, la app obliga a actualizar. Entre la mínima y la última, avisa pero deja seguir.</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Versión mínima (obligatoria por debajo)</span>
                <input type="text" value={form.appVersionMinima} placeholder="1.0.0" onChange={(e) => setForm({ ...form, appVersionMinima: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Última versión publicada</span>
                <input type="text" value={form.appVersionUltima} placeholder="1.0.0" onChange={(e) => setForm({ ...form, appVersionUltima: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-muted-foreground">Enlace para actualizar (Google Play)</span>
              <input type="url" value={form.appUrlActualizacion} placeholder="https://play.google.com/store/apps/details?id=org.laluzdeltiempo.app" onChange={(e) => setForm({ ...form, appUrlActualizacion: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-muted-foreground">Mensaje para la app (opcional)</span>
              <input type="text" maxLength={300} value={form.appMensajeActualizacion} onChange={(e) => setForm({ ...form, appMensajeActualizacion: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </label>
          </div>
              <div className="flex justify-end">
                <Button size="sm" className="text-xs" onClick={() => guardarAjustes.mutate()} disabled={guardarAjustes.isPending}>Guardar versiones</Button>
              </div>
            </CardContent>
          </Card>

          <VersionesEmisor puedePublicar={puedePublicarEmisor} />
        </div>
      )}

      {pestana === 'registros' && (
        <div className="space-y-6">
      <Card className="border-border">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2"><ScrollText className="h-4 w-4" /> Registros de la radio</CardTitle>
            <CardDescription className="text-xs">Lo que escriben Liquidsoap, Icecast y supervisord. Se actualiza solo cada 10 segundos.</CardDescription>
          </div>
          <select value={proceso} onChange={(e) => setProceso(e.target.value)} className="h-9 px-3 rounded-xl border border-border bg-background text-xs" aria-label="Proceso">
            <option value="sistema">Sistema (supervisord)</option>
            {(estaciones.data ?? []).map((e) => <option key={e.id} value={e.slug}>{e.name} ({e.slug})</option>)}
          </select>
        </CardHeader>
        <CardContent className="space-y-3">
          {registros.isError && <p className="text-sm text-muted-foreground">La radio no responde: no se pueden leer los registros.</p>}
          {(registros.data?.registros ?? []).map((r) => (
            <div key={r.archivo}>
              <p className="mb-1 font-mono text-[11px] text-muted-foreground">{r.archivo}.log</p>
              <pre className="max-h-72 overflow-auto rounded-xl bg-secondary/40 p-3 text-[11px] leading-relaxed">{r.lineas.length ? r.lineas.join('\n') : '(sin líneas todavía)'}</pre>
            </div>
          ))}
        </CardContent>
      </Card>
        </div>
      )}
    </div>
  );
};
