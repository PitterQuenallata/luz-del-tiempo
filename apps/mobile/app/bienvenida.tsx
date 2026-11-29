import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CLAVE_BIENVENIDA } from '@/lib/bienvenida';
import { colores, fuentes } from '@/lib/theme';

const PASOS: { icono: keyof typeof Ionicons.glyphMap; titulo: string; texto: string }[] = [
  {
    icono: 'sunny-outline',
    titulo: 'Bienvenido a La Luz del Tiempo',
    texto: 'La radio, las noticias y la agenda del ministerio, en un solo lugar.',
  },
  {
    icono: 'radio-outline',
    titulo: 'Escucha la radio en vivo',
    texto: 'Toca Radio en la barra de abajo. Puedes escuchar la emisora principal o las temáticas, y cambiar la calidad si la señal es lenta.',
  },
  {
    icono: 'calendar-outline',
    titulo: 'Inscríbete en actividades',
    texto: 'En Agenda ves las actividades. Abre una y escribe tu nombre y tu teléfono para reservar tu lugar.',
  },
  {
    icono: 'notifications-outline',
    titulo: 'Recibe avisos',
    texto: 'Con la campana, arriba a la derecha, lees tus notificaciones. En Qué quiero recibir eliges si quieres noticias, agenda o cuando la radio empiece a transmitir.',
  },
];

/** Se muestra una sola vez, al abrir la app por primera vez. */
export default function Bienvenida() {
  const { width } = useWindowDimensions();
  const [indice, setIndice] = useState(0);
  const lista = useRef<FlatList>(null);
  const ultima = indice === PASOS.length - 1;

  const terminar = async () => {
    await AsyncStorage.setItem(CLAVE_BIENVENIDA, '1').catch(() => undefined);
    router.replace('/(tabs)');
  };

  const siguiente = () => {
    if (ultima) return void terminar();
    lista.current?.scrollToIndex({ index: indice + 1, animated: true });
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.fondo}>
        <Pressable style={styles.saltar} onPress={terminar} accessibilityRole="button">
          <Text style={styles.saltarTexto}>{ultima ? '' : 'Saltar'}</Text>
        </Pressable>

        <FlatList
          ref={lista}
          data={PASOS}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(p) => p.titulo}
          onMomentumScrollEnd={(e) => setIndice(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={[styles.paso, { width }]}>
              <View style={styles.circulo}>
                <Ionicons name={item.icono} size={64} color={colores.oro500} />
              </View>
              <Text style={styles.titulo}>{item.titulo}</Text>
              <Text style={styles.texto}>{item.texto}</Text>
            </View>
          )}
        />

        <View style={styles.puntos}>
          {PASOS.map((p, i) => (
            <View key={p.titulo} style={[styles.punto, i === indice && styles.puntoActivo]} />
          ))}
        </View>

        <Pressable style={styles.boton} onPress={siguiente} accessibilityRole="button">
          <Text style={styles.botonTexto}>{ultima ? 'Empezar' : 'Siguiente'}</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.noche900, paddingBottom: 48 },
  saltar: { alignSelf: 'flex-end', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 8, minHeight: 40 },
  saltarTexto: { color: colores.niebla400, fontSize: 15 },
  paso: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 18 },
  circulo: { width: 128, height: 128, borderRadius: 64, backgroundColor: colores.noche800, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  titulo: { color: colores.niebla100, fontFamily: fuentes.titulo, fontSize: 26, textAlign: 'center' },
  texto: { color: colores.niebla200, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  puntos: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 24 },
  punto: { width: 8, height: 8, borderRadius: 4, backgroundColor: colores.niebla400, opacity: 0.4 },
  puntoActivo: { backgroundColor: colores.oro500, opacity: 1, width: 22 },
  boton: { marginHorizontal: 24, backgroundColor: colores.oro500, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  botonTexto: { color: colores.noche900, fontWeight: '700', fontSize: 16 },
});
