ALTER TABLE "pagos" ADD COLUMN "tipo" text DEFAULT 'otro' NOT NULL;--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "activity_id" uuid;--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "registration_id" uuid;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE set null ON UPDATE no action;