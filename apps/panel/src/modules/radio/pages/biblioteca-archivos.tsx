import React, { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FolderOpen, Loader2, Pencil, Plus, Save, Trash2, Upload, XCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Button } from '../../../shared/components/ui/button';
import { Badge } from '../../../shared/components/ui/badge';
import { Input } from '../../../shared/components/ui/input';
import { ApiEmisora, ApiPista, luzApi } from '../../../shared/api/luz-api';
import { confirmar, elegir } from '../../../shared/lib/confirm';
import { cn } from '../../../shared/lib/utils';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { SelectField } from '../../usuarios/components/select-field';
import { useMutacionGestion } from '../../gestion/hooks/use-gestion';
import { usePistas } from '../hooks/use-radio';
import { PistaMetadatosDialog } from '../components/pista-metadatos-dialog';
import { duracion, etiquetaCarpeta, faltantes, megas, nombreDeArchivo, nombreEnRadio, raizDeNombre, tituloReal } from '../lib/pistas';

// Biblioteca de audios de la EMISORA: subir, ponerlos en carpetas y completar sus datos.
// La API sirve el archivo de la emisora a través de cualquiera de sus estaciones.

const TODAS = '__todas__';
const SIN = '';
const EXTENSIONES_AUDIO = /\.(mp3|ogg|opus|m4a|aac|flac|wav)$/i;
// WAV y FLAC ocupan 4–10 veces más que un MP3: se pueden convertir al subir o después
const CONVERTIBLE = /\.(wav|flac)$/i;
const CALIDADES_MP3 = [
  { kbps: 0, texto: 'Dejar WAV/FLAC como están' },
  { kbps: 128, texto: 'Convertir a MP3 128 kbps (la del stream)' },
  { kbps: 192, texto: 'Convertir a MP3 192 kbps (recomendada)' },
  { kbps: 256, texto: 'Convertir a MP3 256 kbps' },
  { kbps: 320, texto: 'Convertir a MP3 320 kbps (máxima)' },
];
const CLAVE_MP3 = 'luz.medios.mp3';
const leerMp3 = () => {
  try {
    const v = Number(localStorage.getItem(CLAVE_MP3));
    return CALIDADES_MP3.some((c) => c.kbps === v) && localStorage.getItem(CLAVE_MP3) !== null ? v : 192;
  } catch {
    return 192;
  }
};
export type ArchivoDestino = 'estacion' | 'emisora';

// ---------- Archivos ----------

// Un audio de la subida en curso. Al terminar de subir, sus datos (título, artista, álbum) se pueden corregir
// en la misma tabla y se guardan con «Guardar datos».
interface EnCola {
  id: string;
  nombre: string;
  estado: 'subiendo' | 'listo' | 'error' | 'cancelado';
  detalle?: string;
  pista?: ApiPista;
  titulo?: string;
  artista?: string;
  album?: string;
}
/** El usuario cambió título, artista o álbum en la tabla */
const cambiado = (x: EnCola) =>
  Boolean(x.pista) &&
  ((x.titulo ?? '') !== x.pista!.title ||
    (x.artista ?? '') !== (x.pista!.artist ?? '') ||
    (x.album ?? '') !== (x.pista!.album ?? ''));

// Lo que se suelta en la zona: archivos sueltos o carpetas enteras (la carpeta se crea con su nombre).
interface Soltado { file: File; carpeta: string }

/** Lee una entrada del navegador. Las subcarpetas se aplanan dentro de la carpeta soltada (la API no tiene carpetas anidadas). */
async function leerEntrada(entrada: FileSystemEntry, carpeta: string): Promise<Soltado[]> {
  if (entrada.isFile) {
    const file = await new Promise<File>((ok, error) => (entrada as FileSystemFileEntry).file(ok, error));
    return [{ file, carpeta }];
  }
  const lector = (entrada as FileSystemDirectoryEntry).createReader();
  const hijos: FileSystemEntry[] = [];
  for (;;) {
    const lote = await new Promise<FileSystemEntry[]>((ok, error) => lector.readEntries(ok, error));
    if (!lote.length) break;
    hijos.push(...lote);
  }
  const resultado: Soltado[] = [];
  for (const hijo of hijos) resultado.push(...(await leerEntrada(hijo, carpeta)));
  return resultado;
}

async function archivosDeSoltado(datos: DataTransfer): Promise<Soltado[]> {
  const entradas = Array.from(datos.items ?? [])
    .map((i) => i.webkitGetAsEntry())
    .filter((e): e is FileSystemEntry => e !== null);
  if (!entradas.length) return Array.from(datos.files).map((file) => ({ file, carpeta: '' }));
  const resultado: Soltado[] = [];
  for (const entrada of entradas) {
    resultado.push(...(await leerEntrada(entrada, entrada.isDirectory ? entrada.name : '')));
  }
  return resultado;
}

export const BibliotecaArchivos: React.FC<{ emisora: ApiEmisora; destino: ArchivoDestino }> = ({ emisora, destino }) => {
  const qc = useQueryClient();
  const datos = usePistas(emisora.id);
  const pistas = useMemo(() => (destino === 'emisora' ? datos.data?.archivoEmisora ?? [] : datos.data?.pistas ?? []), [datos.data, destino]);
  const usado = destino === 'emisora' ? datos.data?.espacioEmisoraUsadoBytes ?? 0 : datos.data?.espacioUsadoBytes ?? 0;
  const cuota = destino === 'emisora' ? datos.data?.espacioEmisoraCuotaBytes ?? 0 : datos.data?.espacioCuotaBytes ?? 0;
  // Carpetas del archivo que se ve: incluye las vacías, que la API guarda aparte
  const carpetas = (destino === 'emisora' ? datos.data?.carpetasEmisora : datos.data?.carpetasEstacion) ?? [];
  // Vista del explorador: TODAS (raíz), SIN (sin carpeta) o el nombre de una carpeta
  const [vista, setVista] = useState<string>(TODAS);
  const [soloFaltan, setSoloFaltan] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [carpetaDestino, setCarpetaDestino] = useState('');
  const [abierta, setAbierta] = useState<ApiPista | null>(null);
  const [cola, setCola] = useState<EnCola[]>([]);
  // Calidad para los WAV/FLAC al subir (se recuerda en este navegador). 0 = dejarlos como están.
  const [mp3AlSubir, setMp3AlSubir] = useState(leerMp3);
  const elegirMp3 = (v: number) => {
    setMp3AlSubir(v);
    try { localStorage.setItem(CLAVE_MP3, String(v)); } catch { /* sin almacenamiento: solo esta vez */ }
  };
  const [arrastrando, setArrastrando] = useState(false);
  const [nuevaCarpeta, setNuevaCarpeta] = useState('');
  const entrada = useRef<HTMLInputElement>(null);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pistas.filter((p) =>
      (vista === TODAS || p.folder === vista || (vista === SIN && !p.folder)) &&
      (!soloFaltan || faltantes(p).obligatorios.length > 0) &&
      (!q || `${tituloReal(p) ?? ''} ${p.artist ?? ''} ${p.storageKey}`.toLowerCase().includes(q)),
    );
  }, [pistas, vista, soloFaltan, busqueda]);

  const sinDatos = pistas.filter((p) => faltantes(p).obligatorios.length > 0).length;
  const porcentaje = cuota ? Math.min(100, Math.round((usado / cuota) * 100)) : 0;
  const cuentaDe = (nombre: string) => pistas.filter((p) => p.folder === nombre).length;
  const etiquetaVista = vista === TODAS ? 'Todas' : vista === SIN ? 'Sin carpeta' : vista;

  // Dentro de una carpeta, los audios que se suben sin carpeta propia entran en esa carpeta
  const enCarpetaActual = (archivos: Soltado[]): Soltado[] =>
    vista === TODAS || vista === SIN ? archivos : archivos.map((s) => (s.carpeta ? s : { ...s, carpeta: vista }));

  // Cancelar: corta el audio que se está subiendo y no sube los que faltan (los ya subidos quedan)
  const cancelarRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const cancelarSubida = () => {
    cancelarRef.current = true;
    abortRef.current?.abort();
  };

  /**
   * Repetidos: audios que ya están en Medios (mismo nombre, o el mismo audio en otro formato: «X.mp3» y «X.wav»)
   * o que vienen dos veces en la misma subida. Devuelve los índices repetidos y con qué se repiten.
   */
  const buscarRepetidos = (archivos: Soltado[]) => {
    const existentes = new Map(pistas.map((p) => [raizDeNombre(p.storageKey), p.storageKey]));
    const enLote = new Map<string, string>();
    const repetidos: { i: number; con: string }[] = [];
    archivos.forEach((s, i) => {
      const raiz = raizDeNombre(nombreEnRadio(s.file.name));
      const ya = existentes.get(raiz) ?? enLote.get(raiz);
      if (ya) repetidos.push({ i, con: ya });
      else enLote.set(raiz, s.file.name);
    });
    return repetidos;
  };

  const subir = async (archivos: Soltado[]) => {
    cancelarRef.current = false;
    // «._archivo» y «.DS_Store» son archivos ocultos que crea macOS al copiar carpetas: no son audio, se ignoran en silencio
    archivos = archivos.filter((s) => !s.file.name.startsWith('.'));
    let validos = archivos.filter((s) => EXTENSIONES_AUDIO.test(s.file.name));
    const rechazados = archivos.length - validos.length;
    if (rechazados) pillToast.error(`${rechazados} archivo${rechazados === 1 ? '' : 's'} no son audio`, 'Se aceptan mp3, ogg, opus, m4a, aac, flac y wav.');
    if (!validos.length) return;
    // Antes de subir: ¿hay repetidos? Por defecto se omiten; subirlos igual es una decisión aparte (quedan como «Nombre (2)»)
    const repetidos = buscarRepetidos(validos);
    if (repetidos.length) {
      const lista = repetidos.slice(0, 4).map((r) => `«${validos[r.i].file.name}»`).join(', ') + (repetidos.length > 4 ? ` y ${repetidos.length - 4} más` : '');
      const nuevos = validos.length - repetidos.length;
      const omitir = await confirmar({
        type: 'warning',
        title: `${repetidos.length} audio${repetidos.length === 1 ? '' : 's'} ya ${repetidos.length === 1 ? 'está' : 'están'} en Medios`,
        text: `${lista}${repetidos.length === 1 ? ' ya existe' : ' ya existen'} (mismo nombre o el mismo audio en otro formato). ${nuevos ? `Se subirán solo los ${nuevos} nuevos.` : 'No hay audios nuevos.'}`,
        confirmText: nuevos ? 'Omitir repetidos' : 'No subir nada',
        cancelText: 'Subir igual…',
      });
      if (omitir) {
        const fuera = new Set(repetidos.map((r) => r.i));
        validos = validos.filter((_, i) => !fuera.has(i));
        if (!validos.length) {
          pillToast.success('Nada que subir', 'Todos los audios ya estaban en Medios.');
          return;
        }
      } else {
        const igual = await confirmar({
          type: 'warning',
          title: '¿Subir también los repetidos?',
          text: 'Se guardan con otro nombre («Nombre (2)») y quedan dos copias del mismo audio en Medios.',
          confirmText: 'Subir igual con otro nombre',
          cancelText: 'No subir nada',
        });
        if (!igual) return;
      }
    }
    const ids = validos.map((_, i) => `${Date.now()}-${i}`);
    setCola((c) => [...c, ...validos.map((s, i) => ({ id: ids[i], nombre: s.carpeta ? `${s.carpeta}/${s.file.name}` : s.file.name, estado: 'subiendo' as const }))]);
    let listos = 0;
    const idsPorCarpeta = new Map<string, string[]>();
    for (let i = 0; i < validos.length; i++) {
      if (cancelarRef.current) {
        setCola((c) => c.map((x) => (x.id === ids[i] ? { ...x, estado: 'cancelado' } : x)));
        continue;
      }
      try {
        abortRef.current = new AbortController();
        const subida = (await luzApi.subirPista(emisora.id, validos[i].file, destino, CONVERTIBLE.test(validos[i].file.name) && mp3AlSubir ? mp3AlSubir : undefined, abortRef.current.signal)) as { pista: ApiPista; aviso?: string | null };
        if (subida.aviso) pillToast.error(validos[i].file.name, subida.aviso);
        listos++;
        if (validos[i].carpeta) idsPorCarpeta.set(validos[i].carpeta, [...(idsPorCarpeta.get(validos[i].carpeta) ?? []), subida.pista.id]);
        // Lo leído del archivo (o armado de su nombre) queda en los campos para revisarlo y guardarlo
        const p = subida.pista;
        setCola((c) => c.map((x) => (x.id === ids[i] ? { ...x, estado: 'listo', pista: p, titulo: p.title, artista: p.artist ?? '', album: p.album ?? '' } : x)));
      } catch (err) {
        const cancelado = cancelarRef.current;
        setCola((c) => c.map((x) => (x.id === ids[i] ? (cancelado ? { ...x, estado: 'cancelado' } : { ...x, estado: 'error', detalle: err instanceof Error ? err.message : 'Inténtalo de nuevo.' }) : x)));
      }
    }
    abortRef.current = null;
    // Carpetas soltadas: se crean (si no existen) y los audios que llegaron pasan a ellas
    for (const [nombre, idsCarpeta] of idsPorCarpeta) {
      await luzApi.crearCarpeta(emisora.id, { nombre, destino }).catch(() => undefined);
      await luzApi.moverPistas(emisora.id, { ids: idsCarpeta, folder: nombre }).catch(() => undefined);
    }
    if (listos) pillToast.success(listos === 1 ? 'Audio subido' : `${listos} audios subidos`, idsPorCarpeta.size ? `Carpetas: ${[...idsPorCarpeta.keys()].join(', ')}` : undefined);
    qc.invalidateQueries({ queryKey: ['gestion', 'radio', 'pistas', emisora.id] });
  };

  // ---- Revisión de la subida: corregir datos y guardar ----
  const subidos = cola.filter((x) => x.estado === 'listo' && x.pista);
  const subiendo = cola.some((x) => x.estado === 'subiendo');
  const hechos = cola.filter((x) => x.estado !== 'subiendo').length;
  // Hay algo que guardar: un dato cambiado, o títulos sacados del nombre del archivo por confirmar
  const porGuardar = subidos.filter((x) => cambiado(x) || x.pista!.tituloProvisional);

  // Borrar un audio recién subido (se elimina de la radio y de Medios)
  const borrarDeSubida = async (x: EnCola) => {
    const ok = await confirmar({ type: 'danger', title: `¿Borrar «${x.nombre}»?`, text: 'Se elimina de la radio. No se puede deshacer.', confirmText: 'Borrar' });
    if (!ok || !x.pista) return;
    try {
      await luzApi.borrarPista(x.pista.id);
      setCola((c) => c.filter((y) => y.id !== x.id));
      qc.invalidateQueries({ queryKey: ['gestion'] });
      pillToast.success('Audio borrado');
    } catch (err) {
      pillToast.error('No se pudo borrar', err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    }
  };
  const sinTituloEnCola = subidos.filter((x) => !(x.titulo ?? '').trim()).length;
  const delNombreEnCola = subidos.filter((x) => x.pista!.tituloProvisional && (x.titulo ?? '').trim()).length;
  const [guardando, setGuardando] = useState(false);
  const cambiarCampo = (id: string, campo: 'titulo' | 'artista' | 'album', valor: string) =>
    setCola((c) => c.map((x) => (x.id === id ? { ...x, [campo]: valor } : x)));

  const guardarSubida = async () => {
    const aGuardar = porGuardar;
    const ok = await confirmar({
      type: 'info',
      title: aGuardar.length ? `¿Guardar los datos de ${aGuardar.length} audio${aGuardar.length === 1 ? '' : 's'}?` : '¿Terminar la subida?',
      text: aGuardar.length
        ? `El oyente verá estos títulos y artistas desde el siguiente audio.${delNombreEnCola ? ` ${delNombreEnCola} título${delNombreEnCola === 1 ? '' : 's'} salió del nombre del archivo: al guardar quedan confirmados.` : ''}${sinTituloEnCola ? ` ${sinTituloEnCola} sigue${sinTituloEnCola === 1 ? '' : 'n'} sin título: se usará el texto por defecto de la estación.` : ''}`
        : 'No cambiaste ningún dato: los audios quedan con lo que traía cada archivo.',
      confirmText: aGuardar.length ? 'Guardar' : 'Terminar',
    });
    if (!ok) return;
    setGuardando(true);
    let fallidos = 0;
    for (const x of aGuardar) {
      const p = x.pista!;
      try {
        await luzApi.editarPista(p.id, {
          // Sin título escrito se conserva el provisional (sigue en rojo)
          title: (x.titulo ?? '').trim() || p.title,
          // Revisado en la tabla: deja de estar en rojo (salvo que lo dejen vacío)
          confirmarTitulo: Boolean((x.titulo ?? '').trim()),
          artist: (x.artista ?? '').trim() || null,
          album: (x.album ?? '').trim() || null,
          year: p.year,
          genre: p.genre,
        });
      } catch {
        fallidos++;
      }
    }
    setGuardando(false);
    qc.invalidateQueries({ queryKey: ['gestion'] });
    if (fallidos) {
      await confirmar({ type: 'warning', title: `No se guardaron ${fallidos} audio${fallidos === 1 ? '' : 's'}`, text: 'Revisa la conexión y vuelve a intentarlo.', showCancelButton: false, confirmText: 'Entendido' });
      return;
    }
    setCola((c) => c.filter((x) => x.estado === 'subiendo'));
    await confirmar({ type: 'success', title: aGuardar.length ? 'Datos guardados' : 'Subida terminada', text: `${subidos.length} audio${subidos.length === 1 ? '' : 's'} listo${subidos.length === 1 ? '' : 's'} en Medios.`, showCancelButton: false, confirmText: 'Aceptar' });
  };

  const cerrarSubida = async () => {
    if (subidos.some(cambiado)) {
      const ok = await confirmar({ type: 'warning', title: '¿Cerrar sin guardar?', text: 'Los audios ya están subidos, pero se pierden los datos que escribiste.', confirmText: 'Cerrar sin guardar', cancelText: 'Volver' });
      if (!ok) return;
    }
    setCola((c) => c.filter((x) => x.estado === 'subiendo'));
  };

  const importar = useMutacionGestion(() => luzApi.importarPistas(emisora.id, destino), 'Audios importados', 'No se pudieron importar los audios');
  const releer = useMutacionGestion(() => luzApi.releerEtiquetas(emisora.id, destino), 'Etiquetas leídas', 'No se pudieron leer las etiquetas');
  const mover = useMutacionGestion(
    (input: { ids: string[]; folder: string }) => luzApi.moverPistas(emisora.id, input),
    'Audios movidos',
    'No se pudieron mover los audios',
  );
  const ponerArtista = useMutacionGestion(
    (input: { ids: string[]; artist: string }) => luzApi.ponerArtista(emisora.id, input),
    'Artista actualizado',
    'No se pudo cambiar el artista',
  );
  const [artistaNuevo, setArtistaNuevo] = useState('');
  const crearCarpeta = useMutacionGestion(
    (nombre: string) => luzApi.crearCarpeta(emisora.id, { nombre, destino }),
    'Carpeta creada',
    'No se pudo crear la carpeta',
  );
  const quitarCarpeta = useMutacionGestion(
    ({ nombre, borrarAudios }: { nombre: string; borrarAudios: boolean }) => luzApi.quitarCarpeta(emisora.id, nombre, destino, borrarAudios),
    'Listo',
    'No se pudo quitar la carpeta',
  );

  const crear = () => {
    const nombre = nuevaCarpeta.trim();
    if (!nombre) return;
    crearCarpeta.mutate(nombre, {
      onSuccess: () => {
        setNuevaCarpeta('');
        setVista(nombre);
      },
    });
  };

  // Quitar una carpeta: solo la carpeta (sus audios pasan a «Sin carpeta») o la carpeta con sus audios
  const quitar = async (nombre: string) => {
    const cuenta = cuentaDe(nombre);
    const audios = `${cuenta} audio${cuenta === 1 ? '' : 's'}`;
    if (!cuenta) {
      if (!(await confirmar({ title: `¿Quitar la carpeta «${nombre}»?`, text: 'La carpeta está vacía.', type: 'warning', confirmText: 'Quitar' }))) return;
      if (vista === nombre) setVista(TODAS);
      quitarCarpeta.mutate({ nombre, borrarAudios: false });
      return;
    }
    const eleccion = await elegir({
      type: 'warning',
      title: `¿Quitar la carpeta «${nombre}»?`,
      text: `Tiene ${audios}. Puedes quitar solo la carpeta (los audios pasan a «Sin carpeta») o borrarla con sus audios.`,
      confirmText: 'Quitar solo la carpeta',
      denyText: `Borrar carpeta y ${audios}`,
    });
    if (eleccion === 'cancelar') return;
    if (eleccion === 'denegar') {
      // Borrar audios no se puede deshacer: se pide escribir el nombre de la carpeta
      const seguro = await confirmar({
        type: 'prompt',
        title: `Borrar ${audios} de la radio`,
        text: 'Se eliminan de la radio y de las listas que los usen. No se puede deshacer.',
        requiredMatch: nombre,
        promptPlaceholder: nombre,
        confirmText: 'Borrar para siempre',
      });
      if (!seguro) return;
    }
    if (vista === nombre) setVista(TODAS);
    quitarCarpeta.mutate({ nombre, borrarAudios: eleccion === 'denegar' });
  };

  const alternar = (id: string) => {
    const nuevo = new Set(seleccion);
    if (nuevo.has(id)) nuevo.delete(id);
    else nuevo.add(id);
    setSeleccion(nuevo);
  };

  const [mp3Seleccion, setMp3Seleccion] = useState(192);
  const [convirtiendo, setConvirtiendo] = useState(false);
  const convertiblesSeleccion = pistas.filter((p) => seleccion.has(p.id) && CONVERTIBLE.test(p.storageKey));
  const convertirSeleccion = async () => {
    const bytes = convertiblesSeleccion.reduce((t, p) => t + p.sizeBytes, 0);
    // MP3 a X kbps ≈ X/1411 del WAV de CD (estimado para avisar cuánto se libera)
    const estimado = Math.round(bytes * (mp3Seleccion / 1411));
    const ok = await confirmar({
      type: 'warning',
      title: `¿Convertir ${convertiblesSeleccion.length} audio${convertiblesSeleccion.length === 1 ? '' : 's'} a MP3 ${mp3Seleccion} kbps?`,
      text: `Se reemplaza el archivo original (no se puede deshacer). Ocupan ${megas(bytes)} y quedarán en unos ${megas(estimado)}. Las listas siguen con los mismos audios.`,
      confirmText: 'Convertir',
    });
    if (!ok) return;
    setConvirtiendo(true);
    try {
      const r = await luzApi.convertirMp3(emisora.id, { ids: convertiblesSeleccion.map((p) => p.id), kbps: mp3Seleccion });
      qc.invalidateQueries({ queryKey: ['gestion'] });
      setSeleccion(new Set());
      await confirmar({
        type: r.fallidas.length ? 'warning' : 'success',
        title: `${r.convertidas} audio${r.convertidas === 1 ? '' : 's'} convertido${r.convertidas === 1 ? '' : 's'} a MP3`,
        text: `Se liberaron ${megas(r.ahorroBytes)}.${r.fallidas.length ? ` No se pudo convertir: ${r.fallidas.join(', ')}.` : ''}`,
        showCancelButton: false,
        confirmText: 'Aceptar',
      });
    } catch (err) {
      pillToast.error('No se pudo convertir', err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setConvirtiendo(false);
    }
  };

  const ponerArtistaSeleccion = async () => {
    if (!artistaNuevo.trim()) {
      const ok = await confirmar({ type: 'warning', title: `¿Quitar el artista de ${seleccion.size} audio${seleccion.size === 1 ? '' : 's'}?`, text: 'Quedan sin artista: el oyente verá solo el título.', confirmText: 'Quitar artista' });
      if (!ok) return;
    }
    await ponerArtista.mutateAsync({ ids: [...seleccion], artist: artistaNuevo.trim() });
    setSeleccion(new Set());
    setArtistaNuevo('');
  };

  const moverSeleccion = async () => {
    await mover.mutateAsync({ ids: [...seleccion], folder: carpetaDestino.trim() });
    setSeleccion(new Set());
    setCarpetaDestino('');
  };

  const sinAudios = datos.data && pistas.length === 0;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        {destino === 'emisora' ? 'Archivo de la emisora: lo usan todas sus estaciones en sus listas.' : `Archivo de ${emisora.name}: solo lo usa esta estación.`}
      </p>

      {/* Subida: zona para soltar archivos o carpetas. Con biblioteca vacía es el estado vacío principal. */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => entrada.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') entrada.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastrando(false); void archivosDeSoltado(e.dataTransfer).then((s) => subir(enCarpetaActual(s))); }}
        className={cn(
          'flex flex-wrap items-center justify-center gap-3 rounded-2xl border-2 border-dashed text-center cursor-pointer transition-colors',
          sinAudios ? 'p-10 flex-col' : 'px-5 py-3',
          arrastrando ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/60 hover:bg-secondary/30',
        )}
      >
        <Upload className={cn('text-primary', sinAudios ? 'h-10 w-10' : 'h-5 w-5')} />
        {sinAudios ? (
          <div className="text-center">
            <p className="font-semibold">Todavía no hay audios en {emisora.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">Arrastra aquí la música o una carpeta entera, o haz clic para elegirla. <strong className="text-foreground">Se suben al instante.</strong> Se aceptan mp3, ogg, opus, m4a, aac, flac y wav.</p>
            <p className="mt-1 text-xs text-muted-foreground">Si ya están en la radio, puedes traerlos con «Importar de la radio».</p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Arrastra audios o una carpeta aquí, o haz clic. <strong className="text-foreground">Se suben al instante.</strong></p>
        )}
        <input ref={entrada} type="file" multiple accept="audio/*,.mp3,.ogg,.opus,.m4a,.aac,.flac,.wav" className="hidden"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => { subir(enCarpetaActual(Array.from(e.target.files ?? []).map((file) => ({ file, carpeta: '' })))); e.target.value = ''; }} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Archivos WAV o FLAC al subir:</span>
        <SelectField value={mp3AlSubir} onChange={(e) => elegirMp3(Number(e.target.value))} wrapperClassName="w-72" aria-label="Qué hacer con los WAV y FLAC al subir">
          {CALIDADES_MP3.map((c) => <option key={c.kbps} value={c.kbps}>{c.texto}</option>)}
        </SelectField>
        <span>Un WAV ocupa unas 7 veces más que un MP3 de 192 kbps. La radio transmite a 128 kbps.</span>
      </div>

      {sinAudios && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" className="text-xs" disabled={importar.isPending} onClick={() => importar.mutate(undefined)}>
            {importar.isPending ? 'Importando…' : 'Importar de la radio'}
          </Button>
        </div>
      )}

      {cola.length > 0 && (
        <Card className="border-primary/40">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="text-sm font-semibold">
                {subiendo ? `Subiendo ${hechos + 1} de ${cola.length}…` : `${subidos.length} audio${subidos.length === 1 ? '' : 's'} subido${subidos.length === 1 ? '' : 's'}`}
              </CardTitle>
              <CardDescription className="mt-1 text-xs">
                {subiendo
                  ? 'Cada audio queda en la radio apenas termina de subir (✓). No cierres esta página.'
                  : 'Ya están en la radio. Si quieres, corrige el título o el artista y pulsa «Guardar cambios».'}
              </CardDescription>
            </div>
            <div className="flex gap-2">
              {subiendo ? (
                <Button type="button" variant="outline" size="sm" className="text-xs" onClick={cancelarSubida}>
                  <XCircle className="mr-1 h-3.5 w-3.5" /> Cancelar subida
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" className="text-xs" disabled={guardando} onClick={cerrarSubida}>Cerrar</Button>
                  <Button type="button" size="sm" className="text-xs" disabled={guardando || !porGuardar.length} onClick={guardarSubida}>
                    {guardando ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1 h-3.5 w-3.5" />}
                    Guardar cambios
                  </Button>
                </>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-xs">
                <thead>
                  <tr className="border-y border-border/60 bg-secondary/30 text-left">
                    <th className="w-8 px-3 py-2"><span className="sr-only">Estado</span></th>
                    <th className="px-3 py-2 font-medium">Archivo</th>
                    <th className="px-3 py-2 font-medium">Título <span className="text-red-400">*</span></th>
                    <th className="px-3 py-2 font-medium">Artista</th>
                    <th className="px-3 py-2 font-medium">Álbum</th>
                    <th className="w-10 px-3 py-2"><span className="sr-only">Borrar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {cola.map((x) => {
                    const faltaTitulo = x.estado === 'listo' && !(x.titulo ?? '').trim();
                    const delNombre = x.estado === 'listo' && x.pista?.tituloProvisional && (x.titulo ?? '').trim() === x.pista.title;
                    return (
                      <tr key={x.id} className="border-b border-border/40 align-middle">
                        <td className="px-3 py-2">
                          {x.estado === 'subiendo' && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                          {x.estado === 'listo' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                          {x.estado === 'error' && <XCircle className="h-3.5 w-3.5 text-red-400" />}
                          {x.estado === 'cancelado' && <XCircle className="h-3.5 w-3.5 text-muted-foreground" />}
                        </td>
                        <td className="max-w-[220px] px-3 py-2">
                          <p className="truncate font-mono text-[11px]">{x.nombre}</p>
                          {x.estado === 'error' && <p className="text-red-400">{x.detalle}</p>}
                        </td>
                        {x.estado === 'listo' ? (
                          <>
                            <td className="px-3 py-2">
                              <Input
                                value={x.titulo ?? ''}
                                onChange={(e) => cambiarCampo(x.id, 'titulo', e.target.value)}
                                placeholder={x.pista?.tituloProvisional ? `Sin título · ${x.pista.title}` : 'Título'}
                                maxLength={120}
                                aria-label={`Título de ${x.nombre}`}
                                className={cn('h-8 text-xs', faltaTitulo && 'border-red-400/70 placeholder:text-red-400/80', delNombre && 'border-amber-500/60')}
                              />
                              {delNombre && <p className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">Del nombre del archivo: revísalo</p>}
                            </td>
                            <td className="px-3 py-2">
                              <Input value={x.artista ?? ''} onChange={(e) => cambiarCampo(x.id, 'artista', e.target.value)} placeholder="Artista" maxLength={120} aria-label={`Artista de ${x.nombre}`} className="h-8 text-xs" />
                            </td>
                            <td className="px-3 py-2">
                              <Input value={x.album ?? ''} onChange={(e) => cambiarCampo(x.id, 'album', e.target.value)} placeholder="Opcional" maxLength={120} aria-label={`Álbum de ${x.nombre}`} className="h-8 text-xs" />
                            </td>
                            <td className="px-3 py-2">
                              <Button type="button" variant="ghost" size="sm" aria-label={`Borrar ${x.nombre}`} title="Borrar este audio" disabled={guardando} onClick={() => borrarDeSubida(x)}>
                                <Trash2 className="h-3.5 w-3.5 text-red-400" />
                              </Button>
                            </td>
                          </>
                        ) : (
                          <td colSpan={4} className="px-3 py-2 text-muted-foreground">
                            {x.estado === 'subiendo' ? (hechos === cola.indexOf(x) ? 'Subiendo…' : 'En espera') : x.estado === 'cancelado' ? 'Cancelado: no se subió.' : 'No se subió: vuelve a intentarlo.'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {delNombreEnCola > 0 && !subiendo && (
              <p className="border-t border-border/60 px-4 py-2.5 text-[11px] text-amber-600 dark:text-amber-400">
                {delNombreEnCola} audio{delNombreEnCola === 1 ? '' : 's'} no traía{delNombreEnCola === 1 ? '' : 'n'} título: se armó del nombre del archivo (y el artista, si el nombre era «Artista - Título»). Revísalos y guarda para confirmarlos.
              </p>
            )}
            {sinTituloEnCola > 0 && !subiendo && (
              <p className="border-t border-border/60 px-4 py-2.5 text-[11px] text-red-400">
                {sinTituloEnCola} audio{sinTituloEnCola === 1 ? '' : 's'} sin título. Escríbelo o se usará el texto por defecto de la estación (AutoDJ → «Lo que ve el oyente»).
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {!sinAudios && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <p><span className="font-semibold">{pistas.length}</span> audios</p>
          <p className={sinDatos ? 'text-red-400' : 'text-muted-foreground'}>{sinDatos} con datos que faltan</p>
          {datos.data && (
            <div className="flex items-center gap-2 min-w-[200px] text-muted-foreground">
              <div className="h-1.5 flex-1 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-primary" style={{ width: `${porcentaje}%` }} /></div>
              <span>{megas(usado)} de {megas(cuota)}</span>
            </div>
          )}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="outline" size="sm" className="text-xs" disabled={releer.isPending} title="Vuelve a leer título, artista, álbum y año de cada archivo. No cambia lo que ya escribiste." onClick={() => releer.mutate(undefined)}>
              {releer.isPending ? 'Leyendo…' : 'Releer etiquetas'}
            </Button>
            <Button type="button" variant="outline" size="sm" className="text-xs" disabled={importar.isPending} onClick={() => importar.mutate(undefined)}>
              {importar.isPending ? 'Importando…' : 'Importar de la radio'}
            </Button>
          </div>
        </div>
      )}

      {!sinAudios && (
        <div className="grid h-[calc(100vh-17rem)] min-h-[520px] overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-[230px_1fr]">
          {/* Barra lateral: carpetas */}
          <aside className="flex min-h-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
            <p className="flex items-center gap-1.5 px-4 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <FolderOpen className="h-3.5 w-3.5" /> Carpetas
            </p>
            <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 text-xs">
              <FilaCarpeta activa={vista === TODAS} nombre="Todas" cuenta={pistas.length} onClick={() => setVista(TODAS)} />
              <FilaCarpeta activa={vista === SIN} nombre="Sin carpeta" cuenta={pistas.filter((p) => !p.folder).length} onClick={() => setVista(SIN)} />
              {carpetas.map((c) => (
                <FilaCarpeta key={c} activa={vista === c} nombre={c} cuenta={cuentaDe(c)} onClick={() => setVista(c)} onQuitar={() => quitar(c)} />
              ))}
            </ul>
            <form className="flex gap-1.5 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); crear(); }}>
              <Input value={nuevaCarpeta} onChange={(e) => setNuevaCarpeta(e.target.value)} placeholder="Nueva carpeta" aria-label="Nombre de la nueva carpeta" className="h-8 text-xs" />
              <Button type="submit" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={!nuevaCarpeta.trim() || crearCarpeta.isPending} aria-label="Crear carpeta">
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </form>
          </aside>

          {/* Zona principal: migas, filtros, carpetas como iconos y audios */}
          <section className="flex min-h-0 min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
              {vista !== TODAS && (
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => setVista(TODAS)} aria-label="Volver a Todas">
                  ← Todas
                </Button>
              )}
              <p className="text-sm font-semibold">
                {vista === TODAS ? 'Todas' : <><span className="font-normal text-muted-foreground">Todas / </span>{etiquetaVista}</>}
                <span className="ml-2 text-xs font-normal text-muted-foreground">{visibles.length} audio{visibles.length === 1 ? '' : 's'}</span>
              </p>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Input placeholder="Buscar…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="h-8 w-52 text-xs" />
                <div role="group" aria-label="Filtro" className="inline-flex items-center gap-1 rounded-xl border border-border bg-secondary/50 p-1">
                  {([[false, 'Todos'], [true, 'Faltan datos']] as const).map(([valor, label]) => (
                    <button key={label} type="button" aria-pressed={soloFaltan === valor} onClick={() => setSoloFaltan(valor)}
                      className={cn('cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors', soloFaltan === valor ? 'bg-card font-semibold text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground')}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {seleccion.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-primary/30 bg-primary/5 px-4 py-2 text-xs">
                <span className="font-semibold">{seleccion.size} seleccionado{seleccion.size === 1 ? '' : 's'}</span>
                <Input list="archivos-carpetas" value={carpetaDestino} onChange={(e) => setCarpetaDestino(e.target.value)} placeholder="Mover a carpeta…" className="h-8 w-56 text-xs" />
                <datalist id="archivos-carpetas">{carpetas.map((c) => <option key={c} value={c} />)}</datalist>
                <Button type="button" size="sm" className="h-8 text-xs" disabled={mover.isPending} onClick={moverSeleccion}>Mover</Button>
                <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                <Input value={artistaNuevo} onChange={(e) => setArtistaNuevo(e.target.value)} placeholder="Artista para todos…" maxLength={120} className="h-8 w-48 text-xs" />
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={ponerArtista.isPending} onClick={ponerArtistaSeleccion}>
                  {artistaNuevo.trim() ? 'Poner artista' : 'Quitar artista'}
                </Button>
                {convertiblesSeleccion.length > 0 && (
                  <>
                    <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                    <SelectField value={mp3Seleccion} onChange={(e) => setMp3Seleccion(Number(e.target.value))} wrapperClassName="w-32" className="h-8" aria-label="Calidad del MP3">
                      {CALIDADES_MP3.filter((c) => c.kbps).map((c) => <option key={c.kbps} value={c.kbps}>MP3 {c.kbps} kbps</option>)}
                    </SelectField>
                    <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={convirtiendo} onClick={convertirSeleccion}>
                      {convirtiendo ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                      Convertir {convertiblesSeleccion.length} WAV/FLAC
                    </Button>
                  </>
                )}
                <button type="button" className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => setSeleccion(new Set())}>Quitar selección</button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {vista === TODAS && (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 p-4">
                  {carpetas.map((c) => (
                    <TarjetaCarpeta key={c} nombre={c} cuenta={cuentaDe(c)} onAbrir={() => setVista(c)} onQuitar={() => quitar(c)} />
                  ))}
                  <TarjetaCarpeta nombre="Sin carpeta" cuenta={pistas.filter((p) => !p.folder).length} onAbrir={() => setVista(SIN)} />
                </div>
              )}

              <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-y border-border/60 bg-secondary/30 text-left">
                    <th className="w-10 px-3 py-2"><span className="sr-only">Seleccionar</span></th>
                    <th className="px-3 py-2 font-medium">Audio</th>
                    <th className="px-3 py-2 font-medium">Artista</th>
                    <th className="hidden px-3 py-2 font-medium 2xl:table-cell">Álbum</th>
                    <th className="px-3 py-2 font-medium">Duración</th>
                    {vista === TODAS && <th className="px-3 py-2 font-medium">Carpeta</th>}
                    <th className="px-3 py-2 font-medium">Datos</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      {soloFaltan ? 'Todos los audios de esta vista tienen sus datos. ¡Bien!' : vista === TODAS ? 'Todavía no hay audios.' : 'Esta carpeta no tiene audios. Arrastra audios aquí o muévelos desde Todas.'}
                    </td></tr>
                  )}
                  {visibles.map((p) => {
                    const f = faltantes(p);
                    const titulo = tituloReal(p);
                    return (
                      <tr key={p.id} onClick={() => setAbierta(p)} className="cursor-pointer border-b border-border/40 hover:bg-muted/40">
                        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={`Seleccionar ${titulo ?? nombreDeArchivo(p)}`} checked={seleccion.has(p.id)} onChange={() => alternar(p.id)} className="cursor-pointer accent-primary" />
                        </td>
                        <td className="max-w-[300px] px-3 py-2.5">
                          {titulo ? <p className="truncate font-semibold">{titulo}</p> : <p className="truncate font-semibold text-red-400">Sin título · {p.title || nombreDeArchivo(p)}</p>}
                          <p className="truncate font-mono text-[11px] text-muted-foreground">{p.storageKey}</p>
                        </td>
                        <td className={cn('px-3 py-2.5', !p.artist && 'font-medium text-red-400')}>{p.artist || 'Falta artista'}</td>
                        <td className={cn('hidden px-3 py-2.5 2xl:table-cell', !p.album && 'text-muted-foreground')}>{p.album || '—'}</td>
                        <td className="px-3 py-2.5 font-mono text-muted-foreground">{duracion(p.durationSec)}</td>
                        {vista === TODAS && <td className="px-3 py-2.5 text-muted-foreground">{etiquetaCarpeta(p.folder)}</td>}
                        <td className="px-3 py-2.5">
                          {f.obligatorios.length > 0
                            ? <Badge variant="destructive" className="text-[10px]">Falta {f.obligatorios.join(' y ')}</Badge>
                            : <Badge variant="success" className="text-[10px]">Completo</Badge>}
                          {f.opcionales.length > 0 && <p className="mt-1 text-[10px] text-muted-foreground">sin {f.opcionales.join(', ')}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {abierta && <PistaMetadatosDialog key={abierta.id} pista={abierta} carpetas={carpetas} onClose={() => setAbierta(null)} />}
    </div>
  );
};

const FilaCarpeta: React.FC<{ activa: boolean; nombre: string; cuenta: number; onClick: () => void; onQuitar?: () => void }> = ({ activa, nombre, cuenta, onClick, onQuitar }) => (
  <li className="group flex items-center gap-1">
    <button type="button" onClick={onClick} className={cn('flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors', activa ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-secondary/50')}>
      <span className="truncate">{nombre}</span>
      <span className="text-[11px] text-muted-foreground">{cuenta}</span>
    </button>
    {onQuitar && (
      <button type="button" onClick={onQuitar} aria-label={`Quitar carpeta ${nombre}`} className="cursor-pointer rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:text-red-400 focus:opacity-100 group-hover:opacity-100">
        <Trash2 className="h-3 w-3" />
      </button>
    )}
  </li>
);

// Carpeta como icono: se abre con un clic (como en el Finder, con doble clic también)
const TarjetaCarpeta: React.FC<{ nombre: string; cuenta: number; onAbrir: () => void; onQuitar?: () => void }> = ({ nombre, cuenta, onAbrir, onQuitar }) => (
  <div className="group relative">
    <button type="button" onClick={onAbrir} onDoubleClick={onAbrir} className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border border-transparent p-4 text-center transition-colors hover:border-border hover:bg-secondary/40">
      <FolderOpen className="h-12 w-12 text-primary" strokeWidth={1.5} />
      <span className="w-full truncate text-xs font-semibold">{nombre}</span>
      <span className="text-[11px] text-muted-foreground">{cuenta} audio{cuenta === 1 ? '' : 's'}</span>
    </button>
    {onQuitar && (
      <button type="button" onClick={onQuitar} aria-label={`Quitar carpeta ${nombre}`} className="absolute right-1 top-1 cursor-pointer rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:text-red-400 focus:opacity-100 group-hover:opacity-100">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);
