CREATE TABLE "dispositivos_notificaciones" (
	"id" text PRIMARY KEY NOT NULL,
	"tipos" text[] DEFAULT '{"noticia","agenda","radio","general"}' NOT NULL,
	"vaciada_hasta" timestamp with time zone,
	"creado_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lecturas_notificaciones" (
	"dispositivo_id" text NOT NULL,
	"notificacion_id" uuid NOT NULL,
	"leida_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lecturas_notificaciones_dispositivo_id_notificacion_id_pk" PRIMARY KEY("dispositivo_id","notificacion_id")
);
--> statement-breakpoint
CREATE TABLE "notificaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"titulo" text NOT NULL,
	"texto" text DEFAULT '' NOT NULL,
	"tipo" text DEFAULT 'general' NOT NULL,
	"enlace" text DEFAULT '' NOT NULL,
	"creada_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lecturas_notificaciones" ADD CONSTRAINT "lecturas_notificaciones_dispositivo_id_dispositivos_notificaciones_id_fk" FOREIGN KEY ("dispositivo_id") REFERENCES "public"."dispositivos_notificaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lecturas_notificaciones" ADD CONSTRAINT "lecturas_notificaciones_notificacion_id_notificaciones_id_fk" FOREIGN KEY ("notificacion_id") REFERENCES "public"."notificaciones"("id") ON DELETE cascade ON UPDATE no action;