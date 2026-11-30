import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Cuerpo, Etiqueta, Titulo } from '@/components/ui/Tipo';
import { colores, fuentes } from '@/lib/theme';
import { useRadio } from '@/lib/radio';
import { enlaceDe, type ScheduleItem, type Station } from '@/lib/types';

type Props = {
  emisora: Station;
  programaActual: ScheduleItem | null;
  enVivo: boolean;
};

/**
 * Tarjeta de la emisora elegida. El audio es el reproductor global de la app (lib/radio): sigue sonando
 * en otras pestañas, en segundo plano y con la pantalla bloqueada. Sin enlace de audio, el botón queda deshabilitado.
 */
export function Reproductor({ emisora, programaActual, enVivo, escucharAlAbrir }: Props & { escucharAlAbrir?: boolean }) {
  const radio = useRadio();
  const { calidad } = radio;
  const conAudio = enlaceDe(emisora, calidad).length > 0;
  const esta = radio.emisora?.slug === emisora.slug;
  const sonando = esta && radio.sonando;
  const cargando = esta && radio.cargando;

  // Lo que muestra la notificación del sistema: el programa del momento de la emisora que suena
  useEffect(() => {
    if (esta) radio.ponerInfo({ programa: programaActual?.programName ?? null, conductor: programaActual?.host ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esta, programaActual?.programName, programaActual?.host]);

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

  const etiquetaBoton = !conAudio ? 'Transmisión por confirmar' : cargando ? 'Conectando…' : sonando ? 'Detener' : 'Escuchar en vivo';

  return (
    <LinearGradient
      colors={['#0f1c3a', '#17337a', '#0f1c3a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.tarjeta}>
      {emisora.imageUrl ? <Image source={{ uri: emisora.imageUrl }} style={styles.fondo} /> : null}

      <View style={styles.cabecera}>
        {enVivo ? (
          <View style={styles.pastilla}>
            <View style={styles.punto} />
            <Text style={styles.pastillaTexto}>En vivo</Text>
          </View>
        ) : (
          <Etiqueta>{emisora.isMain ? 'Señal principal' : emisora.genre}</Etiqueta>
        )}
      </View>

      <View style={styles.textos}>
        <Titulo style={styles.nombre}>{emisora.name}</Titulo>
        <Cuerpo style={styles.programa}>{programaActual?.programName ?? emisora.nowPlaying ?? emisora.description}</Cuerpo>
        {programaActual?.host ? <Etiqueta>{programaActual.host}</Etiqueta> : null}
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

      <Pressable
        onPress={alternar}
        disabled={!conAudio}
        accessibilityRole="button"
        accessibilityLabel={etiquetaBoton}
        style={({ pressed }) => [styles.boton, !conAudio && styles.botonDeshabilitado, pressed && styles.botonPresionado]}>
        {cargando ? (
          <ActivityIndicator color={colores.noche900} />
        ) : (
          <Ionicons name={!conAudio ? 'time-outline' : sonando ? 'stop' : 'play'} size={20} color={conAudio ? colores.noche900 : colores.niebla100} />
        )}
        <Text style={[styles.botonTexto, !conAudio && styles.botonTextoDeshabilitado]}>{etiquetaBoton}</Text>
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    borderRadius: 22,
    padding: 20,
    gap: 18,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
    overflow: 'hidden',
  },
  fondo: { ...StyleSheet.absoluteFill, opacity: 0.18 },
  cabecera: { flexDirection: 'row', alignItems: 'center' },
  calidades: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  calidad: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  calidadElegida: { backgroundColor: 'rgba(255,255,255,0.18)', borderColor: '#ffffff' },
  calidadTexto: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  calidadTextoElegido: { color: '#ffffff', fontWeight: '700' },
  pastilla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(7, 13, 26, 0.55)',
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
  },
  punto: { width: 7, height: 7, borderRadius: 4, backgroundColor: colores.oro400 },
  pastillaTexto: { color: colores.oro200, fontFamily: fuentes.cuerpoMedio, fontSize: 13 },
  textos: { gap: 6 },
  nombre: { fontFamily: fuentes.tituloFuerte, fontSize: 30, lineHeight: 34, color: colores.niebla100 },
  programa: { color: colores.niebla100, fontSize: 17, fontFamily: fuentes.cuerpoFuerte },
  boton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: colores.oro500,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  botonDeshabilitado: { backgroundColor: colores.noche700 },
  botonPresionado: { backgroundColor: colores.oro400, transform: [{ scale: 0.98 }] },
  botonTexto: { color: colores.noche900, fontFamily: fuentes.cuerpoFuerte, fontSize: 16 },
  botonTextoDeshabilitado: { color: colores.niebla100 },
});
