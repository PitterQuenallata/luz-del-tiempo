import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { API_URL } from './api';
import { idDispositivo } from './notificaciones';

/** Canal de Android para los avisos (lo usa también la API al enviar). */
export const CANAL_AVISOS = 'avisos';

// Con la app abierta también se muestra el aviso (sin esto, en primer plano no aparece nada)
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Android 8+ necesita un canal; en Android 13+ sin canal el sistema ni siquiera muestra el pedido de permiso.
 * Importancia alta: suena y aparece arriba, también con la app en segundo plano o cerrada.
 */
async function crearCanal() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CANAL_AVISOS, {
    name: 'Avisos',
    description: 'Transmisiones en vivo, noticias y agenda',
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#e2a927',
    vibrationPattern: [0, 250, 250, 250],
  });
}

/**
 * Pide permiso para avisos y manda el token de Firebase de este teléfono a la API.
 * Si la persona no da permiso, la app sigue funcionando: solo el centro de notificaciones.
 */
export async function registrarAvisosPush({ preguntar = true }: { preguntar?: boolean } = {}): Promise<void> {
  if (!Device.isDevice) return;
  await crearCanal();
  let estado = (await Notifications.getPermissionsAsync()).status;
  if (estado !== 'granted' && preguntar) estado = (await Notifications.requestPermissionsAsync()).status;
  if (estado !== 'granted') return;

  const token = await Notifications.getDevicePushTokenAsync();
  const dispositivo = await idDispositivo();
  await fetch(`${API_URL}/public/notificaciones/dispositivos/${dispositivo}/push`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: String(token.data), plataforma: Platform.OS }),
  });
}
