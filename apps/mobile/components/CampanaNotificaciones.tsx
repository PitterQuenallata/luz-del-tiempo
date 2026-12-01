import { useColores, useEstilos } from '@/lib/tema';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAvisos } from '@/lib/notificaciones';
import { type Paleta } from '@/lib/theme';

/** Campana de arriba a la derecha: abre el centro de notificaciones y muestra cuántos avisos no leíste. */
export function CampanaNotificaciones() {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const avisos = useAvisos();
  const sinLeer = avisos.data?.sinLeer ?? 0;
  return (
    <Pressable onPress={() => router.push('/notificaciones')} hitSlop={10} style={styles.boton} accessibilityRole="button" accessibilityLabel="Notificaciones">
      <Ionicons name="notifications-outline" size={24} color={colores.niebla100} />
      {sinLeer > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeTexto}>{sinLeer > 9 ? '9+' : sinLeer}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  boton: { marginRight: 16, padding: 4 },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colores.oro500, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeTexto: { color: colores.sobreOro, fontSize: 10, fontWeight: '700' },
});
