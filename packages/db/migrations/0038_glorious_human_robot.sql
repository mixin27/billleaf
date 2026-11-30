CREATE TABLE "portfolio_pages" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"handle" text,
	"published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"tagline" text,
	"about" text,
	"location" text,
	"languages" text[] DEFAULT '{}' NOT NULL,
	"website" text,
	"blocks" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolio_services" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"from_amount" bigint,
	"currency" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolio_snapshots" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"points" integer NOT NULL,
	"stage" integer NOT NULL,
	"badges" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stats" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolio_work" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text NOT NULL,
	"summary" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"year" integer,
	"client_name" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "portfolio_pages" ADD CONSTRAINT "portfolio_pages_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_services" ADD CONSTRAINT "portfolio_services_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ADD CONSTRAINT "portfolio_snapshots_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_work" ADD CONSTRAINT "portfolio_work_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_pages_handle_index" ON "portfolio_pages" USING btree ("handle");--> statement-breakpoint
CREATE INDEX "portfolio_services_workspace_id_position_index" ON "portfolio_services" USING btree ("workspace_id","position");--> statement-breakpoint
CREATE INDEX "portfolio_work_workspace_id_position_index" ON "portfolio_work" USING btree ("workspace_id","position");--> statement-breakpoint
INSERT INTO "permissions" ("key", "resource", "action", "description")
VALUES
  ('portfolio.read', 'portfolio', 'read', 'View the workspace''s public portfolio settings'),
  ('portfolio.manage', 'portfolio', 'manage', 'Edit, publish and unpublish the public portfolio')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "id", 'portfolio.read' FROM "roles"
WHERE "is_system" AND "slug" IN ('admin', 'member', 'accountant')
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "id", 'portfolio.manage' FROM "roles" WHERE "is_system" AND "slug" = 'admin'
ON CONFLICT DO NOTHING;
