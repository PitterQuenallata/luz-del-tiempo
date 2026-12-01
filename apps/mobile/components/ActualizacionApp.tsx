import { useEstilos } from '@/lib/tema';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { consultarVersion, compararVersiones, versionInstalada, type VersionApp } from '@/lib/version';
import { type Paleta } from '@/lib/theme';

/**
 * Control de versiones: si la app instalada es menor que la mínima, obliga a actualizar (no se puede cerrar).
 * Si hay una versión más nueva pero no es obligatoria, avisa y se puede seguir usando la app.
 */
export function ActualizacionApp() {
  const styles = useEstilos(hacerStyles);
  const [info, setInfo] = useState<VersionApp | null>(null);
  const [cerrada, setCerrada] = useState(false);

  useEffect(() => {
    consultarVersion().then(setInfo);
  }, []);

  if (!info) return null;
  const instalada = versionInstalada();
  const obligatoria = compararVersiones(instalada, info.minima) < 0;
  const hayNueva = compararVersiones(instalada, info.ultima) < 0;
  if (!obligatoria && (!hayNueva || cerrada)) return null;

  const titulo = obligatoria ? 'Actualiza la app' : 'Hay una versión nueva';
  const texto =
    info.mensaje || (obligatoria ? 'Esta versión ya no funciona. Actualiza para seguir escuchando la radio.' : 'Ya puedes instalar la versión nueva de La Luz del Tiempo.');

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!obligatoria) setCerrada(true); }}>
      <View style={styles.fondo}>
        <View style={styles.caja}>
          <Text style={styles.titulo}>{titulo}</Text>
          <Text style={styles.texto}>{texto}</Text>
          {info.url ? (
            <Pressable style={styles.boton} onPress={() => Linking.openURL(info.url)} accessibilityRole="button">
              <Text style={styles.botonTexto}>Actualizar</Text>
            </Pressable>
          ) : null}
          {!obligatoria ? (
            <Pressable style={styles.secundario} onPress={() => setCerrada(true)} accessibilityRole="button">
              <Text style={styles.secundarioTexto}>Más tarde</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  caja: { width: '100%', maxWidth: 380, backgroundColor: colores.noche900, borderRadius: 16, padding: 24, gap: 14, borderWidth: 1, borderColor: colores.oro500 },
  titulo: { color: colores.oro500, fontSize: 20, fontWeight: '700' },
  texto: { color: colores.niebla200, fontSize: 15, lineHeight: 21 },
  boton: { backgroundColor: colores.oro500, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  botonTexto: { color: colores.sobreOro, fontWeight: '700', fontSize: 16 },
  secundario: { paddingVertical: 10, alignItems: 'center' },
  secundarioTexto: { color: colores.niebla400, fontSize: 15 },
});
