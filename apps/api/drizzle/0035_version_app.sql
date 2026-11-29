ALTER TABLE "sistema_ajustes" ADD COLUMN "app_version_minima" text DEFAULT '1.0.0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sistema_ajustes" ADD COLUMN "app_version_ultima" text DEFAULT '1.0.0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sistema_ajustes" ADD COLUMN "app_url_actualizacion" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sistema_ajustes" ADD COLUMN "app_mensaje_actualizacion" text DEFAULT '' NOT NULL;