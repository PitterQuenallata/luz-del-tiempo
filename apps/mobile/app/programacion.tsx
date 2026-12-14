import { useColores, useEstilos } from '@/lib/tema';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAlturaBarra } from '@/components/BarraNavegacion';
import { Chips } from '@/components/ui/Chips';
import { Cuerpo, Etiqueta } from '@/components/ui/Tipo';
import { api } from '@/lib/api';
import { fuentes, radios, type Paleta } from '@/lib/theme';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** Programación de la semana (igual que /programacion en la web): un día a la vez, hoy primero. */
export default function ProgramacionScreen() {
  const alturaBarra = useAlturaBarra();
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const { dia: diaParam } = useLocalSearchParams<{ dia?: string }>();
  const hoy = new Date().getDay();
  const inicial = diaParam !== undefined && /^[0-6]$/.test(diaParam) ? Number(diaParam) : hoy;
  const [dia, setDia] = useState(inicial);
  const consulta = useQuery({ queryKey: ['schedule-day', dia], queryFn: () => api.scheduleDay(dia) });
  const programas = (consulta.data ?? []).filter((p) => !p.relleno);
  const ahora = new Date();
  const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;

  // La semana empieza hoy: hoy, mañana…
  const orden = Array.from({ length: 7 }, (_, i) => (hoy + i) % 7);

  return (
    <ScrollView contentContainerStyle={[styles.pantalla, { paddingBottom: alturaBarra }]}>
      <Stack.Screen options={{ title: 'Programación' }} />
      <Chips
        etiqueta="Día de la semana"
        valor={String(dia)}
        onCambiar={(id) => setDia(Number(id))}
        opciones={orden.map((d, i) => ({ id: String(d), titulo: i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DIAS[d]! }))}
      />
      <Text style={styles.dia}>{DIAS[dia]}</Text>
      {consulta.isLoading ? <ActivityIndicator color={colores.oro500} /> : null}
      {consulta.isError ? <Cuerpo>No se pudo cargar la programación.</Cuerpo> : null}
      {!consulta.isLoading && !consulta.isError && programas.length === 0 ? <Cuerpo>No hay programas este día: suena la música de la radio.</Cuerpo> : null}
      {programas.map((p) => {
        const alAire = dia === hoy && p.start <= hora && hora < p.end;
        return (
          <View key={`${p.start}-${p.programName}`} style={[styles.programa, alAire && styles.programaAlAire]}>
            <View style={styles.horas}>
              <Text style={styles.hora}>{p.start}</Text>
              <Text style={styles.horaFin}>{p.end}</Text>
            </View>
            <View style={styles.texto}>
              <Text style={styles.nombre}>{p.programName}</Text>
              {p.host ? <Cuerpo style={styles.conductor}>{p.host}</Cuerpo> : null}
            </View>
            {alAire ? <Etiqueta>Al aire</Etiqueta> : p.isLive ? <Etiqueta>En vivo</Etiqueta> : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  pantalla: { padding: 16, gap: 12 },
  dia: { color: colores.niebla100, fontFamily: fuentes.tituloFuerte, fontSize: 22, marginTop: 4 },
  programa: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colores.noche800,
    borderRadius: radios.tarjeta, padding: 14, borderWidth: 1, borderColor: colores.bordeSuave,
  },
  programaAlAire: { borderColor: colores.oro500 },
  horas: { width: 56 },
  hora: { color: colores.oro400, fontFamily: fuentes.tituloFuerte, fontSize: 16 },
  horaFin: { color: colores.niebla400, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  texto: { flex: 1, gap: 2 },
  nombre: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 15 },
  conductor: { fontSize: 13 },
});
