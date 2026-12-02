CREATE TABLE "time_shares" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" uuid,
	"name" text NOT NULL,
	"token" text NOT NULL,
	"client_id" uuid,
	"project_ids" uuid[] DEFAULT '{}' NOT NULL,
	"period" text NOT NULL,
	"from_date" date,
	"to_date" date,
	"billable_only" boolean DEFAULT false NOT NULL,
	"show_amounts" boolean DEFAULT false NOT NULL,
	"show_members" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"last_viewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_shares_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "workspace_profiles" ADD COLUMN "portal_time" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "time_shares" ADD CONSTRAINT "time_shares_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_shares" ADD CONSTRAINT "time_shares_created_by_member_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."member"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_shares" ADD CONSTRAINT "time_shares_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_shares_workspace_id_index" ON "time_shares" USING btree ("workspace_id");--> statement-breakpoint
INSERT INTO "permissions" ("key", "resource", "action", "description")
VALUES ('time.share', 'time', 'share', 'Share time reports by link')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "id", 'time.share' FROM "roles" WHERE "is_system" AND "slug" = 'admin'
ON CONFLICT DO NOTHING;
