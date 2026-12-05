ALTER TABLE "broadcasts" ADD COLUMN "channel" text DEFAULT 'email' NOT NULL;--> statement-breakpoint
ALTER TABLE "broadcasts" ADD COLUMN "push_path" text;