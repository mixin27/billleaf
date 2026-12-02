import { Injectable } from "@nestjs/common"
import { clients, organization, projects, timeShares } from "@workspace/db"
import { and, desc, eq, inArray } from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"

export type TimeShareRow = typeof timeShares.$inferSelect & {
  clientName: string | null
}

/** Shared time reports (ADR-0026). Workspace-scoped except `byToken`. */
@Injectable()
export class TimeSharesRepository {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext
  ) {}

  private select() {
    return this.db
      .select({ share: timeShares, clientName: clients.name })
      .from(timeShares)
      .leftJoin(clients, eq(clients.id, timeShares.clientId))
  }

  private static flatten(r: {
    share: typeof timeShares.$inferSelect
    clientName: string | null
  }): TimeShareRow {
    return { ...r.share, clientName: r.clientName }
  }

  async list(): Promise<TimeShareRow[]> {
    const rows = await this.select()
      .where(eq(timeShares.workspaceId, this.ctx.workspaceId))
      .orderBy(desc(timeShares.createdAt))
    return rows.map(TimeSharesRepository.flatten)
  }

  async get(id: string): Promise<TimeShareRow | null> {
    const [row] = await this.select().where(
      and(
        eq(timeShares.workspaceId, this.ctx.workspaceId),
        eq(timeShares.id, id)
      )
    )
    return row ? TimeSharesRepository.flatten(row) : null
  }

  /** The public link: any workspace (the token is the key). */
  async byToken(token: string) {
    const [row] = await this.db
      .select({
        share: timeShares,
        clientName: clients.name,
        workspaceName: organization.name,
      })
      .from(timeShares)
      .innerJoin(organization, eq(organization.id, timeShares.workspaceId))
      .leftJoin(clients, eq(clients.id, timeShares.clientId))
      .where(eq(timeShares.token, token))
    return row
      ? {
          ...TimeSharesRepository.flatten(row),
          workspaceName: row.workspaceName,
        }
      : null
  }

  async insert(values: typeof timeShares.$inferInsert) {
    const [row] = await this.db
      .insert(timeShares)
      .values({ ...values, workspaceId: this.ctx.workspaceId })
      .returning({ id: timeShares.id })
    return row!.id
  }

  async update(id: string, values: Partial<typeof timeShares.$inferInsert>) {
    await this.db
      .update(timeShares)
      .set(values)
      .where(
        and(
          eq(timeShares.workspaceId, this.ctx.workspaceId),
          eq(timeShares.id, id)
        )
      )
  }

  async remove(id: string) {
    await this.db
      .delete(timeShares)
      .where(
        and(
          eq(timeShares.workspaceId, this.ctx.workspaceId),
          eq(timeShares.id, id)
        )
      )
  }

  async markViewed(id: string) {
    await this.db
      .update(timeShares)
      .set({ lastViewedAt: new Date() })
      .where(eq(timeShares.id, id))
  }

  /** Whether these ids are this workspace's clients / projects. */
  async clientExists(id: string) {
    const [row] = await this.db
      .select({ id: clients.id })
      .from(clients)
      .where(
        and(eq(clients.workspaceId, this.ctx.workspaceId), eq(clients.id, id))
      )
    return Boolean(row)
  }

  async clientName(id: string) {
    const [row] = await this.db
      .select({ name: clients.name })
      .from(clients)
      .where(
        and(eq(clients.workspaceId, this.ctx.workspaceId), eq(clients.id, id))
      )
    return row?.name ?? null
  }

  async projectsOf(ids: string[]) {
    if (!ids.length) return []
    return this.db
      .select({ id: projects.id, clientId: projects.clientId })
      .from(projects)
      .where(
        and(
          eq(projects.workspaceId, this.ctx.workspaceId),
          inArray(projects.id, ids)
        )
      )
  }
}
