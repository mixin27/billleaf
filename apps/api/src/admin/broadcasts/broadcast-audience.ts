import type {
  BroadcastAudience,
  BroadcastChannel,
  BroadcastKind,
} from "@workspace/contracts"
import {
  type Database,
  member,
  notificationSettings,
  organization,
  pushDevices,
  user,
  workspaceSubscriptions,
} from "@workspace/db"
import {
  and,
  eq,
  exists,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

/** Users who can get any broadcast: verified, not banned. */
export const reachable = (): SQL =>
  and(
    eq(user.emailVerified, true),
    or(
      isNull(user.banned),
      eq(user.banned, false),
      sql`(${user.banExpires} is not null and ${user.banExpires} < now())`
    )
  )!

/**
 * Product news only goes to users who opted in: to emails
 * (`marketing_emails`), or to "News from Billleaf" pushes (a saved
 * `platform.news` choice; it's off until turned on).
 */
export const consents = (
  kind: BroadcastKind,
  channel: BroadcastChannel = "email"
): SQL | undefined => {
  if (kind !== "marketing") return undefined
  if (channel === "email") return eq(user.marketingEmails, true)
  return sql`exists (select 1 from ${notificationSettings} where ${notificationSettings.userId} = ${user.id} and ${notificationSettings.type} = 'platform.news' and ${notificationSettings.enabled})`
}

/** The user has a phone that gets pushes. */
export const hasPhone = (): SQL =>
  sql`exists (select 1 from ${pushDevices} where ${pushDevices.userId} = ${user.id})`

/** Who the audience is, before consent and reachability. */
export function audienceFilter(db: Database, a: BroadcastAudience): SQL {
  const ownerOf = (plan?: string) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(member)
        .leftJoin(
          workspaceSubscriptions,
          eq(workspaceSubscriptions.workspaceId, member.organizationId)
        )
        .where(
          and(
            eq(member.userId, user.id),
            eq(member.role, "owner"),
            plan
              ? sql`coalesce(${workspaceSubscriptions.planKey}, 'free') = ${plan}`
              : undefined
          )
        )
    )
  switch (a.type) {
    case "all":
      return sql`true`
    case "owners":
      return ownerOf()
    case "plan":
      return ownerOf(a.plan)
    case "workspaces":
      return exists(
        db
          .select({ one: sql`1` })
          .from(member)
          .innerJoin(organization, eq(organization.id, member.organizationId))
          .where(
            and(eq(member.userId, user.id), inArray(organization.slug, a.slugs))
          )
      )
    case "emails":
      return inArray(sql`lower(${user.email})`, a.emails)
  }
}

export interface AudienceUser {
  id: string
  email: string
}

/** Everyone a broadcast of this kind reaches now. */
export async function resolveAudience(
  db: Database,
  kind: BroadcastKind,
  audience: BroadcastAudience,
  channel: BroadcastChannel = "email"
): Promise<AudienceUser[]> {
  return db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(
      and(audienceFilter(db, audience), reachable(), consents(kind, channel))
    )
    .orderBy(user.createdAt)
}
