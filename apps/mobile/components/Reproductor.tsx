import { useColores, useEstilos } from '@/lib/tema';
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { BotonCompartir } from '@/components/Compartir';
import { fuentes, type Paleta } from '@/lib/theme';
import { useRadio } from '@/lib/radio';
import { enlaceDe, type ScheduleItem, type Station } from '@/lib/types';

type Props = {
  emisora: Station;
  programaActual: ScheduleItem | null;
  enVivo: boolean;
};

const BOTON = 168;

/**
 * La emisora elegida: arriba su nombre y lo que suena, al centro el botón grande de escuchar
 * (con ondas mientras suena) y debajo el ecualizador y la calidad. El audio es el reproductor
 * global de la app (lib/radio): sigue sonando en otras pestañas, en segundo plano y con la
 * pantalla bloqueada. Sin enlace de audio, el botón queda deshabilitado.
 */
export function Reproductor({ emisora, programaActual, enVivo, escucharAlAbrir }: Props & { escucharAlAbrir?: boolean }) {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const radio = useRadio();
  const { calidad } = radio;
  const conAudio = enlaceDe(emisora, calidad).length > 0;
  const esta = radio.emisora?.slug === emisora.slug;
  const sonando = esta && radio.sonando;
  const cargando = esta && radio.cargando;

  // Lo que muestra la notificación del sistema: el programa del momento de la emisora que suena
  useEffect(() => {
    if (esta) radio.ponerInfo({ programa: programaActual?.programName ?? null, conductor: programaActual?.host ?? null, cancion: emisora.nowPlaying });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esta, programaActual?.programName, programaActual?.host, emisora.nowPlaying]);

  // Desde un aviso de «en vivo»: empieza a sonar al abrir
  useEffect(() => {
    if (escucharAlAbrir && conAudio && !sonando) radio.escuchar(emisora);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escucharAlAbrir, emisora.slug]);

  const alternar = () => {
    if (!conAudio) return;
    if (sonando || cargando) radio.detener();
    else radio.escuchar(emisora);
  };

  // Programa en su horario; si no hay, lo que anuncia la radio (título y artista del audio, como en la web)
  const cancion = emisora.nowPlaying?.trim() || null;
  const programa = programaActual?.programName ?? cancion;
  const estado = !conAudio ? 'Transmisión por confirmar' : cargando ? 'Conectando…' : sonando ? 'Sonando ahora' : 'Escuchar en vivo';
  const etiquetaBoton = !conAudio ? 'Transmisión por confirmar' : cargando ? 'Conectando, toca para cancelar' : sonando ? 'Detener' : `Escuchar ${emisora.name} en vivo`;

  return (
    <View style={styles.tarjeta}>
      {/* Cabecera: logo de la emisora, nombre, qué es y compartir */}
      <View style={styles.cabecera}>
        {emisora.imageUrl ? (
          <Image source={{ uri: emisora.imageUrl }} style={styles.logo} />
        ) : (
          <Image source={require('../assets/images/logo-marca.png')} style={styles.logo} />
        )}
        <View style={styles.cabeceraTextos}>
          <Text style={styles.nombre} numberOfLines={2}>
            {emisora.name}
          </Text>
          <View style={styles.subtitulo}>
            {enVivo ? (
              <View style={styles.pastilla}>
                <View style={styles.punto} />
                <Text style={styles.pastillaTexto}>En vivo</Text>
              </View>
            ) : null}
            <Text style={styles.genero} numberOfLines={1}>
              {emisora.isMain ? 'Señal principal' : emisora.genre || 'Radio'}
            </Text>
          </View>
        </View>
        <BotonCompartir
          contenido={{
            tipo: 'emisora',
            titulo: emisora.name,
            detalle: programa ? `Ahora: ${programa}` : emisora.description,
            ruta: `/emisora/${emisora.slug}`,
            imagen: emisora.imageUrl,
          }}
        />
      </View>
      <View style={styles.linea} />

      {/* Botón grande al centro */}
      <View style={styles.centro}>
        <Ondas activas={sonando} />
        <Pressable
          onPress={alternar}
          disabled={!conAudio}
          accessibilityRole="button"
          accessibilityLabel={etiquetaBoton}
          style={({ pressed }) => [styles.boton, !conAudio && styles.botonDeshabilitado, pressed && styles.botonPresionado]}>
          {cargando ? (
            <ActivityIndicator size="large" color={colores.sobreOro} />
          ) : (
            <Ionicons
              name={!conAudio ? 'time-outline' : sonando ? 'stop' : 'play'}
              size={sonando ? 56 : 68}
              color={conAudio ? colores.sobreOro : colores.niebla400}
              // El triángulo de play se ve corrido a la izquierda: se compensa
              style={!sonando && conAudio ? { marginLeft: 8 } : undefined}
            />
          )}
        </Pressable>
      </View>

      {/* Qué suena */}
      <View style={styles.ahora}>
        <View style={styles.estado}>
          <Ecualizador activo={sonando} />
          <Text style={[styles.estadoTexto, sonando && { color: colores.oro400 }]}>{estado}</Text>
        </View>
        {programa ? (
          <Text style={styles.programa} numberOfLines={2}>
            {programa}
          </Text>
        ) : (
          <Text style={styles.descripcion} numberOfLines={2}>
            {emisora.description}
          </Text>
        )}
        {programaActual?.host ? <Text style={styles.conductor}>con {programaActual.host}</Text> : null}
        {/* Con programa en horario, la canción va debajo */}
        {programaActual && cancion && cancion !== programaActual.programName ? (
          <View style={styles.cancion}>
            <Ionicons name="musical-notes" size={13} color={colores.niebla400} />
            <Text style={styles.cancionTexto} numberOfLines={1}>
              {cancion}
            </Text>
          </View>
        ) : null}
      </View>

      {emisora.hlsUrl ? (
        <View style={styles.calidades} accessibilityRole="radiogroup">
          {(
            [
              { id: 'auto', texto: 'Automática' },
              { id: 'alta', texto: 'Alta calidad' },
              { id: 'baja', texto: 'Red inestable' },
            ] as const
          ).map((op) => {
            const elegida = calidad === op.id;
            return (
              <Pressable
                key={op.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: elegida }}
                onPress={() => radio.cambiarCalidad(op.id)}
                style={[styles.calidad, elegida && styles.calidadElegida]}>
                <Text style={[styles.calidadTexto, elegida && styles.calidadTextoElegido]}>{op.texto}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Ondas que salen del botón mientras suena la radio (como una señal que se emite). */
function Ondas({ activas }: { activas: boolean }) {
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const c = useSharedValue(0);
  useEffect(() => {
    const ondas = [a, b, c];
    if (activas) {
      ondas.forEach((v, i) => {
        v.value = 0;
        v.value = withDelay(i * 800, withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1, false));
      });
    } else {
      ondas.forEach((v) => {
        cancelAnimation(v);
        v.value = withTiming(0, { duration: 300 });
      });
    }
  }, [activas, a, b, c]);
  return (
    <>
      <Onda valor={a} />
      <Onda valor={b} />
      <Onda valor={c} />
    </>
  );
}

function Onda({ valor }: { valor: SharedValue<number> }) {
  const styles = useEstilos(hacerStyles);
  const estilo = useAnimatedStyle(() => ({
    opacity: valor.value === 0 ? 0 : 0.55 * (1 - valor.value),
    transform: [{ scale: 1 + valor.value * 0.65 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.onda, estilo]} />;
}

/** Barras de ecualizador: se mueven mientras suena y quedan bajas cuando no. */
function Ecualizador({ activo }: { activo: boolean }) {
  const styles = useEstilos(hacerStyles);
  return (
    <View style={styles.ecualizador} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[460, 320, 540, 380].map((duracion, i) => (
        <Barra key={i} activo={activo} duracion={duracion} />
      ))}
    </View>
  );
}

function Barra({ activo, duracion }: { activo: boolean; duracion: number }) {
  const styles = useEstilos(hacerStyles);
  const alto = useSharedValue(0.25);
  useEffect(() => {
    if (activo) {
      alto.value = withRepeat(
        withSequence(withTiming(1, { duration: duracion, easing: Easing.inOut(Easing.quad) }), withTiming(0.2, { duration: duracion, easing: Easing.inOut(Easing.quad) })),
        -1,
        true,
      );
    } else {
      cancelAnimation(alto);
      alto.value = withTiming(0.25, { duration: 250 });
    }
  }, [activo, duracion, alto]);
  const estilo = useAnimatedStyle(() => ({ height: 3 + alto.value * 13 }));
  return <Animated.View style={[styles.barra, activo && styles.barraActiva, estilo]} />;
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  tarjeta: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 20,
    gap: 18,
    backgroundColor: colores.noche850,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
    overflow: 'hidden',
  },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: colores.borde, backgroundColor: colores.noche900 },
  cabeceraTextos: { flex: 1, gap: 4 },
  nombre: { fontFamily: fuentes.tituloFuerte, fontSize: 20, lineHeight: 24, color: colores.niebla100 },
  subtitulo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  genero: { flexShrink: 1, color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 13 },
  pastilla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(226, 169, 39, 0.14)',
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  punto: { width: 6, height: 6, borderRadius: 3, backgroundColor: colores.oro400 },
  pastillaTexto: { color: colores.oro200, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  linea: { height: 1, backgroundColor: colores.bordeSuave, marginHorizontal: -18 },
  centro: { height: BOTON + 64, alignItems: 'center', justifyContent: 'center' },
  onda: {
    position: 'absolute',
    width: BOTON,
    height: BOTON,
    borderRadius: BOTON / 2,
    borderWidth: 2,
    borderColor: colores.oro500,
  },
  boton: {
    width: BOTON,
    height: BOTON,
    borderRadius: BOTON / 2,
    backgroundColor: colores.oro500,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 6,
    borderColor: 'rgba(246, 227, 184, 0.35)',
    shadowColor: colores.oro500,
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  botonDeshabilitado: { backgroundColor: colores.noche700, borderColor: colores.bordeSuave, shadowOpacity: 0, elevation: 0 },
  botonPresionado: { transform: [{ scale: 0.96 }], backgroundColor: colores.oro400 },
  ahora: { alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  estado: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  estadoTexto: { color: colores.niebla400, fontFamily: fuentes.cuerpoFuerte, fontSize: 13, letterSpacing: 1.2, textTransform: 'uppercase' },
  ecualizador: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 16 },
  barra: { width: 3, borderRadius: 2, backgroundColor: colores.noche600 },
  barraActiva: { backgroundColor: colores.oro400 },
  programa: { color: colores.niebla100, fontFamily: fuentes.titulo, fontSize: 20, lineHeight: 25, textAlign: 'center' },
  descripcion: { color: colores.niebla300, fontFamily: fuentes.cuerpo, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  conductor: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 14 },
  cancion: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  cancionTexto: { flexShrink: 1, color: colores.niebla400, fontFamily: fuentes.cuerpo, fontSize: 13 },
  calidades: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  calidad: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
  },
  calidadElegida: { backgroundColor: 'rgba(226, 169, 39, 0.14)', borderColor: colores.oro500 },
  calidadTexto: { color: colores.niebla400, fontSize: 12, fontFamily: fuentes.cuerpoMedio },
  calidadTextoElegido: { color: colores.oro200 },
});
