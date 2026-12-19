ALTER TABLE "workspace_profiles" ADD COLUMN "email_bcc" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "email_cc" text[] DEFAULT '{}' NOT NULL;