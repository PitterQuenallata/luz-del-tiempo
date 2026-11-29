import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { pagoSchema, PAGO_MEDIOS, PAGO_MEDIO_ETIQUETA, PAGO_MONEDAS, PAGO_MONEDA_ETIQUETA } from '@luz/shared';
import type { PagoInput } from '@luz/shared';
import { Migajas } from '../../../shared/components/layout/migajas';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { SelectField } from '../../usuarios/components/select-field';
import { confirmar } from '../../../shared/lib/confirm';
import { ApiPago, luzApi } from '../../../shared/api/luz-api';
import { useMutacionGestion, usePagos } from '../../gestion/hooks/use-gestion';
import { aInputFecha, desdeInputFecha, fechaLegible } from '../../gestion/lib/fechas';
import { DialogoContenido, EtiquetaCampo, ErrorCampo } from '../../contenido/components/dialogo-contenido';

const dinero = (monto: number, moneda: ApiPago['moneda']) =>
  `${moneda === 'BOB' ? 'Bs' : 'USD'} ${monto.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const VACIO = {
  fecha: aInputFecha(new Date().toISOString()),
  nombre: '',
  concepto: '',
  monto: '',
  moneda: 'BOB' as PagoInput['moneda'],
  medio: 'efectivo' as PagoInput['medio'],
  nota: '',
};

// Contaduría manual: los aportes que el ministerio anota a mano (donaciones, inscripciones pagadas…).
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
                  <th className="px-4 py-2.5 font-medium">Concepto</th>
                  <th className="px-4 py-2.5 font-medium">Medio</th>
                  <th className="px-4 py-2.5 font-medium text-right">Monto</th>
                  <th className="px-4 py-2.5 font-medium">Nota</th>
                  <th className="px-4 py-2.5 font-medium text-right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {pagos.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">Todavía no hay pagos anotados.</td></tr>
                )}
                {pagos.map((p) => (
                  <tr key={p.id} className="border-b border-border/40">
                    <td className="px-4 py-2.5 whitespace-nowrap">{fechaLegible(p.fecha)}</td>
                    <td className="px-4 py-2.5 font-medium">{p.nombre}</td>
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
  const guardar = useMutacionGestion((datos: PagoInput) => luzApi.createPago(datos), 'Pago registrado', 'No se pudo registrar el pago');

  const guardarPago = async () => {
    const parsed = pagoSchema.safeParse({
      fecha: desdeInputFecha(b.fecha) ?? '',
      nombre: b.nombre,
      concepto: b.concepto,
      monto: Number(b.monto),
      moneda: b.moneda,
      medio: b.medio,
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
          <SelectField id="pago-moneda" value={b.moneda} onChange={(e) => setB({ ...b, moneda: e.target.value as PagoInput['moneda'] })} className="text-xs">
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
