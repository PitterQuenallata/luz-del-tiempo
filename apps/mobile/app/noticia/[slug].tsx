import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Image, ScrollView, Share, StyleSheet, Text, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { alturaBarra } from '@/components/BarraNavegacion';
import { EstadoLista } from '@/components/EstadoLista';
import { Cuerpo, Etiqueta, Titulo } from '@/components/ui/Tipo';
import { api } from '@/lib/api';
import { colores, fuentes, radios } from '@/lib/theme';

const WEB = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://luzdeltiempo.blakor.tech').replace(/\/$/, '');
const minutosLectura = (parrafos: string[]) => Math.max(1, Math.round(parrafos.join(' ').split(/\s+/).length / 200));

/** Una noticia completa (igual que /noticias/:slug en la web), con botón para compartir. */
export default function NoticiaScreen() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const consulta = useQuery({ queryKey: ['post', slug], queryFn: () => api.post(slug) });
  const n = consulta.data;

  if (consulta.isLoading || consulta.isError || !n) {
    return (
      <ScrollView contentContainerStyle={styles.pantalla}>
        <Stack.Screen options={{ title: 'Noticia' }} />
        <EstadoLista
          cargando={consulta.isLoading}
          error={consulta.isError}
          vacia={!consulta.isLoading && !consulta.isError}
          textoVacia="Esta noticia ya no está disponible."
          onReintentar={() => consulta.refetch()}
        />
      </ScrollView>
    );
  }

  const compartir = () => Share.share({ message: `${n.title}\n${WEB}/noticias/${n.slug}` }).catch(() => undefined);

  return (
    <ScrollView contentContainerStyle={styles.pantalla}>
      <Stack.Screen
        options={{
          title: 'Noticias',
          headerRight: () => (
            <Pressable onPress={compartir} hitSlop={10} accessibilityLabel="Compartir noticia">
              <Ionicons name="share-outline" size={22} color={colores.niebla100} />
            </Pressable>
          ),
        }}
      />
      {n.coverUrl ? <Image source={{ uri: n.coverUrl }} style={styles.portada} accessibilityIgnoresInvertColors /> : null}
      <Etiqueta>
        {new Date(n.publishedAt).toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric' })} · {minutosLectura(n.body)} min de lectura
      </Etiqueta>
      <Titulo style={styles.titulo}>{n.title}</Titulo>
      {n.excerpt ? <Text style={styles.resumen}>{n.excerpt}</Text> : null}
      <View style={styles.cuerpo}>
        {n.body.map((parrafo, i) => (
          <Cuerpo key={i} style={styles.parrafo}>{parrafo}</Cuerpo>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: { padding: 16, gap: 12, paddingBottom: alturaBarra + 16 },
  portada: { width: '100%', height: 210, borderRadius: radios.tarjeta },
  titulo: { fontSize: 26, lineHeight: 31 },
  resumen: { color: colores.niebla100, fontFamily: fuentes.cuerpoMedio, fontSize: 17, lineHeight: 25 },
  cuerpo: { gap: 14, marginTop: 6 },
  parrafo: { fontSize: 16, lineHeight: 25 },
});
