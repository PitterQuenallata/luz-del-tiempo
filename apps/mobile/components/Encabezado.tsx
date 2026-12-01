import { useEstilos } from '@/lib/tema';
import { Image, StyleSheet, Text, View } from 'react-native';

import { fuentes, type Paleta } from '@/lib/theme';

/** Encabezado con el logo de la marca, igual en todas las secciones (como en la web). */
export function Encabezado() {
  const styles = useEstilos(hacerStyles);
  return (
    <View style={styles.encabezado}>
      <Image source={require('../assets/images/logo-marca.png')} style={styles.logo} />
      <Text style={styles.marca}>La Luz del Tiempo</Text>
    </View>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  encabezado: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 30, height: 30, borderRadius: 8 },
  marca: { color: colores.niebla100, fontFamily: fuentes.titulo, fontSize: 18 },
});
