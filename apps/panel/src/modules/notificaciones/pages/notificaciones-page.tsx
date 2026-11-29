import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Badge } from '../../../shared/components/ui/badge';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { luzApi } from '../../../shared/api/luz-api';

const TIPOS = [
  { valor: 'general', texto: 'General' },
  { valor: 'noticia', texto: 'Noticia' },
  { valor: 'agenda', texto: 'Agenda' },
  { valor: 'radio', texto: 'Radio en vivo' },
] as const;

const fecha = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });

/** Publicar avisos para la app: aparecen en el centro de notificaciones de cada teléfono. */
export function NotificacionesPage() {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ['notificaciones'], queryFn: () => luzApi.notificaciones() });
  const [form, setForm] = useState({ titulo: '', texto: '', tipo: 'general', enlace: '' });

  const publicar = useMutation({
    mutationFn: () => luzApi.publicarNotificacion(form),
    onSuccess: () => {
      pillToast.success('Aviso publicado');
      setForm({ titulo: '', texto: '', tipo: 'general', enlace: '' });
      qc.invalidateQueries({ queryKey: ['notificaciones'] });
    },
    onError: (e: unknown) => pillToast.error('No se pudo publicar', e instanceof Error ? e.message : undefined),
  });

  const borrar = useMutation({
    mutationFn: (id: string) => luzApi.borrarNotificacion(id),
    onSuccess: () => { pillToast.success('Aviso borrado'); qc.invalidateQueries({ queryKey: ['notificaciones'] }); },
    onError: () => pillToast.error('No se pudo borrar el aviso'),
  });

  return (
    <div className="space-y-6">
      <Card className="border-border">
        <CardHeader className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4" /> Publicar aviso</CardTitle>
          <CardDescription className="text-xs">Llega al centro de notificaciones de la app. Cada persona recibe solo los tipos que eligió.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Título</span>
              <input type="text" maxLength={120} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Tipo</span>
              <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm">
                {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground">Texto (opcional)</span>
            <textarea maxLength={500} rows={3} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground">Enlace (opcional): https://… o una ruta de la web, como /agenda</span>
            <input type="text" value={form.enlace} onChange={(e) => setForm({ ...form, enlace: e.target.value })} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm" />
          </label>
          <div className="flex justify-end">
            <Button size="sm" className="text-xs" onClick={() => publicar.mutate()} disabled={publicar.isPending || !form.titulo.trim()}>Publicar aviso</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-border">
        <CardHeader className="space-y-1">
          <CardTitle className="text-sm font-semibold">Avisos publicados</CardTitle>
          <CardDescription className="text-xs">Los más recientes primero. Borrar un aviso lo quita de la app de todos.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(lista.data?.notificaciones ?? []).map((n) => (
            <div key={n.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{n.titulo}</p>
                <p className="text-[11px] text-muted-foreground">{fecha(n.creadaAt)}{n.enlace ? ` · ${n.enlace}` : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[10px]">{TIPOS.find((t) => t.valor === n.tipo)?.texto ?? n.tipo}</Badge>
                <Button variant="ghost" size="sm" aria-label="Borrar aviso" onClick={() => borrar.mutate(n.id)} disabled={borrar.isPending}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {!lista.isPending && (lista.data?.notificaciones ?? []).length === 0 && <p className="text-xs text-muted-foreground">Todavía no hay avisos publicados.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
