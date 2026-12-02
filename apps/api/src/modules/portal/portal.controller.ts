import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common"
import { ApiParam, ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import {
  portalAcceptQuoteSchema,
  portalContractListSchema,
  portalContractSchema,
  portalDeclineSchema,
  portalInvoiceListSchema,
  portalInvoiceSchema,
  portalMeSchema,
  portalQuoteListSchema,
  portalQuoteSchema,
  portalReceiptListSchema,
  portalSessionCreateSchema,
  portalSessionSchema,
  portalSignContractSchema,
  portalSignInSchema,
  submitPaymentProofSchema,
  portalTimeQuerySchema,
  portalWorkspaceSchema,
  sharedTimeReportSchema,
} from "@workspace/contracts"
import type { FastifyReply, FastifyRequest } from "fastify"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { readMultipart } from "../../common/http/multipart.js"
import { ENV, type Env } from "../../core/config/env.js"
import {
  PortalTestimonialDto,
  PortalTestimonialInputDto,
} from "../portfolio/portfolio.dto.js"
import { PortfolioFeedbackService } from "../portfolio/portfolio-feedback.service.js"
import { TimeSharesService } from "../time/time-shares.service.js"
import { PortalGuard } from "./portal.guard.js"
import { PortalService } from "./portal.service.js"
import {
  PORTAL_COOKIE,
  portalCookie,
  readCookie,
  SESSION_TTL_MS,
} from "./portal-tokens.js"

class PortalWorkspaceDto extends createZodDto(portalWorkspaceSchema) {}
class PortalTimeDto extends createZodDto(sharedTimeReportSchema) {}
class PortalTimeQueryDto extends createZodDto(portalTimeQuerySchema) {}
class PortalSignInDto extends createZodDto(portalSignInSchema) {}
class PortalSessionCreateDto extends createZodDto(portalSessionCreateSchema) {}
class PortalSessionDto extends createZodDto(portalSessionSchema) {}
class PortalMeDto extends createZodDto(portalMeSchema) {}
class PortalQuoteListDto extends createZodDto(portalQuoteListSchema) {}
class PortalQuoteDto extends createZodDto(portalQuoteSchema) {}
class PortalInvoiceListDto extends createZodDto(portalInvoiceListSchema) {}
class PortalInvoiceDto extends createZodDto(portalInvoiceSchema) {}
class PortalContractListDto extends createZodDto(portalContractListSchema) {}
class PortalContractDto extends createZodDto(portalContractSchema) {}
class PortalAcceptQuoteDto extends createZodDto(portalAcceptQuoteSchema) {}
class PortalDeclineDto extends createZodDto(portalDeclineSchema) {}
class PortalSignContractDto extends createZodDto(portalSignContractSchema) {}
class PortalReceiptListDto extends createZodDto(portalReceiptListSchema) {}

const uuid = new ParseUUIDPipe()

const meta = (req: FastifyRequest) => ({
  ip: req.ip,
  userAgent: req.headers["user-agent"],
})

/**
 * Client portal. No member session: public routes (branding, sign-in, session
 * exchange) and routes guarded by the portal cookie (PortalGuard).
 */
@ApiTags("portal")
@Controller({ path: "portal", version: "1" })
@AllowAnonymous()
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly feedback: PortfolioFeedbackService,
    private readonly time_: TimeSharesService,
    @Inject(ENV) private readonly env: Env
  ) {}

  private cookie(value: string, maxAgeSeconds: number) {
    return portalCookie(value, {
      maxAgeSeconds,
      secure:
        this.env.NODE_ENV === "production" ||
        this.env.API_URL.startsWith("https:"),
      domain: this.env.COOKIE_DOMAIN || undefined,
    })
  }

  /** Exchange an emailed token for a portal session cookie. */
  @Post("session")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalSessionDto })
  async session(
    @Body() body: PortalSessionCreateDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const s = await this.portal.createSession(body.token, meta(req))
    if (!s)
      throw new UnauthorizedException({
        message:
          "This link has expired or was already used. Ask for a new one.",
        code: "portal_link_invalid",
      })
    void reply.header(
      "set-cookie",
      this.cookie(s.sessionToken, SESSION_TTL_MS / 1000)
    )
    return { workspaceSlug: s.workspaceSlug }
  }

  @Post("sign-out")
  @HttpCode(204)
  async signOut(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    await this.portal.signOut(readCookie(req.headers.cookie, PORTAL_COOKIE))
    void reply.header("set-cookie", this.cookie("", 0))
  }

  @Get(":slug")
  @ZodResponse({ status: 200, type: PortalWorkspaceDto })
  workspace(@Param("slug") slug: string) {
    return this.portal.workspace(slug)
  }

  /** Always 202, whether or not the email belongs to a client. */
  @Post(":slug/sign-in")
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async signIn(@Param("slug") slug: string, @Body() body: PortalSignInDto) {
    await this.portal.requestSignIn(slug, body.email)
  }

  @Get(":slug/me")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalMeDto })
  me() {
    return this.portal.me()
  }

  /** The client's time, a month at a time, when the workspace shows it. */
  @Get(":slug/time")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalTimeDto })
  time(@Query() q: PortalTimeQueryDto) {
    return this.time_.portalReport(q.month, q.page)
  }

  @Get(":slug/quotes")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalQuoteListDto })
  async quotes() {
    return { items: await this.portal.listQuotes() }
  }

  @Get(":slug/quotes/:id")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalQuoteDto })
  quote(@Param("id", uuid) id: string) {
    return this.portal.quote(id)
  }

  @Post(":slug/quotes/:id/accept")
  @HttpCode(200)
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalQuoteDto })
  acceptQuote(
    @Param("id", uuid) id: string,
    @Body() body: PortalAcceptQuoteDto,
    @Req() req: FastifyRequest
  ) {
    return this.portal.acceptQuote(id, body.name, meta(req))
  }

  @Post(":slug/quotes/:id/decline")
  @HttpCode(200)
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalQuoteDto })
  declineQuote(
    @Param("id", uuid) id: string,
    @Body() body: PortalDeclineDto,
    @Req() req: FastifyRequest
  ) {
    return this.portal.declineQuote(
      id,
      (body as { reason: string | null }).reason,
      meta(req)
    )
  }

  @Get(":slug/invoices")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalInvoiceListDto })
  async invoices() {
    return { items: await this.portal.listInvoices() }
  }

  @Get(":slug/invoices/:id")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalInvoiceDto })
  invoice(@Param("id", uuid) id: string) {
    return this.portal.invoice(id)
  }

  /**
   * multipart/form-data: `file` (PNG/JPEG screenshot, ≤ 2 MB) plus `amount`
   * (minor units), `paidOn`, `paymentAccountId?`, `reference?`, `note?`.
   */
  @Post(":slug/invoices/:id/payment-proofs")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 201, type: PortalInvoiceDto })
  async submitPaymentProof(
    @Param("id", uuid) id: string,
    @Req() req: FastifyRequest
  ) {
    const { file, fields } = await readMultipart(req, {
      maxBytes: 2 * 1024 * 1024,
      requireFile: true,
    })
    const parsed = submitPaymentProofSchema.safeParse(fields)
    if (!parsed.success)
      throw new BadRequestException({
        message: parsed.error.issues[0]?.message ?? "Check the payment details",
        code: "invalid_payment_proof",
      })
    return this.portal.submitPaymentProof(
      id,
      parsed.data as never,
      file!,
      meta(req)
    )
  }

  @Get(":slug/contracts")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalContractListDto })
  async contracts() {
    return { items: await this.portal.listContracts() }
  }

  @Get(":slug/contracts/:id")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalContractDto })
  contract(@Param("id", uuid) id: string) {
    return this.portal.contract(id)
  }

  /** Typed-name e-signature. */
  @Post(":slug/contracts/:id/sign")
  @HttpCode(200)
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalContractDto })
  signContract(
    @Param("id", uuid) id: string,
    @Body() body: PortalSignContractDto,
    @Req() req: FastifyRequest
  ) {
    return this.portal.signContract(id, body.name, meta(req))
  }

  @Post(":slug/contracts/:id/decline")
  @HttpCode(200)
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalContractDto })
  declineContract(
    @Param("id", uuid) id: string,
    @Body() body: PortalDeclineDto,
    @Req() req: FastifyRequest
  ) {
    return this.portal.declineContract(
      id,
      (body as { reason: string | null }).reason,
      meta(req)
    )
  }

  @Get(":slug/receipts")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalReceiptListDto })
  async receipts() {
    return { items: await this.portal.listReceipts() }
  }

  /** PDF of a quote, invoice, contract or receipt (`kind` = payment). */
  @Get(":slug/:kind/:id/pdf")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Header("cache-control", "private, no-store")
  async pdf(
    @Param("kind") kind: string,
    @Param("id", uuid) id: string,
    @Res() reply: FastifyReply
  ) {
    const map = {
      quotes: "quote",
      invoices: "invoice",
      contracts: "contract",
      receipts: "payment",
    } as const
    const k = map[kind as keyof typeof map]
    if (!k) return void reply.code(404).send()
    const { filename, content } = await this.portal.pdf(k, id)
    void reply
      .header("content-type", "application/pdf")
      .header("content-disposition", `inline; filename="${filename}"`)
      .send(content)
  }

  // ── Testimonial for the business's public page (ADR-0022) ───────────

  @Get(":slug/testimonial")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @ZodResponse({ status: 200, type: PortalTestimonialDto })
  testimonial() {
    return this.feedback.portalTestimonial()
  }

  @Put(":slug/testimonial")
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalTestimonialDto })
  saveTestimonial(
    @Body() body: PortalTestimonialInputDto,
    @Req() req: FastifyRequest
  ) {
    return this.feedback.savePortalTestimonial(body, meta(req))
  }

  /** Withdraws a pending one; asks the business to remove an approved one. */
  @Post(":slug/testimonial/remove")
  @HttpCode(200)
  @UseGuards(PortalGuard)
  @ApiParam({ name: "slug", type: String })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: PortalTestimonialDto })
  removeTestimonial() {
    return this.feedback.requestRemoval()
  }
}
