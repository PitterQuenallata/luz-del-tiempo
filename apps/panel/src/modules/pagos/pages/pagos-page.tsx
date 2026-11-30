import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { pagoSchema, PAGO_MEDIOS, PAGO_MEDIO_ETIQUETA, PAGO_MONEDAS, PAGO_MONEDA_ETIQUETA, PAGO_TIPOS, PAGO_TIPO_ETIQUETA } from '@luz/shared';
import type { PagoInput } from '@luz/shared';
import { Migajas } from '../../../shared/components/layout/migajas';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { SelectField } from '../../usuarios/components/select-field';
import { confirmar } from '../../../shared/lib/confirm';
import { ApiPago, ApiPagoOpcion, luzApi } from '../../../shared/api/luz-api';
import { useMutacionGestion, usePagos, usePagosOpciones } from '../../gestion/hooks/use-gestion';
import { aInputFecha, desdeInputFecha, fechaLegible } from '../../gestion/lib/fechas';
import { DialogoContenido, EtiquetaCampo, ErrorCampo } from '../../contenido/components/dialogo-contenido';

const dinero = (monto: number, moneda: ApiPago['moneda']) =>
  `${moneda === 'BOB' ? 'Bs' : 'USD'} ${monto.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Las actividades tienen precio solo en Bs. El monto se llena en Bs; en USD queda libre.
const precioEn = (act: ApiPagoOpcion | undefined, moneda: PagoInput['moneda']) => {
  if (!act || moneda !== 'BOB') return '';
  return act.priceAmount ? String(act.priceAmount) : '';
};

const VACIO = {
  fecha: aInputFecha(new Date().toISOString()),
  nombre: '',
  concepto: '',
  monto: '',
  moneda: 'BOB' as PagoInput['moneda'],
  medio: 'efectivo' as PagoInput['medio'],
  tipo: 'donacion' as PagoInput['tipo'],
  actividadId: '',
  inscritoId: '',
  nota: '',
};

// Contaduría manual: donaciones, inscripciones pagadas y otros aportes que el ministerio anota a mano.
export const PagosPage: React.FC = () => {
  const { data, isLoading, error } = usePagos();
  const [abierto, setAbierto] = useState(false);
  const eliminar = useMutacionGestion((id: string) => luzApi.deletePago(id), 'Pago quitado', 'No se pudo quitar el pago');

  const pagos = data ?? [];
  const totales = useMemo(() => {
    const t = { BOB: 0, USD: 0 };
    for (const p of pagos) t[p.moneda] += p.monto;
    return t;
  }, [pagos]);

  const borrar = async (p: ApiPago) => {
    const ok = await confirmar({ title: `¿Quitar el pago de ${p.nombre} (${dinero(p.monto, p.moneda)})?`, type: 'danger', confirmText: 'Quitar' });
    if (ok) eliminar.mutate(p.id);
  };

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Migajas items={[{ label: 'Administración' }, { label: 'Pagos' }]} />
          <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">Pagos</h1>
          <p className="text-sm text-muted-foreground mt-1">Registro manual de los aportes que recibe el ministerio. Las formas de donar de la web se editan en Sitio web → Donativo.</p>
        </div>
        <Button type="button" size="sm" className="text-xs" onClick={() => setAbierto(true)}>
          <Plus className="h-3.5 w-3.5 mr-1.5" />
          Registrar pago
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {PAGO_MONEDAS.map((moneda) => (
          <Card key={moneda} className="border-border">
            <CardHeader className="space-y-1">
              <CardDescription className="text-xs">Total anotado en {PAGO_MONEDA_ETIQUETA[moneda]}</CardDescription>
              <CardTitle className="text-xl font-bold tabular-nums">{dinero(totales[moneda], moneda)}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Todos los pagos</CardTitle>
          <CardDescription className="text-xs">Los últimos 500, del más reciente al más antiguo.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {error ? (
            <p className="p-4 text-xs text-red-400">No se pudieron cargar los pagos.</p>
          ) : isLoading ? (
            <p className="p-4 text-xs text-muted-foreground">Cargando…</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y border-border/60 bg-secondary/30 text-left">
                  <th className="px-4 py-2.5 font-medium">Fecha</th>
                  <th className="px-4 py-2.5 font-medium">Nombre</th>
                  <th className="px-4 py-2.5 font-medium">Motivo</th>
                  <th className="px-4 py-2.5 font-medium">Concepto</th>
                  <th className="px-4 py-2.5 font-medium">Medio</th>
                  <th className="px-4 py-2.5 font-medium text-right">Monto</th>
                  <th className="px-4 py-2.5 font-medium">Nota</th>
                  <th className="px-4 py-2.5 font-medium text-right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {pagos.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">Todavía no hay pagos anotados.</td></tr>
                )}
                {pagos.map((p) => (
                  <tr key={p.id} className="border-b border-border/40">
                    <td className="px-4 py-2.5 whitespace-nowrap">{fechaLegible(p.fecha)}</td>
                    <td className="px-4 py-2.5 font-medium">{p.inscrito ?? p.nombre}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {PAGO_TIPO_ETIQUETA[p.tipo]}
                      {p.actividad && <span className="block text-muted-foreground">{p.actividad}</span>}
                    </td>
                    <td className="px-4 py-2.5">{p.concepto}</td>
                    <td className="px-4 py-2.5">{PAGO_MEDIO_ETIQUETA[p.medio]}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap">{dinero(p.monto, p.moneda)}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{p.nota ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button type="button" variant="ghost" size="sm" aria-label={`Quitar pago de ${p.nombre}`} onClick={() => borrar(p)}>
                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {abierto && <PagoDialog onClose={() => setAbierto(false)} />}
    </div>
  );
};

// Registrar un pago a mano (modal)
const PagoDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [b, setB] = useState(VACIO);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const opciones = usePagosOpciones();
  const guardar = useMutacionGestion((datos: PagoInput) => luzApi.createPago(datos), 'Pago registrado', 'No se pudo registrar el pago');

  const actividades = opciones.data ?? [];
  const actividad = actividades.find((a) => a.id === b.actividadId);
  const inscritos = actividad?.inscritos ?? [];
  const esInscripcion = b.tipo === 'inscripcion';

  // Cambios que llenan lo demás: la actividad pone el concepto y el precio; el inscrito pone el nombre.
  const elegirTipo = (tipo: PagoInput['tipo']) =>
    setB((prev) => ({ ...prev, tipo, ...(tipo === 'inscripcion' ? {} : { actividadId: '', inscritoId: '' }) }));

  const elegirActividad = (id: string) => {
    const act = actividades.find((a) => a.id === id);
    setB((prev) => ({
      ...prev,
      actividadId: id,
      inscritoId: '',
      concepto: act ? `Inscripción: ${act.title}` : '',
      monto: act ? precioEn(act, prev.moneda) : '',
    }));
  };

  const elegirInscrito = (id: string) => {
    const ins = inscritos.find((i) => i.id === id);
    setB((prev) => ({ ...prev, inscritoId: id, nombre: ins ? ins.fullName : prev.nombre }));
  };

  const elegirMoneda = (moneda: PagoInput['moneda']) =>
    setB((prev) => ({ ...prev, moneda, monto: actividad ? precioEn(actividad, moneda) : prev.monto }));

  const guardarPago = async () => {
    const parsed = pagoSchema.safeParse({
      fecha: desdeInputFecha(b.fecha) ?? '',
      nombre: b.nombre,
      concepto: b.concepto,
      monto: Number(b.monto),
      moneda: b.moneda,
      medio: b.medio,
      tipo: b.tipo,
      activityId: esInscripcion && b.actividadId ? b.actividadId : null,
      registrationId: esInscripcion && b.inscritoId ? b.inscritoId : null,
      nota: b.nota.trim() || null,
    });
    if (!parsed.success) return setErrorForm(parsed.error.issues[0]?.message ?? 'Revisa los datos.');
    setErrorForm(null);
    await guardar.mutateAsync(parsed.data);
    onClose();
  };

  return (
    <DialogoContenido
      titulo="Registrar pago"
      ancho="xl"
      onClose={onClose}
      onSubmit={() => void guardarPago()}
      puedeEnviar
      enviando={guardar.isPending}
      textoBoton="Registrar"
    >
      {errorForm && <p className="text-[11px] text-red-400">{errorForm}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <EtiquetaCampo htmlFor="pago-tipo">Motivo</EtiquetaCampo>
          <SelectField id="pago-tipo" value={b.tipo} onChange={(e) => elegirTipo(e.target.value as PagoInput['tipo'])} className="text-xs">
            {PAGO_TIPOS.map((t) => <option key={t} value={t}>{PAGO_TIPO_ETIQUETA[t]}</option>)}
          </SelectField>
        </div>

        {esInscripcion && (
          <>
            <div className="sm:col-span-2">
              <EtiquetaCampo htmlFor="pago-actividad">Actividad (solo las que tienen costo)</EtiquetaCampo>
              <SelectField id="pago-actividad" value={b.actividadId} onChange={(e) => elegirActividad(e.target.value)} className="text-xs">
                <option value="">{opciones.isLoading ? 'Cargando…' : actividades.length ? 'Elige una actividad' : 'No hay actividades con costo'}</option>
                {actividades.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
              </SelectField>
            </div>
            {actividad && (
              <div className="sm:col-span-2">
                <EtiquetaCampo htmlFor="pago-inscrito">Inscrito (opcional)</EtiquetaCampo>
                <SelectField id="pago-inscrito" value={b.inscritoId} onChange={(e) => elegirInscrito(e.target.value)} className="text-xs">
                  <option value="">{inscritos.length ? 'Sin elegir (solo la actividad)' : 'Nadie inscrito todavía'}</option>
                  {inscritos.map((i) => <option key={i.id} value={i.id}>{i.fullName}</option>)}
                </SelectField>
              </div>
            )}
          </>
        )}

        <div className="sm:col-span-2">
          <EtiquetaCampo htmlFor="pago-nombre">De quién o de dónde viene</EtiquetaCampo>
          <Input id="pago-nombre" value={b.nombre} onChange={(e) => setB({ ...b, nombre: e.target.value })} placeholder="Ej. Hna. María Quispe · Anónimo · Campaña Salud" className="text-xs" />
        </div>
        <div className="sm:col-span-2">
          <EtiquetaCampo htmlFor="pago-concepto">Concepto (para qué es)</EtiquetaCampo>
          <Input id="pago-concepto" value={b.concepto} onChange={(e) => setB({ ...b, concepto: e.target.value })} placeholder="Ej. Donación · Inscripción al taller de música" className="text-xs" />
        </div>
        <div>
          <EtiquetaCampo htmlFor="pago-monto">Monto</EtiquetaCampo>
          <Input id="pago-monto" type="number" min={0} step="0.01" value={b.monto} onChange={(e) => setB({ ...b, monto: e.target.value })} placeholder="0.00" className="text-xs" />
        </div>
        <div>
          <EtiquetaCampo htmlFor="pago-moneda">Moneda</EtiquetaCampo>
          <SelectField id="pago-moneda" value={b.moneda} onChange={(e) => elegirMoneda(e.target.value as PagoInput['moneda'])} className="text-xs">
            {PAGO_MONEDAS.map((m) => <option key={m} value={m}>{PAGO_MONEDA_ETIQUETA[m]}</option>)}
          </SelectField>
        </div>
        <div>
          <EtiquetaCampo htmlFor="pago-medio">Medio</EtiquetaCampo>
          <SelectField id="pago-medio" value={b.medio} onChange={(e) => setB({ ...b, medio: e.target.value as PagoInput['medio'] })} className="text-xs">
            {PAGO_MEDIOS.map((m) => <option key={m} value={m}>{PAGO_MEDIO_ETIQUETA[m]}</option>)}
          </SelectField>
        </div>
        <div>
          <EtiquetaCampo htmlFor="pago-fecha">Fecha</EtiquetaCampo>
          <Input id="pago-fecha" type="datetime-local" value={b.fecha} onChange={(e) => setB({ ...b, fecha: e.target.value })} className="text-xs" />
        </div>
        <div className="sm:col-span-2">
          <EtiquetaCampo htmlFor="pago-nota">Nota (opcional)</EtiquetaCampo>
          <Input id="pago-nota" value={b.nota} onChange={(e) => setB({ ...b, nota: e.target.value })} placeholder="Recibo n.º, quién lo anotó…" className="text-xs" />
          <ErrorCampo texto={null} />
        </div>
      </div>
    </DialogoContenido>
  );
};
