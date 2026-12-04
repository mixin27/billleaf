import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common"
import {
  isFeatureOn,
  PLANS,
  RECEIPT_SCAN_MAX_BYTES,
  type ReceiptScan,
  type ReceiptScanStatus,
} from "@workspace/contracts"
import {
  cashbookCategories,
  cashbookModes,
  expenseCategories,
  receiptScans,
} from "@workspace/db"
import { asc, eq } from "drizzle-orm"

import { EntitlementsService } from "../../billing/entitlements.service.js"
import { UsageService } from "../../billing/usage.service.js"
import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { FeatureFlagsService } from "../../platform/feature-flags.service.js"
import { CashbookAccess } from "../cashbook/cashbook-access.service.js"
import { FilesService } from "../files/files.service.js"
import { WorkspaceProfileService } from "../workspace/workspace-profile.service.js"
import { mapReceipt } from "./receipt-mapping.js"
import {
  RECEIPT_SCANNER,
  type ReceiptScanner,
  type ReceiptScanOutput,
} from "./receipt-scanner.js"

type Upload = { filename: string; body: Buffer }
type Option = { id: string; name: string; archived: boolean }

/**
 * Receipt scanning (ADR-0028): saves the file, asks the scanner, matches
 * the answer to the workspace's categories, and logs the scan (which is
 * also the monthly count and the cost log).
 */
@Injectable()
export class ReceiptScanService {
  private readonly logger = new Logger(ReceiptScanService.name)

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext,
    @Inject(RECEIPT_SCANNER) private readonly scanner: ReceiptScanner,
    private readonly files: FilesService,
    private readonly entitlements: EntitlementsService,
    private readonly usage: UsageService,
    private readonly profile: WorkspaceProfileService,
    private readonly access: CashbookAccess,
    private readonly flags: FeatureFlagsService
  ) {}

  async status(): Promise<ReceiptScanStatus> {
    const { timezone } = await this.profile.get()
    const [plan, used, flag] = await Promise.all([
      this.entitlements.plan(),
      this.usage.receiptScansPerMonth(timezone),
      this.flags.evaluate("receiptScanning"),
    ])
    const limit = PLANS[plan].limits.receiptScansPerMonth
    return {
      // The flag (ADR-0030) includes whether the server is set up.
      enabled: this.scanner.enabled && isFeatureOn(flag.state),
      limit,
      used,
      scansLeft: limit === null ? null : Math.max(0, limit - used),
    }
  }

  async forExpense(file: Upload): Promise<ReceiptScan> {
    const { timezone, defaultCurrency } = await this.before()
    const categories = await this.db
      .select({
        id: expenseCategories.id,
        name: expenseCategories.name,
        archived: expenseCategories.archived,
      })
      .from(expenseCategories)
      .where(eq(expenseCategories.workspaceId, this.ctx.workspaceId))
      .orderBy(asc(expenseCategories.name))
    return this.run(file, {
      purpose: "expense_receipt",
      target: "expense",
      bookId: null,
      currency: defaultCurrency,
      categories,
      modes: [],
      timezone,
    })
  }

  async forCashbook(bookId: string, file: Upload): Promise<ReceiptScan> {
    const { book } = await this.access.require(bookId, "operator")
    if (book.archivedAt)
      throw new ConflictException({
        message: "This book is archived. Unarchive it to make changes.",
        code: "cashbook_archived",
      })
    const { timezone } = await this.before()
    const list = (t: typeof cashbookCategories) =>
      this.db
        .select({ id: t.id, name: t.name, archived: t.archived })
        .from(t)
        .where(eq(t.bookId, bookId))
        .orderBy(asc(t.name))
    const [categories, modes] = await Promise.all([
      list(cashbookCategories),
      list(cashbookModes),
    ])
    return this.run(file, {
      purpose: "cashbook_attachment",
      target: "cashbook",
      bookId,
      currency: book.currency,
      categories,
      modes,
      timezone,
    })
  }

  /** Feature on, and a scan left this month. */
  private async before() {
    if (!this.scanner.enabled)
      throw new NotFoundException({
        message: "Receipt scanning isn't available on this server",
        code: "receipt_scanning_off",
      })
    const profile = await this.profile.get()
    await this.entitlements.assertWithinLimit(
      "receiptScansPerMonth",
      await this.usage.receiptScansPerMonth(profile.timezone)
    )
    return profile
  }

  private async run(
    upload: Upload,
    opts: {
      purpose: "expense_receipt" | "cashbook_attachment"
      target: "expense" | "cashbook"
      bookId: string | null
      currency: string
      categories: Option[]
      modes: Option[]
      timezone: string
    }
  ): Promise<ReceiptScan> {
    // Saved first: the person keeps the photo even if reading it fails.
    const stored = await this.files.uploadImage(
      opts.purpose,
      upload.filename,
      upload.body,
      RECEIPT_SCAN_MAX_BYTES,
      { allowPdf: true }
    )
    const active = (o: Option[]) => o.filter((x) => !x.archived)
    const started = Date.now()
    let out: ReceiptScanOutput | null = null
    let error: string | null = null
    try {
      out = await this.scanner.scan({
        body: upload.body,
        contentType: stored.contentType,
        categories: active(opts.categories).map((c) => c.name),
        modes: active(opts.modes).map((m) => m.name),
        currency: opts.currency,
      })
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
      this.logger.error(`Receipt scan failed: ${error}`)
    }
    await this.db.insert(receiptScans).values({
      workspaceId: this.ctx.workspaceId,
      memberId: this.ctx.optionalMemberId,
      target: opts.target,
      bookId: opts.bookId,
      fileId: stored.id,
      status: out ? "succeeded" : "failed",
      error: error?.slice(0, 1000) ?? null,
      model: out?.model ?? null,
      inputTokens: out?.inputTokens ?? null,
      outputTokens: out?.outputTokens ?? null,
      durationMs: Date.now() - started,
    })
    const { scansLeft } = await this.status()
    if (!out)
      return {
        fileId: stored.id,
        filename: stored.filename,
        fields: {
          vendor: null,
          date: null,
          amount: null,
          taxAmount: null,
          currency: null,
          paymentMethod: null,
          reference: null,
          description: null,
          categoryId: null,
          categoryName: null,
          modeId: null,
          modeName: null,
        },
        warnings: [
          {
            code: "unclear",
            message:
              "Couldn't read the receipt just now, so nothing was filled in. The photo is attached; fill in the details yourself. This didn't count toward your scans.",
          },
        ],
        scansLeft,
      }
    const { fields, warnings } = mapReceipt(out.receipt, {
      categories: opts.categories,
      modes: opts.modes,
      expectedCurrency: opts.currency,
    })
    return {
      fileId: stored.id,
      filename: stored.filename,
      fields,
      warnings,
      scansLeft,
    }
  }
}
