import { useColores, useEstilos } from '@/lib/tema';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useRadio } from '@/lib/radio';
import { fuentes, type Paleta } from '@/lib/theme';

/**
 * Mini reproductor sobre la barra de abajo: aparece mientras suena la radio y estás en otra pestaña.
 * Tocarlo abre Radio; el botón detiene.
 */
export function MiniReproductor({ onAbrir }: { onAbrir: () => void }) {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const radio = useRadio();
  const e = radio.emisora;
  if (!e || !(radio.sonando || radio.cargando)) return null;

  return (
    <Pressable onPress={onAbrir} accessibilityRole="button" accessibilityLabel={`Abrir la radio: ${e.name}`} style={({ pressed }) => [styles.mini, pressed && { opacity: 0.9 }]}>
      {e.imageUrl ? (
        <Image source={{ uri: e.imageUrl }} style={styles.portada} />
      ) : (
        <View style={[styles.portada, styles.portadaVacia]}>
          <Ionicons name="radio" size={18} color={colores.oro400} />
        </View>
      )}
      <View style={styles.textos}>
        <View style={styles.fila}>
          <View style={[styles.punto, radio.cargando && styles.puntoCargando]} />
          <Text style={styles.estado}>{radio.cargando ? 'Conectando…' : 'En vivo'}</Text>
        </View>
        <Text style={styles.titulo} numberOfLines={1}>{radio.info.programa ?? e.name}</Text>
        {radio.info.programa ? <Text style={styles.sub} numberOfLines={1}>{e.name}</Text> : null}
      </View>
      <Pressable onPress={radio.detener} hitSlop={10} accessibilityRole="button" accessibilityLabel="Detener la radio" style={styles.boton}>
        {radio.cargando ? <ActivityIndicator size="small" color={colores.sobreOro} /> : <Ionicons name="stop" size={18} color={colores.sobreOro} />}
      </Pressable>
    </Pressable>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  mini: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, padding: 8, paddingRight: 10,
    borderRadius: 18, backgroundColor: colores.noche800, borderWidth: 1, borderColor: colores.borde,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  portada: { width: 44, height: 44, borderRadius: 12 },
  portadaVacia: { backgroundColor: colores.noche700, alignItems: 'center', justifyContent: 'center' },
  textos: { flex: 1, gap: 1 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 6, height: 6, borderRadius: 3, backgroundColor: colores.oro400 },
  puntoCargando: { backgroundColor: colores.niebla400 },
  estado: { color: colores.oro400, fontFamily: fuentes.cuerpoMedio, fontSize: 11, letterSpacing: 0.4, textTransform: 'uppercase' },
  titulo: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 14 },
  sub: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  boton: { width: 38, height: 38, borderRadius: 19, backgroundColor: colores.oro500, alignItems: 'center', justifyContent: 'center' },
});
