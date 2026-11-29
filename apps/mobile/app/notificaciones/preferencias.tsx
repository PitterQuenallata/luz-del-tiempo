import { Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { useState } from 'react';

import { TIPOS, type TipoAviso, useAvisos, useGuardarTipos } from '@/lib/notificaciones';
import { colores } from '@/lib/theme';

/** Qué tipos de aviso quiere recibir este teléfono. */
export default function Preferencias() {
  const avisos = useAvisos();
  const guardar = useGuardarTipos();
  const [elegidos, setElegidos] = useState<TipoAviso[] | null>(null);
  const actuales = elegidos ?? avisos.data?.tipos ?? [];

  const cambiar = (tipo: TipoAviso, activo: boolean) => {
    const nuevos = activo ? [...actuales, tipo] : actuales.filter((t) => t !== tipo);
    setElegidos(nuevos);
    guardar.mutate(nuevos);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Qué quiero recibir' }} />
      <View style={styles.fondo}>
        {avisos.isPending ? <ActivityIndicator color={colores.oro500} /> : null}
        {TIPOS.map((t) => (
          <View key={t.valor} style={styles.fila}>
            <View style={styles.textos}>
              <Text style={styles.titulo}>{t.texto}</Text>
              <Text style={styles.descripcion}>{t.descripcion}</Text>
            </View>
            <Switch
              value={actuales.includes(t.valor)}
              onValueChange={(v) => cambiar(t.valor, v)}
              trackColor={{ true: colores.oro500, false: colores.noche800 }}
            />
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.noche900, padding: 16, gap: 14 },
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  textos: { flex: 1, gap: 2 },
  titulo: { color: colores.niebla100, fontSize: 16, fontWeight: '600' },
  descripcion: { color: colores.niebla400, fontSize: 13 },
});
