CREATE TABLE "delivery_alerts" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"count" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_deletions" (
	"key" text PRIMARY KEY NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_accounts" ADD COLUMN "last_gateway_event_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_alerts" ADD CONSTRAINT "delivery_alerts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_alert_workspace_kind" ON "delivery_alerts" USING btree ("workspace_id","kind");--> statement-breakpoint
CREATE INDEX "media_assets_age_idx" ON "media_assets" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "messages_media_key_idx" ON "messages" USING btree ("media_key");--> statement-breakpoint
CREATE INDEX "scheduled_asset_idx" ON "scheduled_messages" USING btree ("media_asset_id");--> statement-breakpoint
CREATE INDEX "scheduled_media_key_idx" ON "scheduled_messages" USING btree ("media_key");