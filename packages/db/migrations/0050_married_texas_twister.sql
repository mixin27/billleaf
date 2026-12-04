ALTER TABLE "invoices" DROP CONSTRAINT "invoices_quoteId_unique";--> statement-breakpoint
ALTER TABLE "workspace_profiles" ADD COLUMN "auto_send_deposit_invoices" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_type" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_value" bigint;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_amount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_quoteId_kind_unique" UNIQUE("quote_id","kind");