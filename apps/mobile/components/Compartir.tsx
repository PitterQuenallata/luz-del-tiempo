import { useColores, useEstilos } from '@/lib/tema';
import { FontAwesome, Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { copiarEnlace, enlaceWeb, porOtrasApps, porWhatsApp, type Contenido } from '@/lib/compartir';
import { fuentes, radios, type Paleta } from '@/lib/theme';

const TITULOS: Record<Contenido['tipo'], string> = {
  emisora: 'Compartir emisora',
  noticia: 'Compartir noticia',
  actividad: 'Compartir actividad',
};

const VERDE_WHATSAPP = '#25D366';

/** Botón de compartir (ícono) que abre la hoja con WhatsApp, copiar enlace y otras apps. */
export function BotonCompartir({ contenido, color, tamano = 22 }: { contenido: Contenido; color?: string; tamano?: number }) {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setAbierta(true)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={TITULOS[contenido.tipo]}
        style={({ pressed }) => [styles.icono, pressed && { opacity: 0.6 }]}>
        <Ionicons name="share-social-outline" size={tamano} color={color ?? colores.niebla100} />
      </Pressable>
      <HojaCompartir contenido={contenido} visible={abierta} onCerrar={() => setAbierta(false)} />
    </>
  );
}

export function HojaCompartir({ contenido, visible, onCerrar }: { contenido: Contenido; visible: boolean; onCerrar: () => void }) {
  const colores = useColores();
  const styles = useEstilos(hacerStyles);
  const abajo = useSafeAreaInsets().bottom;
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!visible) setCopiado(false);
  }, [visible]);

  const whatsapp = () => {
    onCerrar();
    void porWhatsApp(contenido);
  };
  const otras = () => {
    onCerrar();
    // La hoja del sistema se abre después de cerrar la nuestra (dos hojas a la vez fallan en iOS)
    setTimeout(() => void porOtrasApps(contenido), 300);
  };
  const copiar = async () => {
    await copiarEnlace(contenido);
    setCopiado(true);
    setTimeout(onCerrar, 900);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCerrar} statusBarTranslucent>
      <Pressable style={styles.fondo} onPress={onCerrar} accessibilityLabel="Cerrar" />
      <View style={[styles.hoja, { paddingBottom: 20 + abajo }]}>
        <View style={styles.asa} />
        <Text style={styles.titulo}>{TITULOS[contenido.tipo]}</Text>

        {/* Vista previa: lo que va a recibir la otra persona */}
        <View style={styles.vista}>
          {contenido.imagen ? (
            <Image source={{ uri: contenido.imagen }} style={styles.vistaImagen} />
          ) : (
            <View style={[styles.vistaImagen, styles.vistaSinImagen]}>
              <Image source={require('../assets/images/logo-marca.png')} style={styles.logo} />
            </View>
          )}
          <View style={styles.vistaTextos}>
            <Text style={styles.vistaTitulo} numberOfLines={2}>
              {contenido.titulo}
            </Text>
            {contenido.detalle ? (
              <Text style={styles.vistaDetalle} numberOfLines={2}>
                {contenido.detalle}
              </Text>
            ) : null}
            <Text style={styles.vistaEnlace} numberOfLines={1}>
              {enlaceWeb(contenido).replace(/^https?:\/\//, '')}
            </Text>
          </View>
        </View>

        <Pressable onPress={whatsapp} style={({ pressed }) => [styles.whatsapp, pressed && styles.presionado]} accessibilityRole="button">
          <FontAwesome name="whatsapp" size={22} color="#ffffff" />
          <Text style={styles.whatsappTexto}>Enviar por WhatsApp</Text>
        </Pressable>

        <View style={styles.fila}>
          <Pressable onPress={copiar} style={({ pressed }) => [styles.secundario, pressed && styles.presionado]} accessibilityRole="button">
            <Ionicons name={copiado ? 'checkmark' : 'link-outline'} size={20} color={copiado ? colores.oro400 : colores.niebla100} />
            <Text style={[styles.secundarioTexto, copiado && { color: colores.oro400 }]}>{copiado ? 'Enlace copiado' : 'Copiar enlace'}</Text>
          </Pressable>
          <Pressable onPress={otras} style={({ pressed }) => [styles.secundario, pressed && styles.presionado]} accessibilityRole="button">
            <Ionicons name="ellipsis-horizontal" size={20} color={colores.niebla100} />
            <Text style={styles.secundarioTexto}>Otras apps</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const hacerStyles = (colores: Paleta) =>
  StyleSheet.create({
  icono: { padding: 4 },
  fondo: { flex: 1, backgroundColor: 'rgba(3, 7, 15, 0.6)' },
  hoja: {
    backgroundColor: colores.noche850,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
    borderTopWidth: 1,
    borderColor: colores.bordeSuave,
  },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colores.noche600, marginBottom: 4 },
  titulo: { color: colores.niebla100, fontFamily: fuentes.titulo, fontSize: 19 },
  vista: {
    flexDirection: 'row',
    gap: 12,
    padding: 10,
    borderRadius: radios.tarjeta,
    backgroundColor: colores.noche800,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
  },
  vistaImagen: { width: 64, height: 64, borderRadius: 12 },
  vistaSinImagen: { backgroundColor: colores.noche900, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 36, height: 36, borderRadius: 8 },
  vistaTextos: { flex: 1, gap: 2, justifyContent: 'center' },
  vistaTitulo: { color: colores.niebla100, fontFamily: fuentes.cuerpoFuerte, fontSize: 15 },
  vistaDetalle: { color: colores.niebla400, fontFamily: fuentes.cuerpo, fontSize: 13 },
  vistaEnlace: { color: colores.oro400, fontFamily: fuentes.cuerpoMedio, fontSize: 12 },
  whatsapp: {
    height: 52,
    borderRadius: 14,
    backgroundColor: VERDE_WHATSAPP,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  whatsappTexto: { color: '#ffffff', fontFamily: fuentes.cuerpoFuerte, fontSize: 16 },
  fila: { flexDirection: 'row', gap: 10 },
  secundario: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
    backgroundColor: colores.noche800,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secundarioTexto: { color: colores.niebla100, fontFamily: fuentes.cuerpoMedio, fontSize: 14 },
  presionado: { opacity: 0.8, transform: [{ scale: 0.98 }] },
});
