import { BadRequestException, Injectable, Logger } from "@nestjs/common"
import {
  cashbookEntryFiles,
  expenses,
  files,
  receiptScans,
} from "@workspace/db"
import { and, eq, inArray, lt, notExists, sql } from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { StorageService } from "../../core/storage/storage.service.js"

/** Scan files left unattached this long are removed (ADR-0028). */
export const SCAN_FILE_TTL_MS = 24 * 60 * 60 * 1000

type Purpose = "expense_receipt" | "cashbook_attachment"

/**
 * Files saved by a receipt scan (ADR-0028) before the expense or cashbook
 * entry exists. Saving the record claims them; the daily sweep removes the
 * ones nobody claimed.
 */
@Injectable()
export class ScannedFiles {
  private readonly logger = new Logger(ScannedFiles.name)

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext,
    private readonly storage: StorageService
  ) {}

  /**
   * Checks that each id is a scan file of this workspace, of the right
   * purpose, not attached to anything yet. Call inside the transaction that
   * attaches them.
   */
  async assertClaimable(
    ids: string[],
    purpose: Purpose,
    tx: Pick<Database, "select"> = this.db
  ): Promise<void> {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return
    const rows = await tx
      .select({ id: files.id })
      .from(files)
      .where(
        and(
          eq(files.workspaceId, this.ctx.workspaceId),
          inArray(files.id, unique),
          eq(files.purpose, purpose),
          sql`exists (select 1 from ${receiptScans} where ${receiptScans.fileId} = ${files.id})`,
          notExists(
            tx
              .select({ one: sql`1` })
              .from(expenses)
              .where(eq(expenses.receiptFileId, files.id))
          ),
          notExists(
            tx
              .select({ one: sql`1` })
              .from(cashbookEntryFiles)
              .where(eq(cashbookEntryFiles.fileId, files.id))
          )
        )
      )
    if (rows.length !== unique.length)
      throw new BadRequestException({
        message:
          "That receipt is no longer available. Scan or attach it again.",
        code: "scan_file_unavailable",
      })
  }

  /**
   * Removes scan files older than the TTL that were never attached, across
   * all workspaces (worker). Returns how many were removed.
   */
  async sweep(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - SCAN_FILE_TTL_MS)
    const stale = await this.db
      .select({ id: files.id, key: files.key })
      .from(files)
      .where(
        and(
          inArray(files.purpose, ["expense_receipt", "cashbook_attachment"]),
          lt(files.createdAt, cutoff),
          sql`exists (select 1 from ${receiptScans} where ${receiptScans.fileId} = ${files.id})`,
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(expenses)
              .where(eq(expenses.receiptFileId, files.id))
          ),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(cashbookEntryFiles)
              .where(eq(cashbookEntryFiles.fileId, files.id))
          )
        )
      )
      .limit(1000)
    if (stale.length === 0) return 0
    await this.db.delete(files).where(
      inArray(
        files.id,
        stale.map((f) => f.id)
      )
    )
    for (const f of stale)
      await this.storage
        .delete(f.key)
        .catch((err) => this.logger.warn(`Orphaned object ${f.key}: ${err}`))
    return stale.length
  }
}
