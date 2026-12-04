import { Injectable } from "@nestjs/common"
import {
  cashbooks,
  clients,
  files,
  invoices,
  member,
  receiptScans,
} from "@workspace/db"
import { and, count, eq, gte, isNotNull, isNull, sum } from "drizzle-orm"

import { RequestContext } from "../common/context/request-context.js"
import { InjectDb, type Database } from "../core/database/database.module.js"
import { todayIn } from "../modules/documents/party-snapshot.js"
import type { LimitKey } from "./plans.js"

/** Current consumption of each plan limit for the active workspace. */
@Injectable()
export class UsageService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext
  ) {}

  async members(): Promise<number> {
    const [r] = await this.db
      .select({ n: count() })
      .from(member)
      .where(eq(member.organizationId, this.ctx.workspaceId))
    return r?.n ?? 0
  }

  async clients(): Promise<number> {
    const [r] = await this.db
      .select({ n: count() })
      .from(clients)
      .where(
        and(
          eq(clients.workspaceId, this.ctx.workspaceId),
          isNull(clients.archivedAt)
        )
      )
    return r?.n ?? 0
  }

  /** Invoices issued (numbered) with an issue date in the current month. */
  async invoicesPerMonth(timeZone: string): Promise<number> {
    const monthStart = `${todayIn(timeZone).slice(0, 7)}-01`
    const [r] = await this.db
      .select({ n: count() })
      .from(invoices)
      .where(
        and(
          eq(invoices.workspaceId, this.ctx.workspaceId),
          isNotNull(invoices.number),
          gte(invoices.issueDate, monthStart)
        )
      )
    return r?.n ?? 0
  }

  /** Receipts read by AI (successfully) since the 1st of this month. */
  async receiptScansPerMonth(timeZone: string): Promise<number> {
    const monthStart = monthStartUtc(timeZone)
    const [r] = await this.db
      .select({ n: count() })
      .from(receiptScans)
      .where(
        and(
          eq(receiptScans.workspaceId, this.ctx.workspaceId),
          eq(receiptScans.status, "succeeded"),
          gte(receiptScans.createdAt, monthStart)
        )
      )
    return r?.n ?? 0
  }

  /** Stored file size in MB (rounded up to 0.1). */
  async storageMb(): Promise<number> {
    const [r] = await this.db
      .select({ bytes: sum(files.size) })
      .from(files)
      .where(eq(files.workspaceId, this.ctx.workspaceId))
    return Math.ceil((Number(r?.bytes ?? 0) / 1_048_576) * 10) / 10
  }

  /** Active (not archived) cashbooks. */
  async cashbooks(): Promise<number> {
    const [r] = await this.db
      .select({ n: count() })
      .from(cashbooks)
      .where(
        and(
          eq(cashbooks.workspaceId, this.ctx.workspaceId),
          isNull(cashbooks.archivedAt)
        )
      )
    return r?.n ?? 0
  }

  async all(timeZone: string): Promise<Record<LimitKey, number>> {
    const [members, clientsN, invoicesN, storage, books, scans] =
      await Promise.all([
        this.members(),
        this.clients(),
        this.invoicesPerMonth(timeZone),
        this.storageMb(),
        this.cashbooks(),
        this.receiptScansPerMonth(timeZone),
      ])
    return {
      members,
      clients: clientsN,
      invoicesPerMonth: invoicesN,
      storageMb: storage,
      cashbooks: books,
      receiptScansPerMonth: scans,
    }
  }
}

/**
 * The instant the current month began in `timeZone` (midnight on the 1st,
 * local time), as a Date for comparing timestamps.
 */
export function monthStartUtc(timeZone: string, now = new Date()): Date {
  const first = `${todayIn(timeZone, now).slice(0, 7)}-01`
  // Offset of the zone at that local midnight: format the UTC guess back in
  // the zone and correct by the difference.
  const guess = new Date(`${first}T00:00:00Z`)
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(guess)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  const local = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute")
  )
  return new Date(guess.getTime() - (local - guess.getTime()))
}
