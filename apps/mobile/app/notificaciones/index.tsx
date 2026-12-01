import { useColores, useEstilos } from '@/lib/tema';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { type Aviso, TIPOS, useAvisos, useMarcarLeidas, useVaciarAvisos } from '@/lib/notificaciones';
import { type Paleta } from '@/lib/theme';
import { abrirEnlace } from '@/lib/enlaces';

const fecha = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
const etiqueta = (tipo: Aviso['tipo']) => TIPOS.find((t) => t.valor === tipo)?.texto ?? 'Aviso';

/** Centro de notificaciones: todos los avisos de los tipos que elegiste, leer y vaciar. */
export default function Notificaciones() {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const avisos = useAvisos();
  const marcar = useMarcarLeidas();
  const vaciar = useVaciarAvisos();
  const lista = avisos.data?.notificaciones ?? [];

  // Al abrir la página, todo lo visible queda leído
  useEffect(() => {
    if (avisos.data && avisos.data.sinLeer > 0) marcar.mutate(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisos.data?.sinLeer]);

  // La sección de la app si existe; si no, la web en el navegador
  const abrir = (a: Aviso) => abrirEnlace(a.enlace);

  const confirmarVaciar = () => {
    Alert.alert('Vaciar notificaciones', 'Se quitan de tu lista. Las nuevas seguirán llegando.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Vaciar', style: 'destructive', onPress: () => vaciar.mutate() },
    ]);
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Notificaciones',
          headerRight: () => (
            <View style={styles.acciones}>
              <Pressable onPress={() => router.push('/notificaciones/preferencias')} hitSlop={8} accessibilityLabel="Elegir qué recibir">
                <Ionicons name="options-outline" size={22} color={colores.niebla100} />
              </Pressable>
              <Pressable onPress={confirmarVaciar} disabled={!lista.length} hitSlop={8} accessibilityLabel="Vaciar">
                <Ionicons name="trash-outline" size={22} color={lista.length ? colores.niebla100 : colores.niebla400} />
              </Pressable>
            </View>
          ),
        }}
      />
      <FlatList
        style={styles.fondo}
        contentContainerStyle={lista.length ? styles.lista : styles.vacio}
        data={lista}
        keyExtractor={(a) => a.id}
        refreshControl={<RefreshControl refreshing={avisos.isFetching} onRefresh={() => { void avisos.refetch(); }} tintColor={colores.oro500} />}
        ListEmptyComponent={
          <View style={styles.centrado}>
            <Ionicons name="notifications-off-outline" size={40} color={colores.niebla400} />
            <Text style={styles.vacioTexto}>No tienes notificaciones por ahora.</Text>
            <Pressable onPress={() => router.push('/notificaciones/preferencias')}>
              <Text style={styles.enlace}>Elegir qué quiero recibir</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => abrir(item)} style={[styles.tarjeta, !item.leida && styles.noLeida]}>
            <View style={styles.cabecera}>
              <Text style={styles.tipo}>{etiqueta(item.tipo)}</Text>
              <Text style={styles.fecha}>{fecha(item.creadaAt)}</Text>
            </View>
            <Text style={styles.titulo}>{item.titulo}</Text>
            {item.texto ? <Text style={styles.texto}>{item.texto}</Text> : null}
          </Pressable>
        )}
      />
    </>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.noche900 },
  lista: { padding: 16, gap: 12 },
  vacio: { flexGrow: 1 },
  centrado: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32, marginTop: 80 },
  vacioTexto: { color: colores.niebla400, fontSize: 15, textAlign: 'center' },
  enlace: { color: colores.oro500, fontSize: 15, marginTop: 4 },
  acciones: { flexDirection: 'row', gap: 16, marginRight: 8 },
  tarjeta: { backgroundColor: colores.noche800, borderRadius: 14, padding: 14, gap: 6, borderWidth: 1, borderColor: 'transparent' },
  noLeida: { borderColor: colores.oro500 },
  cabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tipo: { color: colores.oro500, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  fecha: { color: colores.niebla400, fontSize: 12 },
  titulo: { color: colores.niebla100, fontSize: 16, fontWeight: '700' },
  texto: { color: colores.niebla200, fontSize: 14, lineHeight: 20 },
});
