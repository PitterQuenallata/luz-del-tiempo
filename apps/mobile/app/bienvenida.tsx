import { useColores, useEstilos } from '@/lib/tema';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CLAVE_BIENVENIDA } from '@/lib/bienvenida';
import { registrarAvisosPush } from '@/lib/push';
import { fuentes, radios, type Paleta, oscuro } from '@/lib/theme';

/**
 * Recorrido de bienvenida (una sola vez). Cada paso muestra una pieza real de la app
 * (reproductor, actividad, aviso) en lugar de íconos sueltos. En el último se piden los avisos.
 */
type Paso = { clave: string; etiqueta: string; titulo: string; texto: string; Ilustracion: () => React.ReactElement };

const PASOS: Paso[] = [
  {
    clave: 'inicio',
    etiqueta: 'Ministerio La Luz del Tiempo',
    titulo: 'La radio y el ministerio, en tu bolsillo',
    texto: 'Escucha la radio en vivo, lee las noticias y entérate de las actividades, todo en un solo lugar.',
    Ilustracion: Portada,
  },
  {
    clave: 'radio',
    etiqueta: 'Radio',
    titulo: 'Sigue sonando aunque bloquees el teléfono',
    texto: 'Toca el botón del centro y elige una emisora. La controlas desde la pantalla de bloqueo, la barra de notificaciones o el mini reproductor.',
    Ilustracion: TarjetaRadio,
  },
  {
    clave: 'agenda',
    etiqueta: 'Agenda',
    titulo: 'Reserva tu lugar en las actividades',
    texto: 'Abre una actividad, mira la fecha y el lugar, y escribe tu nombre y teléfono para inscribirte.',
    Ilustracion: TarjetaActividad,
  },
  {
    clave: 'avisos',
    etiqueta: 'Avisos',
    titulo: 'Entérate cuando empieza un programa en vivo',
    texto: 'Te avisamos cada vez que alguien transmite en vivo. Las noticias y la agenda las eliges tú desde la campana.',
    Ilustracion: AvisoBloqueo,
  },
];

export default function Bienvenida() {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [indice, setIndice] = useState(0);
  const lista = useRef<FlatList<Paso>>(null);
  const ultima = indice === PASOS.length - 1;

  const terminar = async (conAvisos: boolean) => {
    await AsyncStorage.setItem(CLAVE_BIENVENIDA, '1').catch(() => undefined);
    // El permiso de avisos se pide aquí, después de explicar para qué sirve (no al abrir la app)
    if (conAvisos) await registrarAvisosPush().catch(() => undefined);
    router.replace('/(tabs)');
  };

  const ir = (i: number) => lista.current?.scrollToIndex({ index: i, animated: true });

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.fondo, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <LinearGradient colors={['rgba(226,169,39,0.16)', 'rgba(11,19,36,0)']} style={styles.brillo} pointerEvents="none" />

        {/* Progreso: un segmento por paso */}
        <View style={styles.cabecera}>
          <View style={styles.progreso} accessibilityLabel={`Paso ${indice + 1} de ${PASOS.length}`}>
            {PASOS.map((p, i) => (
              <View key={p.clave} style={[styles.segmento, i <= indice && styles.segmentoActivo]} />
            ))}
          </View>
          {!ultima ? (
            <Pressable onPress={() => terminar(false)} hitSlop={10} accessibilityRole="button">
              <Text style={styles.saltar}>Saltar</Text>
            </Pressable>
          ) : null}
        </View>

        <FlatList
          ref={lista}
          data={PASOS}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(p) => p.clave}
          onMomentumScrollEnd={(e) => setIndice(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={[styles.paso, { width }]}>
              <View style={styles.escena}>
                <item.Ilustracion />
              </View>
              <View style={styles.textos}>
                <Text style={styles.etiqueta}>{item.etiqueta}</Text>
                <Text style={styles.titulo}>{item.titulo}</Text>
                <Text style={styles.texto}>{item.texto}</Text>
              </View>
            </View>
          )}
        />

        <View style={styles.acciones}>
          {indice > 0 ? (
            <Pressable onPress={() => ir(indice - 1)} style={styles.atras} accessibilityRole="button" accessibilityLabel="Paso anterior">
              <Ionicons name="arrow-back" size={20} color={colores.niebla100} />
            </Pressable>
          ) : null}
          {ultima ? (
            <View style={styles.finales}>
              <Pressable onPress={() => terminar(true)} style={({ pressed }) => [styles.boton, pressed && styles.botonPresionado]} accessibilityRole="button">
                <Text style={styles.botonTexto}>Activar avisos y empezar</Text>
              </Pressable>
              <Pressable onPress={() => terminar(false)} hitSlop={8} accessibilityRole="button">
                <Text style={styles.ahoraNo}>Ahora no</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => ir(indice + 1)} style={({ pressed }) => [styles.boton, styles.botonFlex, pressed && styles.botonPresionado]} accessibilityRole="button">
              <Text style={styles.botonTexto}>Siguiente</Text>
              <Ionicons name="arrow-forward" size={18} color={colores.sobreOro} />
            </Pressable>
          )}
        </View>
      </View>
    </>
  );
}

// ---------- Ilustraciones: piezas de la app ----------

function Portada() {
  const ilus = useEstilos(hacerIlus);
  return (
    <View style={ilus.portada}>
      <View style={ilus.aro3} />
      <View style={ilus.aro2} />
      <View style={ilus.aro1}>
        <Image source={require('../assets/images/logo-marca.png')} style={ilus.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
      </View>
    </View>
  );
}

// La tarjeta de ejemplo es siempre azul noche (como la de la radio): sus textos usan la paleta oscura en los dos temas

function TarjetaRadio() {
  const colores = useColores();
  const ilus = useEstilos(hacerIlus);
  const ilusFija = useMemo(() => hacerIlus(oscuro), []);
  return (
    <View style={ilus.pila}>
      <LinearGradient colors={['#0f1c3a', '#17337a', '#0f1c3a']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={ilus.radio}>
        <View style={ilusFija.pastilla}>
          <View style={ilusFija.puntoVivo} />
          <Text style={ilusFija.pastillaTexto}>En vivo</Text>
        </View>
        <Text style={ilusFija.radioNombre}>Luz del Tiempo</Text>
        <Text style={ilusFija.radioPrograma}>Mañanas de esperanza</Text>
        <View style={ilusFija.ondas}>
          {[10, 22, 14, 30, 18, 26, 12, 20, 28, 16, 24, 11].map((h, i) => (
            <View key={i} style={[ilusFija.onda, { height: h }]} />
          ))}
        </View>
        <View style={ilusFija.radioBoton}>
          <Ionicons name="stop" size={16} color={colores.sobreOro} />
          <Text style={ilusFija.radioBotonTexto}>Detener</Text>
        </View>
      </LinearGradient>
      {/* Mini reproductor, como aparece sobre la barra de abajo */}
      <View style={ilus.mini}>
        <View style={ilus.miniPortada} />
        <View style={{ flex: 1 }}>
          <Text style={ilus.miniEstado}>EN VIVO</Text>
          <Text style={ilus.miniTitulo}>Mañanas de esperanza</Text>
        </View>
        <View style={ilus.miniBoton}>
          <Ionicons name="stop" size={12} color={colores.sobreOro} />
        </View>
      </View>
    </View>
  );
}

function TarjetaActividad() {
  const ilus = useEstilos(hacerIlus);
  return (
    <View style={ilus.actividad}>
      <View style={ilus.actividadCabecera}>
        <View style={ilus.fecha}>
          <Text style={ilus.fechaMes}>SÁB</Text>
          <Text style={ilus.fechaDia}>14</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={ilus.actividadTipo}>Retiro · Jóvenes</Text>
          <Text style={ilus.actividadTitulo}>Retiro de jóvenes</Text>
          <Text style={ilus.actividadDato}>9:00 · Templo central</Text>
        </View>
      </View>
      <View style={ilus.cupos}>
        <View style={ilus.cuposBarra}>
          <View style={[ilus.cuposRelleno, { width: '68%' }]} />
        </View>
        <Text style={ilus.cuposTexto}>Quedan 16 lugares</Text>
      </View>
      <View style={ilus.inscribir}>
        <Text style={ilus.inscribirTexto}>Inscribirme</Text>
      </View>
    </View>
  );
}

function AvisoBloqueo() {
  const ilus = useEstilos(hacerIlus);
  return (
    <View style={ilus.telefono}>
      <Text style={ilus.hora}>9:41</Text>
      <Text style={ilus.dia}>domingo 30 de noviembre</Text>
      <View style={ilus.aviso}>
        <View style={ilus.avisoCabecera}>
          <Image source={require('../assets/images/icon.png')} style={ilus.avisoIcono} />
          <Text style={ilus.avisoApp}>LA LUZ DEL TIEMPO</Text>
          <Text style={ilus.avisoAhora}>ahora</Text>
        </View>
        <Text style={ilus.avisoTitulo}>En vivo: Mañanas de esperanza</Text>
        <Text style={ilus.avisoTexto}>Transmisión en vivo en Luz del Tiempo. Toca para escuchar.</Text>
      </View>
      <View style={[ilus.aviso, ilus.avisoAtras]}>
        <Text style={ilus.avisoTitulo}>Nueva actividad en la agenda</Text>
      </View>
    </View>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.noche900 },
  brillo: { position: 'absolute', top: 0, left: 0, right: 0, height: 420 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, minHeight: 32 },
  progreso: { flex: 1, flexDirection: 'row', gap: 6 },
  segmento: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colores.noche600 },
  segmentoActivo: { backgroundColor: colores.oro500 },
  saltar: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 15 },
  paso: { flex: 1, paddingHorizontal: 24 },
  escena: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  textos: { gap: 10, paddingBottom: 24 },
  etiqueta: { color: colores.oro400, fontFamily: fuentes.cuerpoFuerte, fontSize: 13, letterSpacing: 1.2, textTransform: 'uppercase' },
  titulo: { color: colores.niebla100, fontFamily: fuentes.tituloFuerte, fontSize: 30, lineHeight: 35 },
  texto: { color: colores.niebla200, fontFamily: fuentes.cuerpo, fontSize: 16, lineHeight: 24 },
  acciones: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 24 },
  atras: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: colores.bordeSuave, alignItems: 'center', justifyContent: 'center' },
  finales: { flex: 1, gap: 14, alignItems: 'center' },
  boton: { height: 52, borderRadius: radios.boton, backgroundColor: colores.oro500, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24, alignSelf: 'stretch' },
  botonFlex: { flex: 1 },
  botonPresionado: { backgroundColor: colores.oro400, transform: [{ scale: 0.98 }] },
  botonTexto: { color: colores.sobreOro, fontFamily: fuentes.cuerpoFuerte, fontSize: 16 },
  ahoraNo: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 15 },
});

const hacerIlus = (colores: Paleta) =>
  StyleSheet.create({
  // Portada: logo con anillos de luz
  portada: { width: 260, height: 260, alignItems: 'center', justifyContent: 'center' },
  aro3: { position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 1, borderColor: 'rgba(226,169,39,0.10)' },
  aro2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 1, borderColor: 'rgba(226,169,39,0.22)' },
  aro1: { width: 140, height: 140, borderRadius: 70, backgroundColor: colores.noche800, borderWidth: 1, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 96, height: 96 },
  // Radio
  pila: { width: '100%', maxWidth: 340, gap: 14 },
  radio: { borderRadius: 22, padding: 18, gap: 8, borderWidth: 1, borderColor: colores.bordeSuave },
  pastilla: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: 'rgba(7,13,26,0.55)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  puntoVivo: { width: 7, height: 7, borderRadius: 4, backgroundColor: colores.oro400 },
  pastillaTexto: { color: colores.oro200, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  radioNombre: { color: colores.niebla100, fontFamily: fuentes.tituloFuerte, fontSize: 24, marginTop: 4 },
  radioPrograma: { color: colores.niebla200, fontFamily: fuentes.cuerpoFuerte, fontSize: 15 },
  ondas: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 32, marginVertical: 6 },
  onda: { width: 5, borderRadius: 3, backgroundColor: 'rgba(240,195,90,0.75)' },
  radioBoton: { height: 42, borderRadius: 12, backgroundColor: colores.oro500, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  radioBotonTexto: { color: colores.sobreOro, fontFamily: fuentes.cuerpoFuerte, fontSize: 14 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 16, backgroundColor: colores.noche800, borderWidth: 1, borderColor: colores.borde, marginHorizontal: 18 },
  miniPortada: { width: 34, height: 34, borderRadius: 10, backgroundColor: colores.noche600 },
  miniEstado: { color: colores.oro400, fontFamily: fuentes.cuerpoMedio, fontSize: 10, letterSpacing: 0.4 },
  miniTitulo: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 13 },
  miniBoton: { width: 28, height: 28, borderRadius: 14, backgroundColor: colores.oro500, alignItems: 'center', justifyContent: 'center' },
  // Actividad
  actividad: { width: '100%', maxWidth: 340, borderRadius: 22, padding: 18, gap: 16, backgroundColor: colores.noche800, borderWidth: 1, borderColor: colores.bordeSuave },
  actividadCabecera: { flexDirection: 'row', gap: 14 },
  fecha: { width: 58, borderRadius: 14, backgroundColor: colores.noche700, alignItems: 'center', paddingVertical: 8 },
  fechaMes: { color: colores.oro400, fontFamily: fuentes.cuerpoFuerte, fontSize: 12, letterSpacing: 1 },
  fechaDia: { color: colores.niebla100, fontFamily: fuentes.tituloFuerte, fontSize: 26 },
  actividadTipo: { color: colores.oro400, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  actividadTitulo: { color: colores.niebla100, fontFamily: fuentes.tituloFuerte, fontSize: 19 },
  actividadDato: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 13 },
  cupos: { gap: 6 },
  cuposBarra: { height: 6, borderRadius: 3, backgroundColor: colores.noche700, overflow: 'hidden' },
  cuposRelleno: { height: 6, backgroundColor: colores.oro500 },
  cuposTexto: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  inscribir: { height: 44, borderRadius: 12, backgroundColor: colores.oro500, alignItems: 'center', justifyContent: 'center' },
  inscribirTexto: { color: colores.sobreOro, fontFamily: fuentes.cuerpoFuerte, fontSize: 15 },
  // Aviso en la pantalla de bloqueo
  telefono: { width: '100%', maxWidth: 320, borderRadius: 32, padding: 16, paddingTop: 22, backgroundColor: colores.noche950, borderWidth: 1, borderColor: colores.bordeSuave, alignItems: 'center' },
  hora: { color: colores.niebla100, fontFamily: fuentes.titulo, fontSize: 48 },
  dia: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 13, marginBottom: 18 },
  aviso: { alignSelf: 'stretch', borderRadius: 18, padding: 12, gap: 3, backgroundColor: 'rgba(219,227,243,0.92)' },
  avisoAtras: { marginTop: 8, opacity: 0.55, transform: [{ scale: 0.95 }] },
  avisoCabecera: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  avisoIcono: { width: 16, height: 16, borderRadius: 4 },
  avisoApp: { flex: 1, color: 'rgba(11,19,36,0.6)', fontFamily: fuentes.cuerpoFuerte, fontSize: 10, letterSpacing: 0.6 },
  avisoAhora: { color: 'rgba(11,19,36,0.55)', fontFamily: fuentes.cuerpoMedio, fontSize: 11 },
  avisoTitulo: { color: colores.sobreOro, fontFamily: fuentes.cuerpoFuerte, fontSize: 14 },
  avisoTexto: { color: 'rgba(11,19,36,0.75)', fontFamily: fuentes.cuerpo, fontSize: 13, lineHeight: 18 },
});
