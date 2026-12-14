import { useEstilos } from '@/lib/tema';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAlturaBarra } from '@/components/BarraNavegacion';
import { BotonCompartir } from '@/components/Compartir';
import { EstadoLista } from '@/components/EstadoLista';
import { Cuerpo, Etiqueta, Titulo } from '@/components/ui/Tipo';
import { api } from '@/lib/api';
import { fuentes, radios, type Paleta } from '@/lib/theme';

const minutosLectura = (parrafos: string[]) => Math.max(1, Math.round(parrafos.join(' ').split(/\s+/).length / 200));

/** Una noticia completa (igual que /noticias/:slug en la web), con botón para compartir. */
export default function NoticiaScreen() {
  const alturaBarra = useAlturaBarra();
  const styles = useEstilos(hacerStyles);
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const consulta = useQuery({ queryKey: ['post', slug], queryFn: () => api.post(slug) });
  const n = consulta.data;

  if (consulta.isLoading || consulta.isError || !n) {
    return (
      <ScrollView contentContainerStyle={[styles.pantalla, { paddingBottom: alturaBarra }]}>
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

  return (
    <ScrollView contentContainerStyle={[styles.pantalla, { paddingBottom: alturaBarra }]}>
      <Stack.Screen
        options={{
          title: 'Noticias',
          headerRight: () => (
            <BotonCompartir contenido={{ tipo: 'noticia', titulo: n.title, detalle: n.excerpt, ruta: `/noticias/${n.slug}`, imagen: n.coverUrl }} />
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

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  pantalla: { padding: 16, gap: 12 },
  portada: { width: '100%', height: 210, borderRadius: radios.tarjeta },
  titulo: { fontSize: 26, lineHeight: 31 },
  resumen: { color: colores.niebla100, fontFamily: fuentes.cuerpoMedio, fontSize: 17, lineHeight: 25 },
  cuerpo: { gap: 14, marginTop: 6 },
  parrafo: { fontSize: 16, lineHeight: 25 },
});
