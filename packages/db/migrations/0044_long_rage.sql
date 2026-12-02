ALTER TABLE "payment_accounts" ADD COLUMN "asset" text;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD COLUMN "network" text;--> statement-breakpoint
ALTER TABLE "platform_payment_accounts" ADD COLUMN "asset" text;--> statement-breakpoint
ALTER TABLE "platform_payment_accounts" ADD COLUMN "network" text;