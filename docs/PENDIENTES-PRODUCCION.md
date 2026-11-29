# Pendientes de producción

Lo que falta para pasar la radio y el panel del entorno de desarrollo al Contabo VPS.
Se cierra cuando haya acceso SSH al servidor. Lo demás de la radio está en `docs/RADIO.md`.

## Despliegue en el VPS (Contabo Cloud VPS 4, Ubuntu 24.04 o Debian)

- [ ] Instalar Docker y Compose en el VPS; confirmar que el servidor tiene 8 GB de RAM y 4 vCPU.
- [ ] Restaurar el `.env` de la API y de la radio (no están en git) y una copia de seguridad.
- [ ] Levantar la base y las migraciones (`drizzle-kit migrate`, incluye 0027 a 0032).
- [ ] Levantar la radio (`docker compose -f infra/radio/compose.yaml up -d --build`) y comprobar `RUNNING` en `sincronizador`, `icecast-*` y `liquidsoap-*`.
- [ ] Puertos abiertos en el firewall: 8000–8199 (oyentes y locutores por emisora) y 443 (panel/API vía Caddy).
- [ ] Caddy delante de la API: que reenvíe `X-Forwarded-For` (lo usa el emisor para registrar la IP).
- [ ] Revisar que la copia automática de las 03:00 (hora de La Paz) corra en el VPS.

## Copia de seguridad fuera del servidor

- [ ] Probar la copia externa por SSH contra el destino real (la versión local ya está probada). Falta: el destino (usuario, servidor y ruta) y una clave SSH sin contraseña para el usuario que corre la API.
- [ ] Instalar `rsync` y `openssh-client` en el VPS.
- [ ] Decidir la retención en el destino: hoy las copias viejas allá no se borran solas.

## Emisor de Windows (.exe)

- [ ] Probar el inicio de sesión de locutor en el .exe contra el VPS. Confirmar que cada locutor ve solo sus emisoras.
- [ ] Probar que el puerto de locutores de cada emisora llega bien al emisor (`GET /api/v1/emisor/emisoras`).
- [ ] Probar que al quitar un locutor de una emisora su contraseña cambia y el emisor antiguo ya no puede entrar.

## Pruebas pendientes en la radio

- [ ] Dejar sonar la radio varios días y revisar el historial de reproducción y los informes con datos reales.
- [ ] Probar la pestaña Medios → Revisión con audios duplicados reales (ya probada con datos de prueba, borrados).

## Limpieza de la API (revisado el 2026-11-26)

- [ ] `GET /api/v1/roles/yo` no lo usa ninguna app (el panel usa `/api/v1/me`). Candidato a borrar; no se ha borrado.
- Todo lo demás de la API tiene consumidor: el panel usa 125 de sus rutas, la web y la app móvil las rutas públicas, y el emisor sus rutas de sesión, emisoras, transmisiones y actualizaciones.

## Radio: pendientes de estabilidad (revisado el 2026-11-26)

- [ ] Memoria: cada emisora cuesta 230–280 MB. Medido con 3 (585 MiB de 1,5 GiB). Medir con 6 y decidir el límite del contenedor o repartir en varios.
- [x] Red de 12 KB/s: la baja se sostiene sin cortes (2026-11-27). Pendiente: red <70 kbps.
- [ ] Declarar en la lista maestra el ancho de banda real de la baja (hoy dice 26 kbps, pesa ~66 kbps).
- [ ] Red lenta y el HLS en fMP4 en un teléfono Android real (APK) y en Safari.
- [ ] IP fija de la Mac en el router (si cambia, la app deja de conectar).
- [ ] Probar el botón Parar y la reconexión al directo en el teléfono.
- [ ] Desde la IP fija: el APK debe apuntar a esa IP (`EXPO_PUBLIC_API_URL`).

## Costos y monedas (por analizar, pedido 2026-11-29)

El ministerio va a cobrar y ya puede anotar pagos a mano en Administración → Pagos.
Falta decidir cómo se manejan los costos de punta a punta:

- [ ] Agenda: los talleres/cursos ya tienen precio (`isFree`, `priceAmount`, `priceNote`)
  pero sin moneda. Decidir: ¿precio en Bs solamente, o Bs y USD por actividad?
  Hoy un precio en USD se ve igual que uno en Bs en la web y la app.
- [ ] ¿El panel muestra totales mezclados o convierte a una sola moneda? Si convierte,
  ¿con qué tipo de cambio (fijo 6.96, manual, del día)?
- [ ] Pagos: hoy cada pago lleva su moneda (BOB/USD) y los totales van separados.
  Falta decidir si se relaciona un pago con una actividad o inscrito concreto
  (ej. «Inscripción al taller X de Juan Pérez»), o queda como registro libre.
- [ ] ¿Hacen falta reportes o exportación (CSV) de pagos por mes para contaduría?

## QR de pago: revisar dónde aparece (pedido 2026-11-29)

Ya se puede subir el QR real en /sitio → Donativo (tarjeta «QR interbancario») y la
página Donar de la web lo muestra en lugar del QR de muestra. Falta revisar la lógica
de dónde más sale un QR para pagar y que sea coherente:

- [ ] Web → Donar: ya usa el QR subido (grande y en la tarjeta del método).
- [ ] Agenda/actividades con precio: el panel permite subir un «QR de pago» por
  actividad (`qrUrl`). Revisar cómo se muestra en la ficha pública de la actividad
  y si debería caer en el QR general del ministerio cuando no hay uno propio.
- [ ] App móvil (apk): revisar de dónde saca el QR de donaciones y el de
  inscripción a actividades, y que use el mismo ajuste (`donate.metodos`).
- [ ] Decidir si el QR general del ministerio se reutiliza como QR de pago por
  defecto en actividades de pago sin QR propio.

## Formas de donar personalizadas (CRUD, pedido 2026-11-29)

Hoy las formas de donar son 4 fijas (QR, transferencia, PayPal, remesa) con textos
editables. Pendiente: permitir **crear, editar y borrar formas propias** (ej. otro
banco, Yape/Plin, cripto, cuenta de la iglesia), cada una con su título, detalle,
datos y opcionalmente imagen. Implica:

- [ ] Migración de `donate.metodos` de los 4 ids fijos a una lista libre (id uuid,
  título, detalle, líneas, imagen, orden, activa) — con migración de lo ya guardado.
- [ ] Panel Donativo: tarjetas con «Agregar forma de donar», editar y borrar.
- [ ] Web Donar: las tarjetas visuales de marca (PayPal, Western Union…) solo
  aplican a las conocidas; las nuevas usarían imagen propia o un diseño genérico.
- [ ] Revisar la app móvil: que también liste las formas dinámicas.

## Pendientes (revisado el 2026-11-29)

### Google Play y la app
- [ ] **Bienvenida (recorrido de primera vez):** las pantallas de bienvenida están feas. Rediseñarlas: las 4 pantallas del recorrido al instalar la app (imágenes, textos y estilo), que se vean como el resto de la app.
- [ ] **Control de reproducción:** hoy la app solo tiene Play y Stop. Falta Pause (pausar y reanudar) y los controles en la notificación del teléfono (play/pausa, sin mostrar Stop en la notificación).
- [ ] **Reproducción con la pantalla bloqueada (Play):** comprobar en un teléfono real que la radio sigue sonando con la app en segundo plano. Play pide un video de demostración del permiso FOREGROUND_SERVICE_MEDIA_PLAYBACK (subir como «No listado» en YouTube y pegar el enlace). Si no suena en segundo plano, revisar la configuración de expo-audio antes de declarar el permiso.
- [ ] Subir el AAB de producción (build `c27338c4…`, versión 1.0.0, código 5) a Prueba interna primero, luego a Producción.
- [ ] Capturas del teléfono (mínimo 2) y gráfico de funciones 1024 × 500 para la ficha.
- [ ] Formulario de «Seguridad de los datos» y clasificación de contenido (IARC) en Play Console.
- [ ] Probar en un teléfono real: iconos, pantalla de carga, bienvenida (solo la primera vez) y el aviso de actualización.
- [ ] Al publicar la app en Play, poner el enlace de Google Play en Sistema → Versiones de las apps.
- [ ] Cada versión nueva: subir `version` en `app.json` y la versión mínima/última en el panel.
- [ ] Mover el proyecto de Expo de la cuenta `mallku` a la organización `blakor` (si se quiere).

### Notificaciones
- [ ] Probar avisos con la app cerrada: hace falta un development build (no Expo Go) con el token de Firebase.
- [ ] Probar el aviso automático de «radio al aire» con una emisora que se encienda y se apague.
- [ ] Decidir si el número de oyentes de la web (no del resumen) cuenta también el HLS (hoy solo Icecast).

### Medios (panel)
- [ ] Crear carpetas vacías y eliminar carpetas. Hoy una carpeta solo existe mientras tenga audios. Hay que añadir una tabla de carpetas y decidir qué pasa con los audios al borrar una (mover a «Sin carpeta» o no permitirlo si tiene audios).

### Producción (VPS)
- [ ] Dokploy reescribe `infra/prod/compose.yaml` en el servidor. Antes de cada deploy: `git checkout -- infra/prod/compose.yaml` en la copia del servidor, o el `git pull` falla y se despliega código viejo.
- [ ] Auto-deploy desactivado en Dokploy: cada cambio en `main` hay que desplegarlo a mano.
- [ ] Puerto 5450: la base de datos de otro proyecto (admin) está expuesta a internet. Cerrarla o moverla a una red interna.
- [ ] Contraseña del superadmin muy corta: cambiar antes de dar la URL a más gente.
- [ ] Clave de la API de Dokploy pegada en el chat: rotarla en el panel de Dokploy.
- [ ] Stream de radio y DJ sin TLS (`http://IP:800N`). La web usa HLS por `https`; el MP3 de respaldo puede bloquearse en algunos navegadores.
- [ ] `respaldo.ts`: las contraseñas de los locutores van en claro dentro de la copia.
- [ ] El firewall del VPS (ufw) está apagado. Las reglas de la radio están en DOCKER-USER (servicio `luz-radio-firewall`).

### Web y panel
- [ ] Revisar el panel como cliente (cuenta admin): la página de Sistema y los mensajes de permiso.
- [ ] Limpiar la caché de Vite cuando aparezca «Outdated Optimize Dep» (`rm -rf apps/panel/node_modules/.vite`).
