# Google Play: ficha y datos para publicar la app

Textos listos para pegar en Play Console (Crear app, Ficha de la tienda y Contenido de la aplicación).

## Crear la app
- **Nombre de la app:** La Luz del Tiempo (17 de 30 caracteres)
- **Nombre del paquete:** `org.laluzdeltiempo.app` (**no se puede cambiar nunca**: revisa que esté escrito exactamente así)
- **Idioma predeterminado:** Español (Latinoamérica), es-419
- **App o juego:** Aplicación
- **Gratuita o de pago:** Gratuita

## Ficha de la tienda
- **Descripción breve (máx. 80):** La radio, las noticias y la agenda del ministerio La Luz del Tiempo.
- **Descripción completa (máx. 4000):**
  > La Luz del Tiempo es la app del ministerio: escucha la radio en vivo (la emisora principal y sus emisoras temáticas), lee las noticias, revisa la agenda de actividades e inscríbete en ellas, y mira los videos.
  >
  > Escucha en vivo: la señal se adapta a tu conexión; si es lenta, la app baja la calidad para que no se corte.
  >
  > Agenda: actividades, cultos y eventos del ministerio, con su fecha, lugar e inscripción.
  >
  > Avisos: elige si quieres recibir noticias, actividades o cuando la radio empiece a transmitir.
  >
  > La app no pide cuenta. Solo pide permiso para enviarte avisos, y puedes no aceptarlo.
- **Icono de la app (512 × 512):** `apps/mobile/assets/images/play-icon-512.png`
- **Gráfico de funciones (1024 × 500):** pendiente de diseñar (logo dorado sobre el azul noche `#0b1324`).
- **Capturas del teléfono (mín. 2):** pendientes. Tómalas desde la app ya instalada.
- **Categoría:** Estilo de vida o Música y audio (según prefieras).
- **Correo de contacto:** el que quieras que vean los usuarios (obligatorio).

## Contenido de la aplicación
- **Política de privacidad:** https://luzdeltiempo.blakor.tech/privacidad
- **Anuncios:** No contiene anuncios.
- **Acceso de la app:** La app no requiere inicio de sesión para usarla.
- **Clasificación de contenido:** cuestionario IARC (contenido religioso y familiar, sin violencia ni compras).
- **Público objetivo:** Mayores de 13 años (o el que decidas); no está dirigida a menores de 13.
- **Seguridad de los datos:** declara que se recogen nombre, teléfono y correo (opcional) **solo para inscripciones**, que no se comparten con terceros, que se pueden pedir borrados, y que la comunicación va cifrada (HTTPS).
- **Notificaciones:** la app usa Firebase Cloud Messaging para avisos, declarado en la política.

## Antes de subir el primer AAB
1. Compilar con el perfil `production` (`eas build --platform android --profile production`). El número de versión sube solo.
2. Subir el AAB en **Producción** (o en **Prueba interna** primero, recomendado).
3. Las URLs de actualización del panel (Sistema → Versiones de las apps) apuntarán a la ficha de Play cuando ya esté publicada.

## Firma de la app (huellas públicas del certificado)
Son datos públicos del certificado, no secretos. La contraseña del keystore y el archivo `.jks` **no** van aquí: están en el gestor de contraseñas.
- **MD5:** 3F:0B:42:3A:F4:5D:AC:49:DC:8A:17:F4:6B:02:5B:DF
- **SHA-1:** 64:20:3F:62:8C:60:E5:18:16:E9:2A:0A:B8:44:B0:69:E9:B7:EC:B9
- **SHA-256:** 48:B5:16:6D:DD:65:2C:26:8C:D6:C5:B4:8E:A8:98:A6:AA:5C:5F:E5:59:38:EA:8C:15:CA:44:3E:3B:6D:E2:68
