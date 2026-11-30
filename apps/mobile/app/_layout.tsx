import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Fraunces_600SemiBold, useFonts } from '@expo-google-fonts/fraunces';
import { DarkTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import 'react-native-reanimated';

import { colores } from '@/lib/theme';
import { ActualizacionApp } from '@/components/ActualizacionApp';
import { registrarAvisosPush } from '@/lib/push';
import { abrirEnlace } from '@/lib/enlaces';
import { RadioProvider } from '@/lib/radio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CLAVE_BIENVENIDA } from '@/lib/bienvenida';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

// La app usa el tema oscuro de la marca (azul noche) en todas las pantallas.
const tema = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colores.noche900, card: colores.noche900, primary: colores.oro500 },
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [clienteConsultas] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 60_000 } } }),
  );

  // Clash Display, Satoshi (en assets/fonts) y Fraunces (paquete de Google Fonts).
  const [fuentesListas, errorFuentes] = useFonts({
    'ClashDisplay-Semibold': require('../assets/fonts/ClashDisplay-Semibold.otf'),
    'ClashDisplay-Bold': require('../assets/fonts/ClashDisplay-Bold.otf'),
    'Satoshi-Regular': require('../assets/fonts/Satoshi-Regular.otf'),
    'Satoshi-Medium': require('../assets/fonts/Satoshi-Medium.otf'),
    'Satoshi-Bold': require('../assets/fonts/Satoshi-Bold.otf'),
    Fraunces_600SemiBold,
  });

  useEffect(() => {
    if (errorFuentes) throw errorFuentes;
  }, [errorFuentes]);

  useEffect(() => {
    if (fuentesListas) SplashScreen.hideAsync();
  }, [fuentesListas]);

  // Primera vez: se muestra la bienvenida (una sola vez)
  useEffect(() => {
    AsyncStorage.getItem(CLAVE_BIENVENIDA)
      .then((vista) => { if (!vista) router.replace('/bienvenida'); })
      .catch(() => undefined);
  }, []);

  // Avisos con la app cerrada: el permiso se pide en el último paso de la bienvenida (después de explicar para qué).
  // Quien ya la vio solo vuelve a registrar el token (no pregunta de nuevo si no dio permiso; si falla, la app sigue igual).
  useEffect(() => {
    AsyncStorage.getItem(CLAVE_BIENVENIDA)
      .then((vista) => { if (vista) return registrarAvisosPush({ preguntar: false }); })
      .catch(() => undefined);
  }, []);

  // Al tocar una notificación (con la app cerrada o en segundo plano): abre su sección, o el centro de avisos
  useEffect(() => {
    if (!fuentesListas) return;
    const abrir = (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      const enlace = (r.notification.request.content.data as { enlace?: unknown } | undefined)?.enlace;
      if (!abrirEnlace(typeof enlace === 'string' ? enlace : null)) router.push('/notificaciones');
    };
    Notifications.getLastNotificationResponseAsync().then(abrir).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(abrir);
    return () => sub.remove();
  }, [fuentesListas]);

  if (!fuentesListas) return null;

  return (
    <QueryClientProvider client={clienteConsultas}>
      <ThemeProvider value={tema}>
        <RadioProvider>
        <ActualizacionApp />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colores.noche900 },
            headerTintColor: colores.niebla100,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colores.noche900 },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
        </RadioProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
