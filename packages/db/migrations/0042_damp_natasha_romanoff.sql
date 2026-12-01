CREATE TABLE "portfolio_year_recaps" (
	"workspace_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"start_level" integer NOT NULL,
	"end_level" integer NOT NULL,
	"tiers" jsonb NOT NULL,
	"clients_band" text,
	"hours_band" text,
	"rank_band" text,
	"category" text,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"emailed_at" timestamp with time zone,
	CONSTRAINT "portfolio_year_recaps_workspace_id_year_pk" PRIMARY KEY("workspace_id","year")
);
--> statement-breakpoint
ALTER TABLE "portfolio_year_recaps" ADD CONSTRAINT "portfolio_year_recaps_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;