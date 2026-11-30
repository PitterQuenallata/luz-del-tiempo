import React, { useState } from 'react';
import { Migajas } from '../../../shared/components/layout/migajas';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Cpu, Headphones, Mic, Radio, RefreshCw, Server, Settings2, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Badge } from '../../../shared/components/ui/badge';
import { ApiEmisora, ApiEspacio, ApiTransmision, luzApi } from '../../../shared/api/luz-api';
import { cn } from '../../../shared/lib/utils';
import { useSession } from '../../auth/hooks/use-session';
import { useEstaciones, useMutacionGestion } from '../../gestion/hooks/use-gestion';
import { irA } from '../../gestion/lib/navegar';
import { useEnVivoEmisor, useServicioRadio, useTransmision } from '../hooks/use-radio';
import { TransmisionDialog } from '../components/transmision-dialog';
import { EnVivoEmisor } from '../components/en-vivo-emisor';
import { ReporteTransmisiones } from '../components/reporte-transmisiones';
import { Switch } from '../../../shared/components/ui/switch';
import { confirmar } from '../../../shared/lib/confirm';
import { EstacionControles, EstadoVivo, estadoEstacion } from '../components/estacion-controles';

// Servidor de radio (#/servidor-radio). Ordenado por importancia:
// 1) ¿Funciona la radio? (estado general y cifras) · 2) Estaciones y locutores en vivo · 3) Reporte del mes
// 4) Lo del superadmin (espacio en disco y datos del servidor), aparte y al final.
export const ServidorRadioPage: React.FC = () => {
  const sesion = useSession();
  const emisoras = useEstaciones();
  const servicio = useServicioRadio();
  const enVivo = useEnVivoEmisor();
  const avanzado = (sesion.data?.permisos ?? []).includes('servidores:configurar');
  const lista = emisoras.data ?? [];
  const radioEncendida = servicio.data?.encendida ?? true;

  return (
    <div className="space-y-8 pb-16">
      <div>
        <Migajas items={[{ label: 'Radio', to: '/emisoras' }, { label: 'Servidor de radio' }]} />
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">Servidor de radio</h1>
        <p className="text-sm text-muted-foreground mt-1">Si la radio está funcionando, qué estaciones suenan y quién transmite en vivo.</p>
      </div>

      <EstadoGeneral emisoras={lista} servicio={servicio} locutores={enVivo.data?.ahora.length ?? 0} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="space-y-3" aria-labelledby="titulo-estaciones">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 id="titulo-estaciones" className="font-heading text-base font-semibold">Estaciones</h2>
              <p className="text-xs text-muted-foreground">Encender, escuchar, enlace para oyentes y datos para el locutor.</p>
            </div>
            <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={() => irA('/emisoras')}>
              Emisoras y estaciones <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
          {emisoras.isLoading && <p className="text-xs text-muted-foreground">Cargando estaciones…</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            {lista.map((e) => <FichaEstacion key={e.id} emisora={e} radioEncendida={radioEncendida} />)}
          </div>
        </section>

        <aside className="space-y-6">
          <EnVivoEmisor />
        </aside>
      </div>

      <ReporteTransmisiones />

      {avanzado && (
        <section className="space-y-3" aria-labelledby="titulo-avanzado">
          <div className="flex items-center gap-2 border-t border-border pt-6">
            <ShieldCheck className="h-4 w-4 text-amber-500" />
            <h2 id="titulo-avanzado" className="font-heading text-base font-semibold">Solo superadmin</h2>
            <span className="text-xs text-muted-foreground">Disco y datos técnicos del servidor.</span>
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <EspacioEmisoras />
            <AjustesServidor />
          </div>
        </section>
      )}
    </div>
  );
};

// ---------- 1. Estado general ----------

type Salud = 'ok' | 'aviso' | 'falla';
const TONO: Record<Salud, { punto: string; texto: string; fondo: string }> = {
  ok: { punto: 'bg-emerald-500', texto: 'text-emerald-600 dark:text-emerald-400', fondo: 'from-emerald-500/10' },
  aviso: { punto: 'bg-amber-500', texto: 'text-amber-600 dark:text-amber-400', fondo: 'from-amber-500/10' },
  falla: { punto: 'bg-red-500', texto: 'text-red-600 dark:text-red-400', fondo: 'from-red-500/10' },
};

const EstadoGeneral: React.FC<{ emisoras: ApiEmisora[]; servicio: ReturnType<typeof useServicioRadio>; locutores: number }> = ({ emisoras, servicio, locutores }) => {
  const d = servicio.data;
  const conTransmision = emisoras.filter((e) => e.transmision.mountPoint);
  const encendidas = conTransmision.filter((e) => e.transmision.encendida);
  const alAire = conTransmision.filter((e) => e.transmision.enAire);
  const oyentes = alAire.reduce((n, e) => n + (e.transmision.oyentes ?? 0), 0);
  const sinSenal = encendidas.length - alAire.length;

  // Un solo veredicto en palabras: lo primero que hay que saber al entrar
  const salud: Salud = servicio.isError || d?.radioApi !== 'ok' || !d?.icecastOnline ? 'falla' : !d.encendida || sinSenal > 0 ? 'aviso' : 'ok';
  const veredicto = servicio.isLoading
    ? 'Revisando la radio…'
    : servicio.isError || d?.radioApi !== 'ok'
      ? 'Sin conexión con el control de la radio'
      : !d?.icecastOnline
        ? 'La transmisión (Icecast) no responde'
        : !d.encendida
          ? 'La radio completa está apagada'
          : sinSenal > 0
            ? `${sinSenal} estación${sinSenal === 1 ? '' : 'es'} encendida${sinSenal === 1 ? '' : 's'} sin señal`
            : 'Todo en orden';
  const detalle = salud === 'ok'
    ? `${alAire.length} de ${conTransmision.length} estaciones al aire.`
    : salud === 'falla'
      ? 'Ninguna estación puede sonar. Revisa que el servidor de radio esté encendido.'
      : !d?.encendida
        ? 'Ninguna estación suena hasta que la vuelvas a encender.'
        : 'Revisa esas estaciones abajo: pueden estar reiniciando o sin música.';
  const tono = TONO[salud];

  return (
    <Card className="overflow-hidden border-border">
      <div className={cn('bg-gradient-to-br to-transparent px-5 py-5 sm:px-6', tono.fondo)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="relative mt-1.5 flex h-3 w-3 shrink-0">
              {salud === 'ok' && <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', tono.punto)} />}
              <span className={cn('relative inline-flex h-3 w-3 rounded-full', tono.punto)} />
            </span>
            <div>
              <p className={cn('font-heading text-xl font-bold tracking-tight', tono.texto)}>{veredicto}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{detalle}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RadioInterruptor encendida={d?.encendida ?? true} disponible={Boolean(d)} />
            <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={() => servicio.refetch()} disabled={servicio.isFetching}>
              <RefreshCw className={cn('mr-1 h-3.5 w-3.5', servicio.isFetching && 'animate-spin')} /> Actualizar
            </Button>
          </div>
        </div>
      </div>
      {/* Separadores de 1 px entre cifras (el fondo del grid hace de línea); 5 en fila solo en pantallas anchas */}
      <dl className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-6 2xl:grid-cols-5">
        <Cifra className="sm:col-span-2 2xl:col-span-1" icono={Cpu} etiqueta="Control de la radio" valor={!d ? '—' : d.radioApi === 'ok' ? 'Conectado' : 'Sin conexión'} bien={d?.radioApi === 'ok'} />
        <Cifra className="sm:col-span-2 2xl:col-span-1" icono={Server} etiqueta="Transmisión (Icecast)" valor={!d ? '—' : d.icecastOnline ? 'En línea' : 'Apagada'} bien={d?.icecastOnline} />
        <Cifra className="col-span-2 sm:col-span-2 2xl:col-span-1" icono={Radio} etiqueta="Estaciones al aire" valor={`${alAire.length} de ${conTransmision.length}`} bien={alAire.length > 0 && sinSenal === 0} />
        <Cifra className="sm:col-span-3 2xl:col-span-1" icono={Headphones} etiqueta="Oyentes ahora" valor={String(oyentes)} detalle="Stream MP3 y web" />
        <Cifra className="sm:col-span-3 2xl:col-span-1" icono={Mic} etiqueta="Locutores en vivo" valor={String(locutores)} detalle={locutores ? 'Con el emisor' : 'Suena el AutoDJ'} />
      </dl>
      <p className="border-t border-border px-5 py-2 text-[11px] text-muted-foreground sm:px-6">Se actualiza solo cada 30 segundos.</p>
    </Card>
  );
};

const Cifra: React.FC<{ icono: React.FC<{ className?: string }>; etiqueta: string; valor: string; detalle?: string; bien?: boolean; className?: string }> = ({ icono: Icono, etiqueta, valor, detalle, bien, className }) => (
  <div className={cn('min-w-0 bg-card px-5 py-4 sm:px-6', className)}>
    <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      <Icono className="h-3.5 w-3.5" /> {etiqueta}
    </dt>
    <dd className={cn('mt-1.5 truncate font-heading text-2xl font-bold tracking-tight', bien === false && 'text-red-500', bien === true && 'text-foreground')}>{valor}</dd>
    {detalle && <dd className="text-[11px] text-muted-foreground">{detalle}</dd>}
  </div>
);

// Encender o apagar toda la radio. Ninguna emisora suena mientras esté apagada.
const RadioInterruptor: React.FC<{ encendida: boolean; disponible: boolean }> = ({ encendida, disponible }) => {
  const cambiar = useMutacionGestion((nuevo: boolean) => luzApi.setRadioEncendida(nuevo), 'Estado de la radio guardado', 'No se pudo cambiar el estado de la radio');
  const alternar = async (nuevo: boolean) => {
    if (!nuevo) {
      const ok = await confirmar({ title: '¿Apagar toda la radio?', text: 'Ninguna emisora va a sonar hasta que la vuelvas a encender. Los oyentes se desconectan.', type: 'danger', confirmText: 'Apagar radio' });
      if (!ok) return;
    }
    cambiar.mutate(nuevo);
  };
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-card/70 px-3 py-1.5 text-xs" title="Apaga o enciende todas las estaciones de una vez">
      <span className="font-medium">Radio completa</span>
      <span className={cn('text-[11px]', encendida ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>{encendida ? 'Encendida' : 'Apagada'}</span>
      <Switch checked={encendida} onCheckedChange={alternar} disabled={!disponible || cambiar.isPending} />
    </label>
  );
};

// ---------- 2. Estaciones ----------

// Ficha de una estación: estado de un vistazo, lo que suena y sus controles
const FichaEstacion: React.FC<{ emisora: ApiEmisora; radioEncendida: boolean }> = ({ emisora, radioEncendida }) => {
  const transmision = useTransmision(emisora.id);
  const [abierta, setAbierta] = useState(false);
  const t: ApiTransmision | undefined = transmision.data?.transmision;
  const vivo = (transmision.data?.radio as { status?: EstadoVivo } | null)?.status;
  const estado = estadoEstacion(emisora, t, vivo, radioEncendida);
  const alAire = Boolean(vivo?.online);

  return (
    <Card className={cn('flex flex-col border-border transition-colors', alAire && 'border-emerald-500/30')}>
      <CardContent className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <button type="button" onClick={() => irA(`/estacion/${emisora.id}`)} className="group flex cursor-pointer items-center gap-1 text-left">
              <span className="truncate font-heading text-base font-semibold group-hover:text-primary">{emisora.name}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
            <p className="truncate font-mono text-[11px] text-muted-foreground">{t?.mountPoint ?? 'Sin punto de transmisión'}{t ? ` · ${t.streamNameEfectivo}` : ''}</p>
          </div>
          {estado && <Badge variant={estado.variante} className="shrink-0 text-[10px]">{estado.texto}</Badge>}
        </div>

        <div className={cn('rounded-xl px-3.5 py-3', alAire ? 'bg-emerald-500/5' : 'bg-secondary/40')}>
          {alAire ? (
            <>
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                <Headphones className="h-3.5 w-3.5" /> {vivo!.listeners} oyente{vivo!.listeners === 1 ? '' : 's'}
              </p>
              <p className="mt-1 truncate text-sm font-medium">{vivo!.title || 'Sin título'}</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t?.encendida === false ? 'Apagada: no suena para los oyentes.' : 'Sin señal en este momento.'}</p>
          )}
        </div>

        <div className="mt-auto space-y-3">
          {t && <EstacionControles emisora={emisora} transmision={t} />}
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
            <span className="truncate font-mono text-[11px] text-muted-foreground">{t?.streamUrl ?? ''}</span>
            <Button type="button" size="sm" className="shrink-0 text-xs" disabled={!t} onClick={() => setAbierta(true)}>
              <Settings2 className="mr-1 h-3.5 w-3.5" /> Transmisión
            </Button>
          </div>
        </div>
      </CardContent>
      {abierta && t && <TransmisionDialog emisora={emisora} transmision={t} onClose={() => setAbierta(false)} />}
    </Card>
  );
};

// ---------- 4. Solo superadmin ----------

const AjustesServidor: React.FC = () => (
  <Card className="border-border">
    <CardHeader>
      <CardTitle className="text-sm font-semibold flex items-center gap-2"><Server className="h-4 w-4" /> Datos del servidor</CardTitle>
      <CardDescription className="text-xs">Para quien instala o revisa el servidor.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3 text-xs text-muted-foreground">
      <div className="rounded-lg border border-border px-3 py-2.5">
        <p className="font-medium text-foreground">Puertos</p>
        <p className="mt-0.5">Bloques de 10 por emisora dentro de <span className="font-mono text-foreground">8000–8199</span> (máximo 20). Cada estación muestra los suyos en Transmisión.</p>
      </div>
      <div className="rounded-lg border border-border px-3 py-2.5">
        <p className="font-medium text-foreground">Oyentes</p>
        <p className="mt-0.5">El máximo se fija en cada estación (Transmisión → Máximo de oyentes). <span className="font-mono">ICECAST_MAX_CLIENTS</span> queda como tope de seguridad.</p>
      </div>
      <div className="rounded-lg border border-border px-3 py-2.5">
        <p className="font-medium text-foreground">Si el servicio está apagado</p>
        <p className="mt-0.5 break-all font-mono">docker compose -f infra/radio/compose.yaml up -d</p>
      </div>
    </CardContent>
  </Card>
);

// Espacio para audios (solo superadministración). El disco manda: se reserva el 20% para otras cosas.
const MB_POR_GB = 1024;
const gb = (mb: number) => (mb / MB_POR_GB).toFixed(1).replace(/\.0$/, '');

const EspacioEmisoras: React.FC = () => {
  const espacio = useQuery({ queryKey: ['gestion', 'radio', 'espacio-emisoras'], queryFn: () => luzApi.getEspacioEmisoras() });
  const guardar = useMutacionGestion(
    (input: { id: string; mb: number }) => luzApi.setCuotaEmisora(input.id, input.mb),
    'Espacio actualizado',
    'No se pudo cambiar el espacio',
  );
  const d = espacio.data?.disco;
  return (
    <Card className="border-border">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Espacio para audios</CardTitle>
        <CardDescription className="text-xs">
          Decides tú cuánto espacio tiene la emisora principal, según el disco. La de un tercero tiene 10 GB fijos.
          Siempre se reserva el 20% del disco para otras cosas. 1 GB guarda unas 17 horas de audio a 128 kbps.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {espacio.isLoading && <p className="text-xs text-muted-foreground">Cargando…</p>}
        {d && !d.disponible && <p className="text-xs text-red-400">No se pudo leer el disco de los audios (¿está encendida la radio?).</p>}
        {d?.disponible && (
          <div className="grid gap-3 rounded-xl border border-border p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-muted-foreground">Disco total</p><p className="text-sm font-semibold">{gb(d.totalMb)} GB</p></div>
            <div><p className="text-muted-foreground">Reserva (20%)</p><p className="text-sm font-semibold">{gb(d.reservaMb)} GB</p></div>
            <div><p className="text-muted-foreground">Disponible para audios</p><p className="text-sm font-semibold">{gb(d.disponibleMb)} GB</p></div>
            <div><p className="text-muted-foreground">Asignado a emisoras</p><p className="text-sm font-semibold">{gb(d.asignadoMb)} GB</p></div>
            <p className="text-muted-foreground sm:col-span-2 lg:col-span-4">Libre hoy en el disco: {gb(d.libreMb)} GB.</p>
          </div>
        )}
        {(espacio.data?.emisoras ?? []).map((e) => (
          <FilaEspacio key={e.id} emisora={e} guardando={guardar.isPending} onGuardar={(mb) => guardar.mutate({ id: e.id, mb })} />
        ))}
      </CardContent>
    </Card>
  );
};

const FilaEspacio: React.FC<{ emisora: ApiEspacio['emisoras'][number]; guardando: boolean; onGuardar: (mb: number) => void }> = ({ emisora, guardando, onGuardar }) => {
  const [valor, setValor] = useState(String(emisora.cuotaMb / MB_POR_GB));
  const usadoMb = emisora.usadoBytes / (1024 * 1024);
  const porcentaje = Math.min(100, Math.round((usadoMb / emisora.cuotaMb) * 100));
  const maximoGb = Math.floor((emisora.maximoMb / MB_POR_GB) * 2) / 2; // en medios GB
  const nuevaGb = Number(valor);
  const fijo = emisora.kind === 'external';
  const valida = Number.isFinite(nuevaGb) && nuevaGb * MB_POR_GB >= 100 && nuevaGb <= maximoGb;
  return (
    <div className="space-y-2 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{emisora.name}</p>
          <p className="text-[11px] text-muted-foreground">{fijo ? 'Emisora de tercero · 10 GB fijos' : 'Emisora del ministerio · la decides tú'}</p>
        </div>
        <p className="text-xs text-muted-foreground">Usado {gb(usadoMb)} GB de {gb(emisora.cuotaMb)} GB</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-primary" style={{ width: `${porcentaje}%` }} />
      </div>
      {!fijo && (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor={`cuota-${emisora.id}`} className="mb-1 block text-[11px] text-muted-foreground">Espacio (GB) · máximo {gb(maximoGb * MB_POR_GB)} GB</label>
            <Input id={`cuota-${emisora.id}`} type="number" min={0.1} max={maximoGb} step={0.5} value={valor} onChange={(e) => setValor(e.target.value)} className="w-28 text-xs" />
          </div>
          <Button type="button" size="sm" className="text-xs" disabled={!valida || guardando || nuevaGb * MB_POR_GB === emisora.cuotaMb} onClick={() => onGuardar(Math.round(nuevaGb * MB_POR_GB))}>
            Guardar espacio
          </Button>
          {!valida && <p className="text-[11px] text-red-400">Entre 0.1 GB y {gb(maximoGb * MB_POR_GB)} GB.</p>}
        </div>
      )}
    </div>
  );
};
