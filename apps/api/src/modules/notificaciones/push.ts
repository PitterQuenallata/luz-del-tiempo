import { readFileSync, statSync } from 'node:fs';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { inArray, isNotNull } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { dispositivosNotificaciones } from '../../db/schema.js';

/**
 * Envío de avisos con la app cerrada (Firebase Cloud Messaging).
 * La clave de la cuenta de servicio va en un archivo del servidor (FIREBASE_ADMIN_JSON), nunca en el repo.
 * Sin archivo (o vacío), no envía nada y la app sigue funcionando con el centro de notificaciones.
 */
let fb: App | null = null;

function firebase(): App | null {
  if (fb) return fb;
  const ruta = process.env.FIREBASE_ADMIN_JSON ?? '';
  if (!ruta) return null;
  try {
    if (statSync(ruta).size === 0) return null; // p. ej. /dev/null: aún no hay clave
    const credencial = JSON.parse(readFileSync(ruta, 'utf8'));
    fb = getApps()[0] ?? initializeApp({ credential: cert(credencial) });
    return fb;
  } catch (err) {
    console.error('[push] no se pudo leer la clave de Firebase:', err instanceof Error ? err.message : err);
    return null;
  }
}

/** Si el envío con la app cerrada está activo (hay clave de Firebase en el servidor). */
export const pushConfigurado = () => firebase() !== null;

const TOKENS_MUERTOS = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);

/** Manda el aviso a los teléfonos que dieron permiso y eligieron ese tipo. */
export async function enviarPush(aviso: { tipo: string; titulo: string; texto: string; enlace: string }) {
  const app = firebase();
  if (!app) return;
  const filas = await db
    .select({ token: dispositivosNotificaciones.tokenPush, tipos: dispositivosNotificaciones.tipos })
    .from(dispositivosNotificaciones)
    .where(isNotNull(dispositivosNotificaciones.tokenPush));
  // Los avisos de radio (transmisiones en vivo) llegan a todos los que dieron permiso, sin importar sus tipos
  const tokens = filas.filter((f) => f.token && (aviso.tipo === 'radio' || f.tipos.includes(aviso.tipo as never))).map((f) => f.token!);
  const mensajeria = getMessaging(app);
  for (let i = 0; i < tokens.length; i += 500) {
    const lote = tokens.slice(i, i + 500);
    const res = await mensajeria.sendEachForMulticast({
      tokens: lote,
      notification: { title: aviso.titulo, body: aviso.texto || 'Abre la app para ver más.' },
      data: { tipo: aviso.tipo, enlace: aviso.enlace },
      // Canal «avisos» que crea la app (importancia alta): se ve y suena con la app en segundo plano o cerrada
      android: { priority: 'high', notification: { channelId: 'avisos', sound: 'default' } },
    });
    const muertos = lote.filter((_, j) => {
      const e = res.responses[j]?.error;
      return !res.responses[j]?.success && e && TOKENS_MUERTOS.has(e.code);
    });
    if (muertos.length) await db.update(dispositivosNotificaciones).set({ tokenPush: null }).where(inArray(dispositivosNotificaciones.tokenPush, muertos));
  }
}
