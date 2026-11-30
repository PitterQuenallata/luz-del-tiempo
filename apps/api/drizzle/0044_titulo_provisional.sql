ALTER TABLE "station_tracks" ADD COLUMN "titulo_provisional" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Audios ya subidos: el título igual al nombre del archivo se marca provisional. La API vuelve a leer las
-- etiquetas de esos audios al arrancar: si traen título (aunque sea igual al nombre), deja de ser provisional.
UPDATE "station_tracks" SET "titulo_provisional" = true WHERE "title" = regexp_replace("storage_key", '\.[^.]+$', '');
--> statement-breakpoint
-- Artistas de relleno que traían algunos archivos (WhatsApp, conversores): cuentan como «sin artista»
UPDATE "station_tracks" SET "artist" = NULL WHERE lower(trim("artist")) IN ('<unknown>', 'unknown', 'desconocido', 'artista desconocido', 'unknown artist', 'various artists', 'n/a', '-');
