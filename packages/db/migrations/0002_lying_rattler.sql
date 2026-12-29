ALTER TABLE "scheduled_messages" ALTER COLUMN "to_phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_messages" ALTER COLUMN "timezone" SET DEFAULT 'UTC';--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "timezone" SET DEFAULT 'UTC';--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "country" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "scheduled_messages" ADD COLUMN "status_meta" jsonb;