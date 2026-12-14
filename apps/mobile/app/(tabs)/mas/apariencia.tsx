import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAlturaBarra } from '@/components/BarraNavegacion';
import { Cuerpo } from '@/components/ui/Tipo';
import { useColores, useEstilos, useTema, type Preferencia } from '@/lib/tema';
import { claro, fuentes, oscuro, radios, type Paleta } from '@/lib/theme';

const OPCIONES: { id: Preferencia; titulo: string; detalle: string; icono: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { id: 'sistema', titulo: 'Igual que el teléfono', detalle: 'Cambia solo cuando el teléfono pasa a modo claro u oscuro.', icono: 'phone-portrait-outline' },
  { id: 'claro', titulo: 'Claro', detalle: 'Fondo claro. Cómodo de día y al aire libre.', icono: 'sunny-outline' },
  { id: 'oscuro', titulo: 'Oscuro', detalle: 'Azul noche. Descansa la vista y gasta menos batería.', icono: 'moon-outline' },
];

/** Miniatura de cómo se ve la app con una paleta (o las dos, para «igual que el teléfono»). */
function Muestra({ paletas }: { paletas: Paleta[] }) {
  const styles = useEstilos(hacerStyles);
  return (
    <View style={styles.muestra}>
      {paletas.map((p, i) => (
        <View key={i} style={[styles.mitad, { backgroundColor: p.noche900 }]}>
          <View style={[styles.tarjetita, { backgroundColor: p.noche800, borderColor: p.bordeSuave }]}>
            <View style={[styles.circulo, { backgroundColor: p.oro500 }]} />
            <View style={[styles.raya, { backgroundColor: p.niebla100 }]} />
            <View style={[styles.raya, styles.rayaCorta, { backgroundColor: p.niebla400 }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Apariencia: tema claro, oscuro o el del teléfono. Se aplica al momento y queda guardado. */
export default function AparienciaScreen() {
  const alturaBarra = useAlturaBarra();
  const { preferencia, elegir } = useTema();
  const colores = useColores();
  const styles = useEstilos(hacerStyles);

  return (
    <ScrollView contentContainerStyle={[styles.contenido, { paddingBottom: alturaBarra }]}>
      <Cuerpo>Elige cómo se ve la app. El cambio es inmediato.</Cuerpo>
      <View style={styles.lista} accessibilityRole="radiogroup">
        {OPCIONES.map((o) => {
          const elegida = preferencia === o.id;
          return (
            <Pressable
              key={o.id}
              onPress={() => elegir(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: elegida }}
              accessibilityLabel={o.titulo}
              style={({ pressed }) => [styles.opcion, elegida && styles.opcionElegida, pressed && styles.presionada]}>
              <Muestra paletas={o.id === 'sistema' ? [claro, oscuro] : [o.id === 'claro' ? claro : oscuro]} />
              <View style={styles.textos}>
                <View style={styles.cabecera}>
                  <Ionicons name={o.icono} size={18} color={elegida ? colores.oro400 : colores.niebla400} />
                  <Text style={styles.titulo}>{o.titulo}</Text>
                </View>
                <Text style={styles.detalle}>{o.detalle}</Text>
              </View>
              <View style={[styles.marca, elegida && styles.marcaElegida]}>{elegida ? <Ionicons name="checkmark" size={16} color={colores.sobreOro} /> : null}</View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
    contenido: { padding: 16, gap: 16 },
    lista: { gap: 12 },
    opcion: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      padding: 12,
      borderRadius: radios.tarjeta,
      borderWidth: 1,
      borderColor: colores.bordeSuave,
      backgroundColor: colores.noche800,
    },
    opcionElegida: { borderColor: colores.oro500, borderWidth: 2, padding: 11 },
    presionada: { transform: [{ scale: 0.98 }] },
    muestra: { width: 72, height: 72, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: colores.bordeSuave },
    mitad: { flex: 1, padding: 6, justifyContent: 'center' },
    tarjetita: { borderRadius: 6, borderWidth: 1, padding: 5, gap: 4 },
    circulo: { width: 12, height: 12, borderRadius: 6 },
    raya: { height: 4, borderRadius: 2, width: '100%' },
    rayaCorta: { width: '60%' },
    textos: { flex: 1, gap: 4 },
    cabecera: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    titulo: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 16 },
    detalle: { color: colores.niebla400, fontFamily: fuentes.cuerpo, fontSize: 13, lineHeight: 18 },
    marca: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colores.noche600, alignItems: 'center', justifyContent: 'center' },
    marcaElegida: { backgroundColor: colores.oro500, borderColor: colores.oro500 },
  });
