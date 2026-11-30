import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, CalendarDays, Eye, Link2, Megaphone, Newspaper, Radio, Send, Smartphone, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Badge } from '../../../shared/components/ui/badge';
import { Pestanas } from '../../../shared/components/ui/pestanas';
import { Migajas } from '../../../shared/components/layout/migajas';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { confirmar } from '../../../shared/lib/confirm';
import { cn } from '../../../shared/lib/utils';
import { luzApi, type ApiNotificaciones } from '../../../shared/api/luz-api';
import { claseTextarea } from '../../contenido/components/dialogo-contenido';

// Notificaciones de la app. De arriba abajo: a cuántos teléfonos llega · nuevo aviso con su vista previa ·
// avisos publicados (con cuántos los leyeron). Los automáticos (p. ej. «X está al aire») también aparecen aquí.

type Tipo = 'general' | 'noticia' | 'agenda' | 'radio';
const TIPOS: { valor: Tipo; texto: string; ayuda: string; icono: React.FC<{ className?: string }>; color: string }[] = [
  { valor: 'general', texto: 'General', ayuda: 'Anuncios del ministerio', icono: Megaphone, color: 'text-sky-500 bg-sky-500/10' },
  { valor: 'noticia', texto: 'Noticia', ayuda: 'Una noticia nueva', icono: Newspaper, color: 'text-violet-500 bg-violet-500/10' },
  { valor: 'agenda', texto: 'Agenda', ayuda: 'Actividades y eventos', icono: CalendarDays, color: 'text-emerald-500 bg-emerald-500/10' },
  { valor: 'radio', texto: 'Radio en vivo', ayuda: 'Programas y transmisiones', icono: Radio, color: 'text-primary bg-primary/10' },
];
const tipoDe = (t: string) => TIPOS.find((x) => x.valor === t) ?? TIPOS[0]!;

const MAX_TITULO = 120;
const MAX_TEXTO = 500;
const vacio = { titulo: '', texto: '', tipo: 'general' as Tipo, enlace: '' };

const haceCuanto = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

export function NotificacionesPage() {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ['notificaciones'], queryFn: () => luzApi.notificaciones() });
  const resumen = lista.data?.resumen;
  const avisos = lista.data?.notificaciones ?? [];
  const [form, setForm] = useState(vacio);
  const [filtro, setFiltro] = useState<'todos' | Tipo>('todos');

  const enlaceValido = !form.enlace.trim() || /^(https:\/\/|\/)/.test(form.enlace.trim());
  const puedePublicar = Boolean(form.titulo.trim()) && enlaceValido;
  const destinatarios = resumen?.porTipo[form.tipo] ?? 0;

  const publicar = useMutation({
    mutationFn: () => luzApi.publicarNotificacion({ ...form, titulo: form.titulo.trim(), texto: form.texto.trim(), enlace: form.enlace.trim() }),
    onSuccess: () => {
      pillToast.success('Aviso publicado', 'Ya aparece en la app.');
      setForm(vacio);
      qc.invalidateQueries({ queryKey: ['notificaciones'] });
    },
    onError: (e: unknown) => pillToast.error('No se pudo publicar', e instanceof Error ? e.message : undefined),
  });

  const borrar = useMutation({
    mutationFn: (id: string) => luzApi.borrarNotificacion(id),
    onSuccess: () => { pillToast.success('Aviso borrado'); qc.invalidateQueries({ queryKey: ['notificaciones'] }); },
    onError: () => pillToast.error('No se pudo borrar el aviso'),
  });

  // Publicar llega a teléfonos de verdad: se confirma diciendo a cuántos
  const pedirPublicar = async () => {
    const ok = await confirmar({
      type: 'info',
      title: '¿Publicar este aviso?',
      text: `«${form.titulo.trim()}» llegará a ${destinatarios} teléfono${destinatarios === 1 ? '' : 's'} que reciben avisos de «${tipoDe(form.tipo).texto}». No se puede retirar de los que ya lo recibieron con la app cerrada.`,
      confirmText: 'Publicar',
    });
    if (ok) publicar.mutate();
  };

  const pedirBorrar = async (n: ApiNotificaciones['notificaciones'][number]) => {
    const ok = await confirmar({ type: 'danger', title: `¿Borrar «${n.titulo}»?`, text: 'Se quita del centro de notificaciones de la app de todos.', confirmText: 'Borrar' });
    if (ok) borrar.mutate(n.id);
  };

  const visibles = useMemo(() => (filtro === 'todos' ? avisos : avisos.filter((a) => a.tipo === filtro)), [avisos, filtro]);
  const ultimos30 = avisos.filter((a) => Date.now() - new Date(a.creadaAt).getTime() < 30 * 86_400_000).length;

  return (
    <div className="space-y-8 pb-16">
      <div>
        <Migajas items={[{ label: 'Administración' }, { label: 'Notificaciones' }]} />
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">Notificaciones</h1>
        <p className="mt-1 text-sm text-muted-foreground">Avisos que llegan a la app del teléfono. Cada persona recibe solo los tipos que eligió.</p>
      </div>

      {/* A cuántos teléfonos llega */}
      <Card className="overflow-hidden border-border">
        <dl className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
          <Cifra icono={Smartphone} etiqueta="Teléfonos con la app" valor={resumen ? String(resumen.dispositivos) : '—'} detalle="Reciben en el centro de avisos" />
          <Cifra icono={BellRing} etiqueta="Con la app cerrada" valor={resumen ? String(resumen.conPush) : '—'} detalle={resumen && !resumen.pushActivo ? 'Falta activar en el servidor' : 'Dieron permiso de avisos'} alerta={resumen ? !resumen.pushActivo : false} />
          <Cifra icono={Send} etiqueta="Publicados (30 días)" valor={lista.data ? String(ultimos30) : '—'} detalle={`${avisos.length} en total`} />
          <Cifra icono={Eye} etiqueta="Lecturas" valor={lista.data ? String(avisos.reduce((n, a) => n + a.lecturas, 0)) : '—'} detalle="Veces que se abrió un aviso" />
        </dl>
        {resumen && !resumen.pushActivo && (
          <p className="border-t border-border bg-amber-500/5 px-5 py-2.5 text-[11px] text-amber-700 dark:text-amber-400">
            Los avisos con la app cerrada aún no están activos: falta la clave de Firebase en el servidor. Mientras tanto aparecen al abrir la app.
          </p>
        )}
      </Card>

      {/* Nuevo aviso + vista previa */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4" /> Nuevo aviso</CardTitle>
            <CardDescription className="text-xs">Elige el tipo: quien desactivó ese tipo en la app no lo recibe.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Tipo de aviso">
              {TIPOS.map((t) => {
                const Icono = t.icono;
                const activo = form.tipo === t.valor;
                return (
                  <button
                    key={t.valor}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    onClick={() => setForm({ ...form, tipo: t.valor })}
                    className={cn('flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors', activo ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40')}
                  >
                    <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', t.color)}><Icono className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{t.texto}</span>
                      <span className="block text-[11px] text-muted-foreground">{resumen ? `${resumen.porTipo[t.valor] ?? 0} teléfonos` : t.ayuda}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <Campo etiqueta="Título" id="aviso-titulo" contador={`${form.titulo.length}/${MAX_TITULO}`}>
              <Input id="aviso-titulo" maxLength={MAX_TITULO} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ej.: Culto especial este domingo" />
            </Campo>
            <Campo etiqueta="Texto" opcional id="aviso-texto" contador={`${form.texto.length}/${MAX_TEXTO}`}>
              <textarea id="aviso-texto" maxLength={MAX_TEXTO} rows={3} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} placeholder="Lo que la persona lee al abrir el aviso." className={claseTextarea} />
            </Campo>
            <Campo etiqueta="Enlace" opcional id="aviso-enlace" ayuda={enlaceValido ? 'Al tocar el aviso se abre: https://… o una página de la web, como /agenda.' : 'Debe empezar por https:// o por /.'} error={!enlaceValido}>
              <Input id="aviso-enlace" value={form.enlace} onChange={(e) => setForm({ ...form, enlace: e.target.value })} placeholder="/agenda" className={cn(!enlaceValido && 'border-red-400/70')} />
            </Campo>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
              <p className="text-xs text-muted-foreground">
                Llega a <span className="font-semibold text-foreground">{destinatarios}</span> teléfono{destinatarios === 1 ? '' : 's'}.
              </p>
              <div className="flex gap-2">
                {(form.titulo || form.texto || form.enlace) && (
                  <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={() => setForm(vacio)}>Limpiar</Button>
                )}
                <Button type="button" size="sm" className="text-xs" onClick={pedirPublicar} disabled={publicar.isPending || !puedePublicar}>
                  <Send className="mr-1 h-3.5 w-3.5" /> Publicar aviso
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <VistaPrevia titulo={form.titulo} texto={form.texto} tipo={form.tipo} enlace={form.enlace} />
      </div>

      {/* Publicados */}
      <section className="space-y-3" aria-labelledby="titulo-publicados">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="titulo-publicados" className="font-heading text-base font-semibold">Avisos publicados</h2>
            <p className="text-xs text-muted-foreground">Los más recientes primero, incluidos los automáticos. Borrar uno lo quita de la app de todos.</p>
          </div>
          <Pestanas
            valor={filtro}
            items={[{ id: 'todos', label: 'Todos' }, ...TIPOS.map((t) => ({ id: t.valor, label: t.texto }))]}
            alCambiar={setFiltro}
          />
        </div>
        <Card className="border-border">
          <CardContent className="p-0">
            {lista.isPending && <p className="p-5 text-xs text-muted-foreground">Cargando…</p>}
            {!lista.isPending && visibles.length === 0 && (
              <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                <Bell className="h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-medium">{filtro === 'todos' ? 'Todavía no hay avisos' : 'No hay avisos de este tipo'}</p>
                <p className="text-xs text-muted-foreground">Los que publiques arriba aparecerán aquí.</p>
              </div>
            )}
            <ul className="divide-y divide-border/60">
              {visibles.map((n) => {
                const t = tipoDe(n.tipo);
                const Icono = t.icono;
                return (
                  <li key={n.id} className="flex items-start gap-3 px-5 py-4">
                    <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', t.color)}><Icono className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <p className="text-sm font-medium">{n.titulo}</p>
                        <span className="text-[11px] text-muted-foreground" title={new Date(n.creadaAt).toLocaleString('es')}>{haceCuanto(n.creadaAt)}</span>
                      </div>
                      {n.texto && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.texto}</p>}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">{t.texto}</Badge>
                        <span className="flex items-center gap-1"><Eye className="h-3 w-3" /> Leído por {n.lecturas}</span>
                        {n.enlace && <span className="flex min-w-0 items-center gap-1"><Link2 className="h-3 w-3 shrink-0" /> <span className="truncate font-mono">{n.enlace}</span></span>}
                      </div>
                    </div>
                    <Button type="button" variant="ghost" size="sm" aria-label={`Borrar «${n.titulo}»`} onClick={() => pedirBorrar(n)} disabled={borrar.isPending}>
                      <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

const Cifra: React.FC<{ icono: React.FC<{ className?: string }>; etiqueta: string; valor: string; detalle: string; alerta?: boolean }> = ({ icono: Icono, etiqueta, valor, detalle, alerta }) => (
  <div className="min-w-0 bg-card px-5 py-4">
    <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><Icono className="h-3.5 w-3.5" /> {etiqueta}</dt>
    <dd className="mt-1.5 font-heading text-2xl font-bold tracking-tight">{valor}</dd>
    <dd className={cn('text-[11px]', alerta ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')}>{detalle}</dd>
  </div>
);

const Campo: React.FC<{ etiqueta: string; id: string; opcional?: boolean; contador?: string; ayuda?: string; error?: boolean; children: React.ReactNode }> = ({ etiqueta, id, opcional, contador, ayuda, error, children }) => (
  <div className="space-y-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <label htmlFor={id} className="text-xs font-medium">{etiqueta}{opcional && <span className="font-normal text-muted-foreground"> (opcional)</span>}</label>
      {contador && <span className="font-mono text-[10px] text-muted-foreground">{contador}</span>}
    </div>
    {children}
    {ayuda && <p className={cn('text-[11px]', error ? 'text-red-400' : 'text-muted-foreground')}>{ayuda}</p>}
  </div>
);

// Cómo se ve en el teléfono: la notificación (pantalla de bloqueo) y el aviso dentro de la app
const VistaPrevia: React.FC<{ titulo: string; texto: string; tipo: Tipo; enlace: string }> = ({ titulo, texto, tipo, enlace }) => {
  const t = tipoDe(tipo);
  const Icono = t.icono;
  return (
    <Card className="border-border">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Así se verá</CardTitle>
        <CardDescription className="text-xs">En el teléfono, con la app cerrada y dentro de la app.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="rounded-[28px] bg-[#0b1324] p-4 shadow-inner">
          <p className="mb-3 text-center font-heading text-3xl font-semibold text-white/90">9:41</p>
          <div className="rounded-2xl bg-white/90 p-3 text-[#0b1324] backdrop-blur dark:bg-white/85">
            <div className="flex items-center gap-2 text-[10px] text-[#0b1324]/60">
              <img src="/brand/logo.png" alt="" className="h-4 w-4 rounded" />
              <span className="font-semibold uppercase tracking-wide">La Luz del Tiempo</span>
              <span className="ml-auto">ahora</span>
            </div>
            <p className="mt-1.5 text-[13px] font-semibold leading-snug">{titulo.trim() || 'Título del aviso'}</p>
            <p className="line-clamp-2 text-[12px] leading-snug text-[#0b1324]/75">{texto.trim() || 'Abre la app para ver más.'}</p>
          </div>
          <div className="mt-3 rounded-2xl bg-white/10 p-3 text-white">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-white/50">Dentro de la app</p>
            <div className="flex items-start gap-2.5">
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', t.color)}><Icono className="h-3.5 w-3.5" /></span>
              <div className="min-w-0">
                <p className="truncate text-[12px] font-semibold">{titulo.trim() || 'Título del aviso'}</p>
                <p className="line-clamp-3 text-[11px] text-white/70">{texto.trim() || 'Sin texto.'}</p>
                {enlace.trim() && <p className="mt-1 truncate text-[10px] text-[#e2a927]">Abrir enlace →</p>}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
