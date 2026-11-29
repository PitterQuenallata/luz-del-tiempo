# UX del panel: vistas claras para el cliente

Objetivo: que el cliente entienda el panel sin manual. Hoy el menú tiene 15 ítems sueltos,
las secciones no se enlazan entre sí y quedaron residuos de la plantilla (Blakor) que confunden.
Solo se toca `apps/panel` (la web pública y la API no cambian; las rutas que ya existen
pueden redirigir a las nuevas para no romper enlaces guardados).

Estamos en desarrollo: cada fase deja el panel funcionando y se verifica en el navegador.

## Diagnóstico (2026-11-29, rama `mejora/ux-panel`)

| Tema | Hoy | Problema |
|---|---|---|
| Menú «Sitio web» | 7 ítems: Portada y áreas, Noticias, Agenda, Videos, En vivo, Datos del ministerio, Notificaciones | Demasiado suelto; el patrón de pestañas ya existe en `/contenido` (Portada/Áreas/Personas) y en `/estacion/$id` pero no se aplicó parejo |
| Enlaces entre secciones | Casi ninguno | Inicio solo enlaza a Usuarios; los breadcrumbs («Sitio web / En vivo») son texto muerto; no hay botón «Ver mi web»; En vivo no enlaza con Radio |
| Pista falsa | El editor de Agenda dice «agrega personas en Sitio web / Equipo» | «Equipo» no existe: las personas están en Contenido → pestaña Personas |
| Residuos de plantilla | Buscador dice «clientes, pagos»; Cmd+K tiene categoría «Comercio»; personalizador con 6 layouts, acentos y tipografías; 3 toasters a la vez (Sileo, Sonner, Pill); campanita del topbar sin acción | Es un juguete de desarrollador: el cliente lo toca y se pierde |
| Bugs chicos | «Perfil» del sidebar se ilumina en `/usuarios`; grid de 3 columnas con 2 botones; «Ajustes de Perfil» manda a `/usuarios?tab=account`; breadcrumbs inconsistentes («Principal / Noticias» vs «Sitio web / Agenda»); menú dice «Portada y áreas» y la página «Contenido web»; menú «Medios» → ruta `/archivos` | Ruido visual y pistas contradictorias |

## Fase 1: «Sitio web» como una página con pestañas (HECHA)

Una sola entrada de menú «Sitio web» (`/sitio`) con pestañas, reusando el patrón de
`contenido-page.tsx` y sus tab en el hash (`?tab=...`):

- Pestañas: **Portada**, **Áreas**, **Personas**, **Noticias**, **Agenda**, **Videos**, **En vivo**, **Datos**.
- Las páginas actuales pasan a ser componentes de pestaña (los editores siguen en sus rutas:
  `/noticias/nueva`, `/agenda/$id`, etc., con «Volver» a su pestaña).
- `Notificaciones` sale de «Sitio web»: pasa a «Administración» (es avisos, no contenido de la web).
- Las rutas viejas (`/contenido`, `/noticias`, `/agenda`, `/videos`, `/en-vivo`, `/datos-ministerio`)
  redirigen a `/sitio?tab=…` para no romper marcadores.
- Menú resultante: Inicio / **Sitio web** / Radio (Emisoras, Medios, Informes, Servidor) /
  Administración (Usuarios, Donaciones, Auditoría, Notificaciones, Sistema). De 15 ítems a ~10.
- El título de la página y el breadcrumb dicen lo mismo que el menú («Sitio web»).

Verificar: entrar a cada pestaña, editar y guardar en cada una, y que una ruta vieja caiga en su pestaña.

Estado (2026-11-29, rama `mejora/ux-panel`):
- Nueva página `sitio-page.tsx` con las 8 pestañas; las páginas viejas (noticias, agenda, videos,
  en vivo, datos) quedaron como cuerpo de pestaña (sin su cabecera propia); `contenido-page.tsx` borrada.
- Las rutas viejas redirigen a su pestaña (`/contenido` conserva su `?tab=…`); los editores y sus
  «Volver»/«Cancelar» ya apuntan a `/sitio?tab=…`.
- Menú: Principal (Inicio, Sitio web), Radio (sin cambios), Administración (+ Notificaciones).
- Verificado: `pnpm --filter panel build` sin errores; el dev server de Vite transforma todos los
  archivos tocados (200).
- Pendiente de verificar a mano en el navegador: recorrido con superadmin y con un usuario de solo
  contenido (permisos), edición y guardado en cada pestaña, y caída de marcadores viejos.

## Fase 2: limpiar los residuos de la plantilla (HECHA)

- Buscador del topbar: texto «Buscar secciones…» (nada de clientes/pagos).
- Cmd+K: quitar la categoría «Comercio» y sus iconos; que solo busque secciones y acciones reales del panel.
- Personalizador de diseño: ocultarlo para el cliente (o quitarlo y fijar el preset «sidebar clásico»).
- Campanita del topbar: quitarla o enlazarla a `/notificaciones` (hoy no hace nada y muestra un punto rojo falso).
- Dejar un solo sistema de toasts: el pill (es el que usan los módulos). Quitar Sileo y Sonner del shell.
- Sonidos de interfaz: dejar el interruptor, apagado por defecto.

Verificar: no queda texto de «clientes/pagos/Comercio», un solo toast visible al guardar, y el cliente
no puede cambiar el layout (o ya no existe la opción).

Estado (2026-11-29, rama `mejora/ux-panel`):
- Decisiones tomadas: personalizador **oculto por rol** (solo con permiso `sistema:respaldos`, o sea
  superadmin: botón del topbar, el panel lateral y las entradas de presets/glass del Cmd+K);
  sonidos **apagados por defecto** (el interruptor los activa).
- Toasts: se descubrió que `pillToast` (lo que usan los módulos) delegaba en sileo. Ahora `pillToast`
  ES el pill invertido (top-right); se quitaron Sileo y Sonner del shell, y el login usa PillToaster.
  Borrados: `shared/lib/notify.ts`, `shared/components/ui/sonner.tsx` y el `@import` de sileo en el CSS.
- Cmd+K: fuera «Comercio», «Seguimiento de envíos», «Consola de logs», «2FA», «Documentación» y
  «Guía del Kit»; quedan tema, sonido, perfil y la navegación real. El modal de atajos (⌘/) entero era
  guía de la plantilla: eliminado (`keyboard-shortcuts-modal.tsx` y su botón del topbar).
- Campanita: ahora navega a `/notificaciones` y solo se muestra con permiso `contenido:editar`;
  el punto rojo falso se quitó.
- Verificado: `pnpm --filter panel build` sin errores; dev server transforma los archivos tocados (200).
- Pendiente a mano: guardar algo y ver el toast pill; entrar como usuario no superadmin y confirmar
  que no ve el personalizador ni las entradas de presets en Cmd+K.

## Fase 3: conectar las secciones (HECHA)

- Inicio con accesos reales: Nueva noticia, Nueva actividad, Encender «En vivo», Abrir mi estación,
  Ver mi web (enlace externo a la web pública). Las tarjetas de usuarios solo se muestran a quien
  tiene `usuarios:gestionar`; el resto ve accesos de contenido/radio según sus permisos.
- Botón «Ver en la web» en las pestañas de Sitio web (abre la página pública correspondiente:
  noticias → `/noticias`, agenda → `/agenda`, personas → `/nosotros`, datos → `/contacto`, etc.).
- Breadcrumbs clicables («Sitio web» lleva a `/sitio`).
- Editor de Agenda: la pista «agrega personas…» enlaza a `/sitio?tab=personas` y dice el nombre real.
- En vivo: enlace a la sección de Radio («¿transmites por la radio? Abre tu estación») para quien tenga permiso.

Verificar: desde Inicio se llega en un clic a cada tarea frecuente; desde cada pestaña se abre la web pública.

Estado (2026-11-29, rama `mejora/ux-panel`):
- Nuevos: `shared/lib/web-url.ts` (`WEB_URL`, con `VITE_WEB_URL` en `apps/panel/.env.example`) y
  `shared/components/layout/migajas.tsx` (migajas clicables; los padres «Administración» y «Cuenta»
  quedan sin enlace para no mandar a una ruta 403).
- Inicio (`dashboard-page.tsx`): accesos según permisos (contenido, radio, usuarios) + «Ver mi web»;
  las tarjetas de usuarios solo se piden a la API con `usuarios:gestionar` (`enabled` en los hooks,
  antes un usuario de solo contenido recibía 403 al entrar).
- «Ver en la web» en `/sitio` cambia según la pestaña (mapa de rutas públicas de `apps/web`).
- Migajas clicables en: usuarios, logs, donaciones (corregida a Administración), medios, emisoras,
  servidor de radio (título alineado con el menú), perfil y editor de agenda.
- En vivo: enlace a Emisoras y estaciones solo con permisos de radio.
- Verificado: `pnpm --filter panel build` sin errores; dev server transforma los archivos tocados (200).
- Pendiente a mano: recorrer Inicio con un usuario de solo contenido (sin tarjetas de usuarios ni 403)
  y abrir «Ver en la web» desde cada pestaña.

## Fase 4: bugs chicos y nombres (HECHA)

- Sidebar: «Perfil» se ilumina solo en `/perfil`; grid de 2 columnas (Perfil, Salir); quitar `settingsHover` sin usar.
- «Ajustes de Perfil» del menú de usuario apunta a `/perfil` (no a `/usuarios?tab=account`).
- Breadcrumbs con la misma categoría que el menú en todas las páginas.
- Menú y títulos alineados: «Medios» → página «Medios»; «Portada y áreas» desaparece al unificar (Fase 1).
- Revisar textos de Radio: «emisora» vs «estación» se explica una sola vez, en la cabecera de Emisoras.

Verificar: recorrer el menú completo; cada título de página coincide con su ítem de menú.

Estado (2026-11-29, rama `mejora/ux-panel`):
- Hecho todo lo anterior en la Fase 2/4 conjunta (el «Ajustes de Perfil» → `/usuarios?tab=account`
  ni siquiera existía como pestaña: caía en el directorio; ahora va a `/perfil`).
- La explicación emisora/estación ya estaba en la cabecera de Emisoras («Una emisora contiene sus
  estaciones…»): se deja como está.
- Verificado: `pnpm --filter panel build` sin errores.

## Orden y criterio de cierre

1. Fase 1 (la que más ordena), luego Fase 3 (lo que el cliente nota), Fase 2 y Fase 4 juntas al final.
2. Cada fase: `pnpm --filter panel build` sin errores y recorrido en el navegador con un usuario
   superadmin y uno de solo contenido (los permisos cambian lo que se ve).
3. Nada de cambios en API, web pública ni radio. Si una fase descubre algo fuera de alcance, se anota aquí y se decide aparte.

## Fuera de este plan

- Rediseño visual (colores, tipografías, densidad): se mantiene el sistema actual.
- La app móvil y el emisor (Tauri).
- Vocabulario emisora/estación a nivel de API y base de datos (solo textos del panel).

## Fase 5: editores de Sitio web en modales grandes (HECHA)

Pedido: en la sección Sitio web, añadir y editar se hace en modales grandes (dialog),
no en páginas aparte; el editor de imagen también es un dialog grande (ya no pantalla
completa). La estructura del modal sigue la del «editar emisora»: encabezado con título
y X, cuerpo por secciones, pie con Cancelar / Guardar.

- `DialogoContenido` gana `ancho: 'lg' | 'xl' | 'xxl'` (hasta `max-w-5xl`); el modo
  `modal` queda como predeterminado del contexto, así las pestañas montan los Dialog
  directamente.
- Editor de imagen (`editor-imagen.tsx`): de overlay a pantalla completa pasa a dialog
  grande centrado (`max-w-6xl`, `h-[85vh]`, z-60 para quedar por encima del modal).
- Cada pestaña de /sitio abre su editor con parámetro en el hash:
  - Portada, Áreas, Personas, Noticias, Agenda: `?tab=…&editar=nueva|<id>`.
  - Videos: `?tab=videos&editar=nueva|<id>` y `&serie=nueva|<id>` para series.
  - `navegar.ts` gana `useParamHash(nombre)` para leer esos parámetros reactivo.
- Agenda: `ActividadEditorPage` pasa de página a modal `xxl` con todas sus secciones
  (Datos, Fechas/programa, Personas, Inscripción, Crónica, Inscritos); la lista, el
  calendario y el tab abren el modal.
- Rutas viejas de edición (`/noticias/nueva`, `/agenda/$id`, `/videos/…`,
  `/contenido/portada|areas|personas/…`) redirigen a su modal (`redirEditar` en
  `app-router.tsx`); los marcadores guardados siguen sirviendo.
- `edicion-pages.tsx` conserva solo las ediciones de radio (emisora, estación,
  programa), que siguen como página propia.
- Dashboard: «Nueva noticia» y «Nueva actividad» abren directamente el modal en /sitio.
- Verificado: `pnpm --filter panel build` sin errores; dev server transforma todos los
  archivos tocados (200). Falta la pasada visual en navegador.

## Fase 6: Donativo dentro de /sitio + Pagos en Administración (HECHA)

Análisis: lo único de la web pública que se editaba fuera de /sitio era Donaciones;
el footer ya se alimenta de «Datos del ministerio»; y no existía ningún registro
de pagos en el sistema. Se hizo:

- **Fase A**: las formas de donar y las necesidades («los motivos») pasan a la
  pestaña **Donativo** de /sitio (`donativo-tab.tsx`, misma UI que tenía la página).
  `/donaciones` redirige a `/sitio?tab=donativo`; el ítem Donaciones sale del menú.
  La pestaña «Datos del ministerio» se renombra a **«Contacto y pie»** (de ahí salen
  el WhatsApp, correo, redes y enlace de la app que se ven en el footer y en Contacto).
- **Fase B**: nueva página **Administración → Pagos** (permiso nuevo `pagos:gestionar`,
  superadmin y admin): tabla de pagos con fecha, nombre, concepto, medio, monto por
  moneda (BOB/USD), nota; totales por moneda; registro y borrado manual en modal.
  Backend: tabla `pagos` (migración `0038_pagos.sql`, monto en centavos), rutas
  `GET/POST/DELETE /api/v1/pagos` con auditoría, esquema `pagoSchema` en `@luz/shared`.
- Pendiente (anotado en `docs/PENDIENTES-PRODUCCION.md`): cómo manejar costos y
  monedas USD/Bs en agenda (talleres con precio), tipo de cambio y si los pagos se
  relacionan con actividades o inscritos.
- Verificado: `tsc` de la API sin errores y `pnpm --filter panel build` OK.

## Ajuste a Fase 6 (2026-11-29, HECHO)

- Pestañas de /sitio en el orden de la web: Portada, Áreas, Agenda, Videos, Noticias,
  Quiénes somos, Donativo, En vivo, Contacto y pie.
- «Personas» pasa a llamarse **Quiénes somos** y ahora incluye la edición de la
  **misión** (frase grande) y la **historia** (párrafos) de la página /nosotros;
  antes solo se sembraban y no se podían editar (schema `datosMinisterioSchema` +
  GET/PUT `/contenido/sitio` los conservan si no se envían).
- Donativo: cada forma de donar en **su propia tarjeta** (2 columnas, guardar por
  tarjeta) y la tarjeta **QR permite subir la imagen real del QR** (con el editor
  de imagen). La web Donar la muestra en lugar del QR de muestra (`imageUrl` nuevo
  en `donacionMetodoSchema`; los métodos guardados antes siguen valiendo).
- Pendiente anotado en `docs/PENDIENTES-PRODUCCION.md`: revisar dónde aparece el QR
  de pago (web donaciones, fichas de actividades, app móvil) para que sea coherente.
