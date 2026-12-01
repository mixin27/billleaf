CREATE TABLE "portfolio_inquiries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"company" text,
	"message" text NOT NULL,
	"budget" text,
	"status" text DEFAULT 'new' NOT NULL,
	"client_id" uuid,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolio_testimonials" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"invoice_id" uuid,
	"body" text NOT NULL,
	"author_name" text NOT NULL,
	"author_role" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"consent_email" text,
	"ip_address" text,
	"user_agent" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "portfolio_pages" ADD COLUMN "hire_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolio_pages" ADD COLUMN "hire_intro" text;--> statement-breakpoint
ALTER TABLE "portfolio_inquiries" ADD CONSTRAINT "portfolio_inquiries_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_inquiries" ADD CONSTRAINT "portfolio_inquiries_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_testimonials" ADD CONSTRAINT "portfolio_testimonials_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_testimonials" ADD CONSTRAINT "portfolio_testimonials_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_testimonials" ADD CONSTRAINT "portfolio_testimonials_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "portfolio_inquiries_workspace_id_status_created_at_index" ON "portfolio_inquiries" USING btree ("workspace_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_testimonials_workspace_id_client_id_index" ON "portfolio_testimonials" USING btree ("workspace_id","client_id");--> statement-breakpoint
CREATE INDEX "portfolio_testimonials_workspace_id_status_index" ON "portfolio_testimonials" USING btree ("workspace_id","status");