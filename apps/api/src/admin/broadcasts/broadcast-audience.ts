import type { BroadcastAudience, BroadcastKind } from "@workspace/contracts"
import {
  type Database,
  member,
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

/** Product news only goes to users who opted in. */
export const consents = (kind: BroadcastKind): SQL | undefined =>
  kind === "marketing" ? eq(user.marketingEmails, true) : undefined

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
  audience: BroadcastAudience
): Promise<AudienceUser[]> {
  return db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(audienceFilter(db, audience), reachable(), consents(kind)))
    .orderBy(user.createdAt)
}
