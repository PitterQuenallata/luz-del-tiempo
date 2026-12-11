import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Pestanas } from '../../../shared/components/ui/pestanas';
import { luzApi, type ApiVersionEmisor, type PlataformaEmisor } from '../../../shared/api/luz-api';
import { useMutacionGestion } from '../../gestion/hooks/use-gestion';
import { useVersionesEmisor } from '../hooks/use-radio';

const fecha = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** "0.10.0" > "0.9.3" */
function anterior(a: string | null, b: string) {
  if (!a) return true;
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

const NOMBRES: Record<PlataformaEmisor, string> = { windows: 'Windows', macos: 'macOS' };
const PLATAFORMAS: PlataformaEmisor[] = ['windows', 'macos'];
/** El emisor informa el sistema como "windows" o "macos" */
const plataformaDe = (sistema: string | null): PlataformaEmisor | null =>
  sistema === 'windows' ? 'windows' : sistema === 'macos' ? 'macos' : null;

// Versiones del emisor (Windows y macOS): la publicada de cada sistema (los emisores se actualizan solos a ella),
// descarga para instalar en un equipo nuevo, qué versión tiene cada equipo y, para el superadmin, publicar una nueva.
export const VersionesEmisor: React.FC<{ puedePublicar: boolean }> = ({ puedePublicar }) => {
  const consulta = useVersionesEmisor();
  const descarga = useQuery({ queryKey: ['gestion', 'radio', 'descarga-emisor'], queryFn: () => luzApi.descargaEmisor() });
  const publicadas = consulta.data?.publicadas ?? { windows: null, macos: null };
  const equipos = consulta.data?.equipos ?? [];

  return (
    <Card className="border-border">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Emisor de radio (Windows y Mac)</CardTitle>
        <CardDescription className="text-xs">
          Los emisores instalados revisan al abrirse si hay una versión nueva de su sistema publicada aquí y se actualizan con un clic.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 text-xs">
        {consulta.isLoading && <p className="text-muted-foreground">Cargando…</p>}
        {consulta.data && (
          <div className="grid gap-3 md:grid-cols-2">
            {PLATAFORMAS.map((p) => (
              <VersionPublicada key={p} plataforma={p} publicada={publicadas[p]} url={descarga.data?.[p]?.url ?? null} />
            ))}
          </div>
        )}

        {equipos.length > 0 && (
          <div className="overflow-x-auto">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Equipos que transmitieron</p>
            <table className="w-full text-left">
              <thead className="text-[11px] text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-4 font-medium">Equipo</th>
                  <th className="py-1.5 pr-4 font-medium">Sistema</th>
                  <th className="py-1.5 pr-4 font-medium">Versión</th>
                  <th className="py-1.5 font-medium">Última transmisión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {equipos.map((e) => {
                  const plataforma = plataformaDe(e.sistema);
                  const ultima = plataforma ? publicadas[plataforma] : null;
                  return (
                    <tr key={e.equipo}>
                      <td className="py-2 pr-4">{e.equipo}</td>
                      <td className="py-2 pr-4">{plataforma ? NOMBRES[plataforma] : e.sistema ?? '—'}</td>
                      <td className="py-2 pr-4">
                        {e.version ?? '—'}
                        {ultima && e.version && anterior(e.version, ultima.version) && (
                          <span className="ml-2 text-amber-500">se actualizará a {ultima.version}</span>
                        )}
                      </td>
                      <td className="py-2 text-muted-foreground">{fecha(e.ultimaVez)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {puedePublicar && <PublicarVersion publicadas={publicadas} />}
      </CardContent>
    </Card>
  );
};

const VersionPublicada: React.FC<{ plataforma: PlataformaEmisor; publicada: ApiVersionEmisor | null; url: string | null }> = ({
  plataforma,
  publicada,
  url,
}) => (
  <div className="flex flex-col justify-between gap-3 rounded-xl border border-border px-4 py-3">
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{NOMBRES[plataforma]}</p>
      {publicada ? (
        <>
          <p className="text-sm font-semibold">Versión {publicada.version}</p>
          <p className="text-muted-foreground">
            {fecha(publicada.fecha)} · {mb(publicada.bytes)}
            {publicada.notas ? ` · ${publicada.notas}` : ''}
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">Todavía no hay ninguna versión publicada.</p>
      )}
    </div>
    {url && (
      <Button asChild type="button" variant="outline" size="sm" className="self-start text-xs">
        <a href={url}>{plataforma === 'windows' ? 'Descargar para Windows (.exe)' : 'Descargar para Mac (.dmg)'}</a>
      </Button>
    )}
  </div>
);

const PublicarVersion: React.FC<{ publicadas: Record<PlataformaEmisor, ApiVersionEmisor | null> }> = ({ publicadas }) => {
  const [plataforma, setPlataforma] = useState<PlataformaEmisor>('windows');
  const [version, setVersion] = useState('');
  const [notas, setNotas] = useState('');
  const [instalador, setInstalador] = useState<File | null>(null);
  const [paquete, setPaquete] = useState<File | null>(null);
  const [firma, setFirma] = useState<File | null>(null);
  const [formulario, setFormulario] = useState(0);
  const publicar = useMutacionGestion(
    (d: { plataforma: PlataformaEmisor; version: string; notas: string; instalador: File; paquete: File | null; firma: File }) =>
      luzApi.publicarEmisor(d),
    'Versión publicada',
    'No se pudo publicar la versión',
  );
  const actual = publicadas[plataforma]?.version ?? null;
  const esMac = plataforma === 'macos';

  const limpiar = () => {
    setVersion('');
    setNotas('');
    setInstalador(null);
    setPaquete(null);
    setFirma(null);
    setFormulario((n) => n + 1);
  };

  // La versión sale del nombre del instalador: "Emisor La Luz del Tiempo_0.2.0_x64-setup.exe" / "…_0.2.0_aarch64.dmg"
  const elegirInstalador = (f: File | null) => {
    setInstalador(f);
    const v = f?.name.match(/_(\d+\.\d+\.\d+)_/)?.[1];
    if (v) setVersion(v);
  };

  const listo = /^\d+\.\d+\.\d+$/.test(version) && instalador && firma && (!esMac || paquete) && anterior(actual, version);

  return (
    <form
      key={formulario}
      className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!instalador || !firma) return;
        await publicar.mutateAsync({ plataforma, version, notas, instalador, paquete: esMac ? paquete : null, firma });
        limpiar();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold text-amber-600 dark:text-amber-400">Publicar una versión nueva (superadmin)</p>
        <Pestanas
          valor={plataforma}
          items={PLATAFORMAS.map((p) => ({ id: p, label: NOMBRES[p] }))}
          alCambiar={(p) => {
            limpiar();
            setPlataforma(p);
          }}
        />
      </div>
      {esMac ? (
        <p className="text-muted-foreground">
          Sube los tres archivos que deja <span className="font-mono">./compilar-mac.sh</span>: el instalador{' '}
          <span className="font-mono">bundle/dmg/….dmg</span>, el paquete de actualización{' '}
          <span className="font-mono">bundle/macos/….app.tar.gz</span> y su firma <span className="font-mono">….app.tar.gz.sig</span>.
        </p>
      ) : (
        <p className="text-muted-foreground">
          Sube los dos archivos que deja la compilación en <span className="font-mono">src-tauri\target\release\bundle\nsis\</span>:
          el instalador <span className="font-mono">…-setup.exe</span> y su firma <span className="font-mono">…-setup.exe.sig</span>.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="block text-[11px] text-muted-foreground">Instalador ({esMac ? '.dmg' : '.exe'})</span>
          <Input type="file" accept={esMac ? '.dmg' : '.exe'} onChange={(e) => elegirInstalador(e.target.files?.[0] ?? null)} className="text-xs" />
        </label>
        {esMac && (
          <label className="space-y-1">
            <span className="block text-[11px] text-muted-foreground">Paquete de actualización (.app.tar.gz)</span>
            <Input type="file" accept=".gz" onChange={(e) => setPaquete(e.target.files?.[0] ?? null)} className="text-xs" />
          </label>
        )}
        <label className="space-y-1">
          <span className="block text-[11px] text-muted-foreground">Firma (.sig)</span>
          <Input type="file" accept=".sig" onChange={(e) => setFirma(e.target.files?.[0] ?? null)} className="text-xs" />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] text-muted-foreground">Versión</span>
          <Input value={version} onChange={(e) => setVersion(e.target.value.trim())} placeholder="0.2.0" className="font-mono text-xs" />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <span className="block text-[11px] text-muted-foreground">Qué cambia (lo ve el operador)</span>
          <Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Mejoras en la reconexión" className="text-xs" />
        </label>
      </div>
      {actual && version && !anterior(actual, version) && (
        <p className="text-red-400">La versión debe ser mayor que la publicada para {NOMBRES[plataforma]} ({actual}).</p>
      )}
      <div className="flex justify-end">
        <Button type="submit" size="sm" className="text-xs" disabled={!listo || publicar.isPending}>
          {publicar.isPending ? 'Publicando…' : `Publicar versión para ${NOMBRES[plataforma]}`}
        </Button>
      </div>
    </form>
  );
};
