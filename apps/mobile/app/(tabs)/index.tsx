import { useColores, useEstilos } from '@/lib/tema';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { EstadoLista } from '@/components/EstadoLista';
import { Reproductor } from '@/components/Reproductor';
import { Cuerpo, Etiqueta, Titulo } from '@/components/ui/Tipo';
import { api } from '@/lib/api';
import { useRadio } from '@/lib/radio';
import { fuentes, radios, type Paleta } from '@/lib/theme';
import { useAlturaBarra } from '@/components/BarraNavegacion';

/** Radio: la emisora que suena, las emisoras y la programación de hoy. */
export default function RadioScreen() {
  const alturaBarra = useAlturaBarra({ conMini: false });
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const radio = useRadio();
  // Cada 15 s: lo que suena cambia con cada audio (título y artista)
  const emisoras = useQuery({ queryKey: ['stations'], queryFn: api.stations, refetchInterval: 15_000 });
  const programacion = useQuery({ queryKey: ['schedule'], queryFn: api.schedule, refetchInterval: 60_000 });
  const envivo = useQuery({ queryKey: ['live'], queryFn: api.live, refetchInterval: 60_000 });

  // ?emisora=slug: llega desde un aviso o un enlace de la web (/emisora/:slug)
  const { emisora: emisoraParam, escuchar } = useLocalSearchParams<{ emisora?: string; escuchar?: string }>();
  const desplazar = useRef<ComponentRef<typeof ScrollView>>(null);
  const [elegida, setElegida] = useState<string | null>(emisoraParam ?? null);
  useEffect(() => {
    if (emisoraParam) setElegida(emisoraParam);
  }, [emisoraParam]);
  const lista = emisoras.data ?? [];
  const emisora = useMemo(
    () => lista.find((s) => s.slug === elegida) ?? lista.find((s) => s.isMain) ?? lista[0],
    [lista, elegida],
  );

  const ahora = new Date();
  const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
  const programas = programacion.data ?? [];
  const programaActual = programas.find((p) => p.start <= hora && hora < p.end && !p.relleno) ?? null;

  if (!emisora) {
    return (
      <EstadoLista
        cargando={emisoras.isLoading}
        error={emisoras.isError}
        vacia={!emisoras.isLoading && !emisoras.isError}
        textoVacia="No hay emisoras configuradas."
        onReintentar={() => emisoras.refetch()}
      />
    );
  }

  return (
    <ScrollView ref={desplazar} contentContainerStyle={[styles.contenido, { paddingBottom: alturaBarra }]}>
      <Reproductor emisora={emisora} programaActual={programaActual} enVivo={!!envivo.data?.isLive} escucharAlAbrir={escuchar === '1' && emisora.slug === emisoraParam} />

      {lista.length > 1 ? (
        <View style={styles.bloque}>
          <View>
            <Etiqueta>Escucha también</Etiqueta>
            <Titulo>Nuestras emisoras</Titulo>
          </View>
          <View style={styles.rejilla}>
            {lista.map((s) => {
              const activa = s.slug === emisora.slug;
              const suena = radio.sonando && radio.emisora?.slug === s.slug;
              return (
                <Pressable
                  key={s.slug}
                  onPress={() => {
                    setElegida(s.slug);
                    desplazar.current?.scrollTo({ y: 0, animated: true });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Elegir ${s.name}`}
                  accessibilityState={{ selected: activa }}
                  style={({ pressed }) => [styles.emisora, activa && styles.emisoraActiva, pressed && styles.emisoraPresionada]}>
                  <View style={styles.emisoraImagenCaja}>
                    {s.imageUrl ? (
                      <Image source={{ uri: s.imageUrl }} style={styles.emisoraImagen} />
                    ) : (
                      <Image source={require('../../assets/images/logo-marca.png')} style={styles.emisoraLogo} />
                    )}
                    {suena ? (
                      <View style={styles.sonandoMarca}>
                        <Ionicons name="volume-high" size={12} color={colores.sobreOro} />
                        <Text style={styles.sonandoTexto}>Sonando</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.emisoraTextos}>
                    <Text style={styles.emisoraNombre} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.emisoraGenero} numberOfLines={1}>
                      {s.isMain ? 'Señal principal' : s.genre || 'Radio'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.bloque}>
        <View style={styles.cabecera}>
          <Titulo>Programación de hoy</Titulo>
          <Pressable onPress={() => router.push('/programacion')} hitSlop={8} accessibilityRole="link" accessibilityLabel="Ver la programación de toda la semana">
            <Text style={styles.verSemana}>Ver la semana</Text>
          </Pressable>
        </View>
        {programacion.isLoading ? <ActivityIndicator color={colores.oro500} /> : null}
        {programacion.isError ? <Cuerpo>No se pudo cargar la programación.</Cuerpo> : null}
        {!programacion.isLoading && !programacion.isError && programas.length === 0 ? (
          <Cuerpo>No hay programas para hoy.</Cuerpo>
        ) : null}
        {programas.map((p) => (
          <View key={`${p.start}-${p.programName}`} style={styles.programa}>
            <Text style={styles.hora}>{p.start}</Text>
            <View style={styles.textoPrograma}>
              <Text style={styles.nombrePrograma}>{p.programName}</Text>
              {p.host ? <Cuerpo style={styles.conductor}>{p.host}</Cuerpo> : null}
            </View>
            {p.isLive ? <Etiqueta>En vivo</Etiqueta> : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  contenido: { padding: 16, gap: 28 },
  bloque: { gap: 12 },
  cabecera: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  verSemana: { color: colores.oro400, fontFamily: fuentes.cuerpoMedio, fontSize: 14 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  emisora: {
    width: '47.5%',
    flexGrow: 1,
    borderRadius: radios.tarjeta,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
    backgroundColor: colores.noche800,
    overflow: 'hidden',
  },
  emisoraActiva: { borderColor: colores.oro500, borderWidth: 2 },
  emisoraPresionada: { transform: [{ scale: 0.97 }] },
  emisoraImagenCaja: { height: 96, backgroundColor: colores.noche900, alignItems: 'center', justifyContent: 'center' },
  emisoraImagen: { width: '100%', height: '100%' },
  emisoraLogo: { width: 44, height: 44, borderRadius: 10 },
  sonandoMarca: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colores.oro500,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  sonandoTexto: { color: colores.sobreOro, fontFamily: fuentes.cuerpoFuerte, fontSize: 11 },
  emisoraTextos: { padding: 10, gap: 2 },
  emisoraNombre: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 14 },
  emisoraGenero: { color: colores.niebla400, fontFamily: fuentes.cuerpo, fontSize: 12 },
  programa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colores.noche800,
    borderRadius: radios.tarjeta,
    padding: 14,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
  },
  hora: { color: colores.oro400, fontFamily: fuentes.tituloFuerte, fontSize: 16, width: 56 },
  textoPrograma: { flex: 1, gap: 2 },
  nombrePrograma: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 15 },
  conductor: { fontSize: 13 },
});
