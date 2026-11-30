import { execFile } from 'node:child_process';
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { config } from './config.js';
import { EXTENSIONES } from './tracks.js';

/**
 * Volumen parejo entre audios (como la «normalización» de AzuraCast).
 *
 * Cada audio se mide UNA vez con ffmpeg (EBU R128, sonoridad integrada en LUFS), en segundo plano y de a uno,
 * con prioridad baja. El resultado va a config/volumen.txt, que Liquidsoap lee en caliente: al pedir un audio
 * le aplica la ganancia que lo lleva al objetivo (-16 LUFS). Un audio que todavía no se midió suena como está.
 *
 * Formato de volumen.txt:
 *   #objetivo<TAB>-16
 *   ruta en Liquidsoap<TAB>LUFS integrado<TAB>tamaño<TAB>fecha de modificación (ms)
 */

/** Sonoridad a la que se llevan todos los audios (la de las plataformas de streaming). */
export const OBJETIVO_LUFS = -16;

const RUTA_LIQUIDSOAP = process.env.LIQUIDSOAP_MUSIC_DIR ?? '/music';
const archivoVolumen = () => path.join(config.configDir, 'volumen.txt');

type Medida = { lufs: number; tamano: number; mtime: number };
const medidas = new Map<string, Medida>();
let pendientes = 0;
let midiendo: string | null = null;
let cargado = false;

async function cargar() {
  if (cargado) return;
  cargado = true;
  try {
    const texto = await readFile(archivoVolumen(), 'utf8');
    for (const linea of texto.split('\n')) {
      if (!linea || linea.startsWith('#')) continue;
      const [ruta, lufs, tamano, mtime] = linea.split('\t');
      if (ruta && Number.isFinite(Number(lufs))) medidas.set(ruta, { lufs: Number(lufs), tamano: Number(tamano), mtime: Number(mtime) });
    }
  } catch {
    /* todavía no hay mediciones */
  }
}

async function guardar() {
  const lineas = [`#objetivo\t${OBJETIVO_LUFS}`, ...[...medidas].map(([ruta, m]) => `${ruta}\t${m.lufs.toFixed(1)}\t${m.tamano}\t${m.mtime}`)];
  const tmp = `${archivoVolumen()}.tmp`;
  await writeFile(tmp, lineas.join('\n') + '\n');
  await rename(tmp, archivoVolumen());
}

/** Todos los audios de la biblioteca (una carpeta por estación o carpeta compartida). */
async function audiosEnDisco(): Promise<{ ruta: string; archivo: string; tamano: number; mtime: number }[]> {
  const res: { ruta: string; archivo: string; tamano: number; mtime: number }[] = [];
  let carpetas: string[] = [];
  try {
    carpetas = (await readdir(config.musicDir, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
  } catch {
    return res;
  }
  for (const carpeta of carpetas) {
    let nombres: string[] = [];
    try {
      nombres = await readdir(path.join(config.musicDir, carpeta));
    } catch {
      continue;
    }
    for (const nombre of nombres) {
      if (nombre.startsWith('.') || !EXTENSIONES.includes(path.extname(nombre).toLowerCase())) continue;
      const archivo = path.join(config.musicDir, carpeta, nombre);
      try {
        const s = await stat(archivo);
        if (s.isFile()) res.push({ ruta: `${RUTA_LIQUIDSOAP}/${carpeta}/${nombre}`, archivo, tamano: s.size, mtime: Math.round(s.mtimeMs) });
      } catch {
        /* se borró mientras se recorría */
      }
    }
  }
  return res;
}

/** Sonoridad integrada (LUFS) de un audio, o null si no se pudo medir o es silencio. */
export async function medirLufs(archivo: string): Promise<number | null> {
  try {
    const { stderr } = await promisify(execFile)(
      'nice',
      ['-n', '19', 'ffmpeg', '-nostdin', '-hide_banner', '-nostats', '-i', archivo, '-map', '0:a:0', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'],
      { timeout: 15 * 60_000, maxBuffer: 4 * 1024 * 1024 },
    );
    // Resumen final de ebur128: «Integrated loudness: I: -23.4 LUFS»
    const m = /Integrated loudness:\s*I:\s*(-?[\d.]+|-inf)\s*LUFS/i.exec(stderr);
    const valor = m ? Number(m[1]) : NaN;
    // -70 es el piso del medidor: silencio o audio vacío (no se le da ganancia)
    return Number.isFinite(valor) && valor > -70 ? valor : null;
  } catch {
    return null;
  }
}

/** Una pasada: quita lo que ya no existe y mide lo nuevo o modificado (de a uno). */
async function pasada() {
  await cargar();
  const audios = await audiosEnDisco();
  const enDisco = new Set(audios.map((a) => a.ruta));
  let cambios = false;
  for (const ruta of medidas.keys()) {
    if (!enDisco.has(ruta)) {
      medidas.delete(ruta);
      cambios = true;
    }
  }
  const porMedir = audios.filter((a) => {
    const m = medidas.get(a.ruta);
    return !m || m.tamano !== a.tamano || m.mtime !== a.mtime;
  });
  pendientes = porMedir.length;
  if (cambios) await guardar();
  for (const a of porMedir) {
    midiendo = a.ruta;
    const lufs = await medirLufs(a.archivo);
    // Sin medida (silencio o archivo dañado) se anota igual con -70 para no volver a medirlo en cada pasada
    medidas.set(a.ruta, { lufs: lufs ?? -70, tamano: a.tamano, mtime: a.mtime });
    pendientes -= 1;
    await guardar();
  }
  midiendo = null;
}

/** Arranca el medidor: una pasada al iniciar y luego cada 2 minutos (los audios nuevos se miden solos). */
export function iniciarMedidorDeVolumen() {
  let ocupado = false;
  const correr = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      await pasada();
    } catch (err) {
      console.error('Volumen: no se pudo medir la biblioteca', err);
    } finally {
      ocupado = false;
    }
  };
  setTimeout(correr, 5_000);
  setInterval(correr, 2 * 60_000);
}

/** Estado del medidor y la sonoridad de los audios de una carpeta (para el panel). */
export async function estadoVolumen(carpeta?: string) {
  await cargar();
  const prefijo = carpeta ? `${RUTA_LIQUIDSOAP}/${carpeta}/` : null;
  const lista = [...medidas].filter(([ruta, m]) => m.lufs > -70 && (!prefijo || ruta.startsWith(prefijo)));
  return {
    objetivo: OBJETIVO_LUFS,
    medidos: medidas.size,
    pendientes,
    midiendo: midiendo ? path.basename(midiendo) : null,
    audios: prefijo ? Object.fromEntries(lista.map(([ruta, m]) => [path.basename(ruta), m.lufs])) : undefined,
  };
}

/** Lo que sale al aire (lo escribe Liquidsoap cada segundo en ahora/<slug>.vol). */
export async function volumenAlAire(slug: string) {
  try {
    const [corto, momentaneo, pista, en, vivo] = (await readFile(path.join(config.configDir, 'ahora', `${slug}.vol`), 'utf8')).trim().split('\t');
    const n = (v: string | undefined) => {
      const x = Number(v);
      // Silencio: Liquidsoap da -inf (o valores muy bajos)
      return Number.isFinite(x) && x > -70 ? Math.round(x * 10) / 10 : null;
    };
    const cuando = Number(en);
    // Si el dato tiene más de 10 s, la emisora no está sonando (proceso detenido o apagada)
    const fresco = Number.isFinite(cuando) && Date.now() / 1000 - cuando < 10;
    return { objetivo: OBJETIVO_LUFS, corto: fresco ? n(corto) : null, momentaneo: fresco ? n(momentaneo) : null, pista: fresco ? n(pista) : null, actualizado: fresco ? cuando : null, locutor: fresco && vivo?.trim() === '1' };
  } catch {
    return { objetivo: OBJETIVO_LUFS, corto: null, momentaneo: null, pista: null, actualizado: null, locutor: false };
  }
}
