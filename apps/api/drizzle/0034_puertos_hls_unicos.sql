ALTER TABLE "stations" ADD COLUMN "control_port" integer;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "hls" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "hls_fmp4" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Datos de las estaciones que ya existen: lo que usa hoy el proceso (puerto de control = oyentes + 4, como puertosDeBloque)
UPDATE "stations" SET "control_port" = "icecast_port" + 4 WHERE "icecast_port" > 0;--> statement-breakpoint
-- Lo que decía config/hls_fmp4.txt hoy (solo «musica»)
UPDATE "stations" SET "hls_fmp4" = true WHERE "slug" = 'musica';--> statement-breakpoint
CREATE UNIQUE INDEX "stations_icecast_port_idx" ON "stations" USING btree ("icecast_port") WHERE "stations"."icecast_port" > 0;--> statement-breakpoint
CREATE UNIQUE INDEX "stations_harbor_port_idx" ON "stations" USING btree ("harbor_port") WHERE "stations"."harbor_port" > 0;--> statement-breakpoint
CREATE UNIQUE INDEX "stations_control_port_idx" ON "stations" USING btree ("control_port") WHERE "stations"."control_port" > 0;
