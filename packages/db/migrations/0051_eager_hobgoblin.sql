CREATE TABLE "workspace_feature_optins" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"feature_key" text NOT NULL,
	"enabled_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_feature_optins_workspaceId_featureKey_unique" UNIQUE("workspace_id","feature_key")
);
--> statement-breakpoint
ALTER TABLE "workspace_feature_optins" ADD CONSTRAINT "workspace_feature_optins_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_feature_optins" ADD CONSTRAINT "workspace_feature_optins_enabled_by_user_id_user_id_fk" FOREIGN KEY ("enabled_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_feature_optins_feature_key_index" ON "workspace_feature_optins" USING btree ("feature_key");