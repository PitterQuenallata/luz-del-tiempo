# Volumen de la radio (LUFS)

Pedido 2026-11-30: «la señal está muy baja» y medir en el panel cuánto está saliendo.

## Causa

La radio no tenía ningún procesamiento de volumen: cada audio salía tal como estaba grabado.
En la biblioteca de prueba hay audios a -8 LUFS (muy fuertes) y otros a -25 LUFS (muy bajos).
En producción la principal salía a unos -21 LUFS, 5 dB por debajo del estándar de streaming.

## Lo que se hizo (en local, sin desplegar)

- **radio-api mide cada audio una vez** (`apps/radio-api/src/volumen.ts`): usa ffmpeg EBU R128 en segundo plano,
  de a uno y con `nice 19`. Guarda `config/volumen.txt` y vuelve a medir solo lo nuevo o modificado, cada 2 min.
- **Liquidsoap aplica la ganancia por audio** (`radio.liq`): lleva cada audio a **-16 LUFS** (entre -15 y +15 dB).
  Es lo mismo que la normalización de AzuraCast. Un audio que todavía no se midió suena como está.
- **Locutor en vivo**: nivelador automático (`normalize`, LUFS, ±10 dB, sube despacio).
- **Limitador final** a -1,5 dB: subir un audio bajo no satura.
- **Medidor al aire**: Liquidsoap escribe cada segundo `ahora/<slug>.vol` con el LUFS corto (3 s), el momentáneo,
  el promedio del audio, la hora y si hay un locutor conectado.
- **Panel**: tarjeta «Volumen al aire» en Resumen de la estación y en el dashboard (Inicio).

Probado en local: las emisoras pasaron de -21 a entre -15 y -17 LUFS.

## Pendiente

- [ ] Desplegar: radio-api (imagen nueva), `radio.liq` (reinicio por estación) y API y panel.
- [ ] La primera medición en el VPS recorre toda la biblioteca. Calcular cuánto tarda con los audios reales
      (prédicas largas: unos segundos de CPU por cada hora de audio).
- [ ] Escuchar en un teléfono que el nivel de las prédicas y la música quede parejo.
- [ ] ¿Objetivo ajustable desde el panel (-14 / -16 / -18)? Hoy es fijo en -16 (`OBJETIVO_LUFS`).
- [ ] Mostrar el LUFS de cada audio en Medios (`GET /v1/volumen?carpeta=` ya lo entrega).
