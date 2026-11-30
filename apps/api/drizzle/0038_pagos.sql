CREATE TABLE "pagos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fecha" timestamp with time zone NOT NULL,
	"nombre" text NOT NULL,
	"concepto" text NOT NULL,
	"monto" integer NOT NULL,
	"moneda" text DEFAULT 'BOB' NOT NULL,
	"medio" text DEFAULT 'efectivo' NOT NULL,
	"nota" text,
	"registrado_por" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_registrado_por_users_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pagos_fecha_idx" ON "pagos" USING btree ("fecha");
--> statement-breakpoint
INSERT INTO "permissions" ("key", "descripcion", "grupo") VALUES ('pagos:gestionar', 'Registrar y revisar pagos (contaduría)', 'pagos') ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key") SELECT "id", 'pagos:gestionar' FROM "roles" WHERE "key" IN ('superadmin', 'admin') ON CONFLICT DO NOTHING;
