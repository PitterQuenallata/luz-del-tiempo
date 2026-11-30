import React, { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, ExternalLink, Headphones, Mic, Radio, Users, Volume2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Badge } from '../../../shared/components/ui/badge';
import { Progress } from '../../../components/ui/progress';
import { Migajas } from '../../../shared/components/layout/migajas';
import { useUsuarios } from '../../usuarios/hooks/use-usuarios';
import { useSession } from '../../auth/hooks/use-session';
import { WEB_URL } from '../../../shared/lib/web-url';
import { useTablero } from '../../radio/hooks/use-radio';
import { MedidorVolumen, nivelDeVolumen } from '../../radio/components/medidor-volumen';
import { irA } from '../../gestion/lib/navegar';
import { urlMedia, type ApiTableroEstacion } from '../../../shared/api/luz-api';
import { cn } from '../../../shared/lib/utils';

interface Acceso {
  label: string;
  to: string;
  search?: Record<string, string>;
}

// Desde cuándo (texto corto): «hace 12 min», «hace 1 h 5 min»
function desde(iso: string, ahora: number) {
  const min = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

function useReloj(ms = 30_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return ahora;
}

/** Lo que hay que mirar: estaciones apagadas, sin señal, llenas o con el volumen fuera de rango. */
function avisosDe(estaciones: ApiTableroEstacion[], radioEncendida: boolean) {
  const avisos: { estacion: ApiTableroEstacion | null; texto: string; grave: boolean }[] = [];
  if (!radioEncendida) avisos.push({ estacion: null, texto: 'La radio completa está apagada: ninguna estación sale al aire.', grave: true });
  for (const e of estaciones) {
    if (!e.configurada) continue;
    if (e.encendida && !e.alAire) avisos.push({ estacion: e, texto: 'Está encendida pero no sale al aire (sin señal).', grave: true });
    if (e.alAire && e.maxOyentes > 0 && e.oyentes >= e.maxOyentes * 0.9)
      avisos.push({ estacion: e, texto: `Casi llena: ${e.oyentes} de ${e.maxOyentes} oyentes. Sube el límite en Transmisión.`, grave: e.oyentes >= e.maxOyentes });
    const nivel = e.alAire && e.volumen?.corto != null ? nivelDeVolumen(e.volumen.corto, e.volumen.objetivo) : null;
    if (nivel && (nivel.texto === 'Muy bajo' || nivel.texto === 'Muy fuerte'))
      avisos.push({ estacion: e, texto: `Volumen ${nivel.texto.toLowerCase()} (${e.volumen!.corto!.toFixed(1)} LUFS). ${nivel.consejo}`, grave: nivel.texto === 'Muy fuerte' });
  }
  return avisos;
}

const Cifra: React.FC<{ etiqueta: string; valor: React.ReactNode; detalle?: string; icono: React.ElementType; resaltar?: boolean }> = ({ etiqueta, valor, detalle, icono: Icono, resaltar }) => (
  <Card className={cn('border-border', resaltar && 'border-red-500/40 bg-red-500/5')}>
    <CardContent className="space-y-2 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{etiqueta}</span>
        <Icono className={cn('h-4 w-4', resaltar ? 'text-red-500' : 'text-primary')} />
      </div>
      <div className="font-mono text-3xl font-bold tabular-nums">{valor}</div>
      {detalle && <span className="text-[11px] text-muted-foreground">{detalle}</span>}
    </CardContent>
  </Card>
);

/** Tarjeta de una estación. En vivo cambia de color (rojo) para verse de lejos. */
const TarjetaEstacion: React.FC<{ e: ApiTableroEstacion; ahora: number }> = ({ e, ahora }) => {
  const estado = !e.configurada
    ? { texto: 'Sin configurar', variante: 'outline' as const }
    : !e.encendida
      ? { texto: 'Apagada', variante: 'outline' as const }
      : e.enVivo
        ? { texto: 'En vivo', variante: 'destructive' as const }
        : e.alAire
          ? { texto: e.autodj ? 'Al aire · AutoDJ' : 'Al aire', variante: 'success' as const }
          : { texto: 'Sin señal', variante: 'warning' as const };
  const ocupacion = e.maxOyentes > 0 ? Math.min(100, (e.oyentes / e.maxOyentes) * 100) : null;

  return (
    <Card
      role="link"
      tabIndex={0}
      onClick={() => irA(`/estacion/${e.id}`)}
      onKeyDown={(ev) => { if (ev.key === 'Enter') irA(`/estacion/${e.id}`); }}
      className={cn(
        'cursor-pointer border-border transition-colors hover:border-primary/50',
        e.enVivo && 'border-red-500/60 bg-red-500/[0.07] shadow-[0_0_0_1px_rgba(239,68,68,0.25)] hover:border-red-500',
        e.configurada && e.encendida && !e.alAire && 'border-amber-500/40',
        (!e.encendida || !e.configurada) && 'opacity-70',
      )}
    >
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          {e.imagen ? (
            <img src={urlMedia(e.imagen)} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10"><Radio className="h-5 w-5 text-primary" /></div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{e.nombre}</p>
            <p className="truncate text-xs text-muted-foreground">{e.emisora}{e.esPrincipal ? ' · Principal' : ''}</p>
          </div>
          <Badge variant={estado.variante} className="shrink-0 gap-1.5 text-[10px]">
            {(e.enVivo || (e.alAire && e.encendida)) && (
              <span className="relative flex h-1.5 w-1.5">
                <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', e.enVivo ? 'bg-red-500' : 'bg-emerald-500')} />
                <span className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', e.enVivo ? 'bg-red-500' : 'bg-emerald-500')} />
              </span>
            )}
            {estado.texto}
          </Badge>
        </div>

        {/* En vivo: quién y qué programa; si no, lo que suena */}
        {e.enVivo ? (
          <div className="flex items-start gap-2 rounded-lg bg-red-500/10 px-3 py-2">
            <Mic className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium">{e.transmision?.programa || e.suena || 'Transmisión en vivo'}</p>
              <p className="truncate text-xs text-muted-foreground">
                {e.transmision?.locutor ?? 'Locutor conectado'}
                {e.transmision?.desde ? ` · ${desde(e.transmision.desde, ahora)}` : ''}
              </p>
            </div>
          </div>
        ) : e.alAire ? (
          <div className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2">
            <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <p className="min-w-0 truncate text-sm">{e.suena || <span className="text-muted-foreground">Sin título</span>}</p>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-muted-foreground">Oyentes</span>
              <span className="font-mono tabular-nums"><span className="text-lg font-bold">{e.oyentes}</span>{e.maxOyentes > 0 ? ` / ${e.maxOyentes}` : ''}</span>
            </div>
            {ocupacion !== null ? <Progress value={ocupacion} className="h-1.5" /> : <p className="text-[11px] text-muted-foreground">Sin límite</p>}
          </div>
          {e.configurada && <MedidorVolumen volumen={e.alAire ? e.volumen : null} compacto />}
        </div>
      </CardContent>
    </Card>
  );
};

const EstadoRadio: React.FC = () => {
  const tablero = useTablero(true, 4000);
  const ahora = useReloj();
  const datos = tablero.data;
  if (tablero.isLoading) return <Card className="border-border"><CardContent className="p-6 text-sm text-muted-foreground">Cargando el estado de la radio…</CardContent></Card>;
  if (tablero.isError || !datos) return <Card className="border-border"><CardContent className="p-6 text-sm text-muted-foreground">No se pudo leer el estado de la radio. Revisa que el servidor de radio esté activo.</CardContent></Card>;

  const { totales, estaciones } = datos;
  const avisos = avisosDe(estaciones, datos.radioEncendida);
  const conVolumen = estaciones.filter((e) => e.alAire && e.volumen?.corto != null);
  const promedioVolumen = conVolumen.length ? conVolumen.reduce((n, e) => n + e.volumen!.corto!, 0) / conVolumen.length : null;
  // En vivo primero, luego al aire, luego el resto
  const orden = [...estaciones].sort((a, b) => Number(b.enVivo) - Number(a.enVivo) || Number(b.alAire) - Number(a.alAire));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Cifra etiqueta="Oyentes ahora" valor={totales.oyentes} detalle="Sumando todas las estaciones" icono={Users} />
        <Cifra etiqueta="Al aire" valor={`${totales.alAire}/${totales.estaciones}`} detalle={datos.radioEncendida ? 'Estaciones sonando' : 'La radio está apagada'} icono={Radio} />
        <Cifra etiqueta="En vivo" valor={totales.enVivo} detalle={totales.enVivo ? 'Con locutor al aire' : 'Todas con AutoDJ'} icono={Mic} resaltar={totales.enVivo > 0} />
        <Cifra
          etiqueta="Volumen promedio"
          valor={promedioVolumen === null ? '—' : promedioVolumen.toFixed(1)}
          detalle={promedioVolumen === null ? 'Sin señal' : `LUFS · objetivo ${conVolumen[0]?.volumen?.objetivo ?? -16}`}
          icono={Volume2}
        />
      </div>

      {avisos.length > 0 && (
        <Card className="border-amber-500/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="h-4 w-4 text-amber-500" /> Para revisar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {avisos.map((a, i) => (
              <button
                key={i}
                type="button"
                onClick={() => a.estacion && irA(`/estacion/${a.estacion.id}`)}
                className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60"
              >
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', a.grave ? 'bg-red-500' : 'bg-amber-500')} />
                <span className="min-w-0">
                  {a.estacion && <span className="font-medium">{a.estacion.nombre}: </span>}
                  <span className="text-muted-foreground">{a.texto}</span>
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Estaciones</h2>
          <span className="text-[11px] text-muted-foreground">Se actualiza solo cada 4 segundos</span>
        </div>
        {estaciones.length === 0 ? (
          <Card className="border-border"><CardContent className="p-6 text-sm text-muted-foreground">Todavía no hay estaciones.</CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {orden.map((e) => <TarjetaEstacion key={e.id} e={e} ahora={ahora} />)}
          </div>
        )}
      </div>
    </div>
  );
};

// Inicio: el estado de la radio en vivo (para quien la gestiona) y accesos a las tareas frecuentes.
export const DashboardPage: React.FC = () => {
  const { data: session } = useSession();
  const permisos = session?.permisos ?? [];
  const puedeContenido = permisos.includes('contenido:editar');
  const puedeRadio = permisos.includes('estaciones:todas') || permisos.includes('estacion:propia');
  const puedeUsuarios = permisos.includes('usuarios:gestionar');

  // Las cifras de usuarios solo existen para quien los gestiona (si no, la API responde 403)
  const { data: usuarios = [] } = useUsuarios('vigentes', puedeUsuarios);
  const activos = usuarios.filter((u) => u.status === 'Activo').length;

  const accesos: Acceso[] = [
    ...(puedeContenido
      ? [
          { label: 'Editar el sitio web', to: '/sitio' },
          { label: 'Nueva noticia', to: '/sitio', search: { tab: 'noticias', editar: 'nueva' } },
          { label: 'Nueva actividad', to: '/sitio', search: { tab: 'agenda', editar: 'nueva' } },
          { label: 'Aviso «En vivo»', to: '/sitio', search: { tab: 'en-vivo' } },
        ]
      : []),
    ...(puedeRadio
      ? [
          { label: 'Emisoras y estaciones', to: '/emisoras' },
          { label: 'Medios de la radio', to: '/archivos' },
        ]
      : []),
    ...(puedeUsuarios
      ? [
          { label: 'Usuarios', to: '/usuarios' },
          { label: 'Roles y permisos', to: '/usuarios', search: { tab: 'roles' } },
        ]
      : []),
  ];

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Migajas items={[{ label: 'Principal', to: '/dashboard' }, { label: 'Inicio' }]} />
          <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">
            Bienvenido{session?.name ? `, ${session.name.split(' ')[0]}` : ''}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{puedeRadio ? 'Así está la radio en este momento.' : 'Resumen del panel de La Luz del Tiempo.'}</p>
        </div>
        {puedeUsuarios && (
          <Link to="/usuarios" className="rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-muted/60">
            <Users className="mr-1.5 inline h-3.5 w-3.5" />
            {activos} {activos === 1 ? 'cuenta activa' : 'cuentas activas'} en el panel
          </Link>
        )}
      </div>

      {puedeRadio && <EstadoRadio />}

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Accesos rápidos</CardTitle>
          <CardDescription className="text-xs">Las tareas frecuentes, a un clic.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3 text-sm">
          {accesos.map((a) => (
            <Link key={a.label} to={a.to} search={a.search} className="px-4 py-2 rounded-xl border border-border hover:bg-muted/60">
              {a.label}
            </Link>
          ))}
          {puedeContenido && (
            <a
              href={WEB_URL}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 rounded-xl border border-border hover:bg-muted/60 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ver mi web
            </a>
          )}
          {accesos.length === 0 && !puedeContenido && (
            <p className="text-xs text-muted-foreground">Tu cuenta todavía no tiene secciones asignadas. Pide acceso a un administrador.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default DashboardPage;
