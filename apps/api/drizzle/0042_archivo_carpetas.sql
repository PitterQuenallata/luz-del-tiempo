CREATE TABLE "archivo_carpetas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid,
	"radio_id" uuid,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "archivo_carpetas" ADD CONSTRAINT "archivo_carpetas_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archivo_carpetas" ADD CONSTRAINT "archivo_carpetas_radio_id_radios_id_fk" FOREIGN KEY ("radio_id") REFERENCES "public"."radios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "archivo_carpetas_estacion_idx" ON "archivo_carpetas" USING btree ("station_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "archivo_carpetas_emisora_idx" ON "archivo_carpetas" USING btree ("radio_id","name");--> statement-breakpoint
INSERT INTO "archivo_carpetas" ("station_id", "name") SELECT DISTINCT "station_id", "folder" FROM "station_tracks" WHERE "station_id" IS NOT NULL AND "folder" <> '' ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "archivo_carpetas" ("radio_id", "name") SELECT DISTINCT "radio_id", "folder" FROM "station_tracks" WHERE "radio_id" IS NOT NULL AND "folder" <> '' ON CONFLICT DO NOTHING;
