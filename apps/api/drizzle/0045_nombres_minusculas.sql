-- Los nombres de personas se guardan en minúsculas; la API y las pantallas les ponen la inicial al mostrarlos.
-- Se limpian los espacios sobrantes y todo pasa a minúsculas (lower() de Postgres respeta tildes con la collation UTF-8).
UPDATE "users" SET
  "name" = lower(btrim(regexp_replace("name", '\s+', ' ', 'g'))),
  "first_name" = lower(btrim(regexp_replace("first_name", '\s+', ' ', 'g'))),
  "last_name" = lower(btrim(regexp_replace("last_name", '\s+', ' ', 'g')));
--> statement-breakpoint
UPDATE "people" SET "name" = lower(btrim(regexp_replace("name", '\s+', ' ', 'g')));
--> statement-breakpoint
UPDATE "registrations" SET "full_name" = lower(btrim(regexp_replace("full_name", '\s+', ' ', 'g')));
