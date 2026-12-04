import { index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { organization, user } from "./auth.js"

/**
 * A workspace that turned on a beta feature in Settings → Labs (ADR-0030).
 * The flag's rule decides whether the beta is open to opt-ins at all.
 */
export const workspaceFeatureOptins = pgTable(
  "workspace_feature_optins",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** A FlagKey from the catalog in contracts. */
    featureKey: text().notNull(),
    enabledByUserId: uuid().references(() => user.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => [unique().on(t.workspaceId, t.featureKey), index().on(t.featureKey)]
)
