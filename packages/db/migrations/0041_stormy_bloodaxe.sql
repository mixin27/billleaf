CREATE TABLE "portfolio_page_stats" (
	"workspace_id" uuid NOT NULL,
	"day" date NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"visitors" integer DEFAULT 0 NOT NULL,
	"hire_opens" integer DEFAULT 0 NOT NULL,
	"hire_requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "portfolio_page_stats_workspace_id_day_pk" PRIMARY KEY("workspace_id","day")
);
--> statement-breakpoint
ALTER TABLE "portfolio_pages" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "portfolio_pages" ADD COLUMN "ranked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ADD COLUMN "year_points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ADD COLUMN "rank_band" text;--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ADD COLUMN "rank_year" integer;--> statement-breakpoint
ALTER TABLE "portfolio_page_stats" ADD CONSTRAINT "portfolio_page_stats_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;