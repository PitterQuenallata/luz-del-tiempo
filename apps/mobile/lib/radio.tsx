import Constants, { ExecutionEnvironment } from 'expo-constants';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { enlaceDe, type Calidad, type Station } from '@/lib/types';

/**
 * Reproductor de la radio para TODA la app (no solo la pestaña Radio):
 * - sigue sonando al cambiar de pestaña, con la pantalla bloqueada y con la app en segundo plano;
 * - muestra los controles del sistema (notificación de Android y pantalla de bloqueo de iOS/Android)
 *   con la emisora y el programa;
 * - la radio es en vivo: no hay pausa. «Detener» corta, y al volver a escuchar se reconecta al directo
 *   (no queda atrasada). El botón de pausa que dibuja el sistema en la notificación también detiene.
 */

/** programa/conductor: de la programación; cancion: lo que anuncia la radio (título y artista del AutoDJ) */
type Info = { programa: string | null; conductor: string | null; cancion?: string | null };

type Radio = {
  /** Emisora que suena o que sonó por última vez */
  emisora: Station | null;
  sonando: boolean;
  cargando: boolean;
  calidad: Calidad;
  info: Info;
  cambiarCalidad: (c: Calidad) => void;
  escuchar: (emisora: Station) => void;
  detener: () => void;
  /** Programa y conductor del momento (los pone la pestaña Radio con la programación) */
  ponerInfo: (info: Info) => void;
};

const Contexto = createContext<Radio | null>(null);

// Los controles del sistema necesitan el servicio de audio que agrega el build de la app (APK / dev build).
// Expo Go no lo trae (falla con «service binding failed») y la web no los tiene: ahí la radio suena sin ellos.
const conControlesDelSistema = Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export function RadioProvider({ children }: { children: ReactNode }) {
  const reproductor = useAudioPlayer(null);
  const estado = useAudioPlayerStatus(reproductor);
  const [emisora, setEmisora] = useState<Station | null>(null);
  const [calidad, setCalidad] = useState<Calidad>('auto');
  const [info, setInfo] = useState<Info>({ programa: null, conductor: null, cancion: null });
  const [activa, setActiva] = useState(false);
  const enControles = useRef(false);

  // Sonar en silencio (iOS), en segundo plano y sin mezclarse con otras apps de audio
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => undefined);
  }, []);

  const metadatos = useCallback(
    (e: Station, i: Info) => ({
      title: i.programa ?? i.cancion ?? e.nowPlaying ?? e.name,
      artist: i.programa ? `${e.name}${i.conductor ? ` · ${i.conductor}` : ''}` : e.name,
      albumTitle: 'Radio en vivo',
      artworkUrl: e.imageUrl ?? undefined,
    }),
    [],
  );

  const escuchar = useCallback(
    (e: Station) => {
      const enlace = enlaceDe(e, calidad);
      if (!enlace) return;
      // Siempre una conexión nueva: entra al directo (también si era la misma emisora)
      reproductor.replace({ uri: enlace });
      reproductor.play();
      setEmisora(e);
      setActiva(true);
      if (conControlesDelSistema) try {
        // Notificación multimedia y pantalla de bloqueo. En Android esto mantiene el servicio en primer plano:
        // es lo que evita que el sistema corte la radio al bloquear el teléfono.
        reproductor.setActiveForLockScreen(true, metadatos(e, info), { showSeekForward: false, showSeekBackward: false });
        enControles.current = true;
      } catch {
        /* sin controles del sistema (p. ej. en la web): la radio igual suena */
      }
    },
    [calidad, info, metadatos, reproductor],
  );

  const detener = useCallback(() => {
    reproductor.pause();
    setActiva(false);
    if (enControles.current) {
      try {
        reproductor.clearLockScreenControls();
      } catch {
        /* nada que quitar */
      }
      enControles.current = false;
    }
  }, [reproductor]);

  // Cambiar la calidad mientras suena: se reconecta con la nueva
  const cambiarCalidad = useCallback(
    (c: Calidad) => {
      setCalidad(c);
      if (activa && emisora) {
        const enlace = enlaceDe(emisora, c);
        if (enlace) {
          reproductor.replace({ uri: enlace });
          reproductor.play();
        }
      }
    },
    [activa, emisora, reproductor],
  );

  // La radio es en vivo: no hay pausa. Si se pausa desde fuera de la app (botón de la notificación o de la
  // pantalla de bloqueo, una llamada, otro audio), cuenta como Detener: corta y quita la notificación.
  // Al volver a escuchar desde la app se reconecta al directo (no queda atrasada).
  const sonabaAntes = useRef(false);
  useEffect(() => {
    const ahora = estado.playing;
    if (activa && sonabaAntes.current && !ahora && estado.isLoaded && !estado.isBuffering) detener();
    sonabaAntes.current = ahora;
  }, [activa, estado.playing, estado.isLoaded, estado.isBuffering, detener]);

  // Programa nuevo: se actualiza lo que muestra la notificación
  useEffect(() => {
    if (!emisora || !enControles.current) return;
    try {
      reproductor.updateLockScreenMetadata(metadatos(emisora, info));
    } catch {
      /* sin controles del sistema */
    }
  }, [emisora, info, metadatos, reproductor]);

  const ponerInfo = useCallback((i: Info) => {
    setInfo((a) => (a.programa === i.programa && a.conductor === i.conductor && a.cancion === i.cancion ? a : i));
  }, []);

  const valor = useMemo<Radio>(
    () => ({
      emisora,
      sonando: activa && estado.playing,
      cargando: activa && !estado.playing && (estado.isBuffering || !estado.isLoaded),
      calidad,
      info,
      cambiarCalidad,
      escuchar,
      detener,
      ponerInfo,
    }),
    [emisora, activa, estado.playing, estado.isBuffering, estado.isLoaded, calidad, info, cambiarCalidad, escuchar, detener, ponerInfo],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useRadio(): Radio {
  const r = useContext(Contexto);
  if (!r) throw new Error('useRadio debe usarse dentro de <RadioProvider>');
  return r;
}
