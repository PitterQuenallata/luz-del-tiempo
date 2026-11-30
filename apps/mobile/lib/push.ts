import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { API_URL } from './api';
import { idDispositivo } from './notificaciones';

/**
 * Pide permiso para avisos y manda el token de Firebase de este teléfono a la API.
 * Si la persona no da permiso, la app sigue funcionando: solo el centro de notificaciones.
 */
export async function registrarAvisosPush({ preguntar = true }: { preguntar?: boolean } = {}): Promise<void> {
  if (!Device.isDevice) return;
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
