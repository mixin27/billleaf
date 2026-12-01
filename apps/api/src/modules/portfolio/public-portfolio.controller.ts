import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
} from "@nestjs/common"
import { ApiExcludeController } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { FastifyReply, FastifyRequest } from "fastify"
import { ZodResponse } from "nestjs-zod"

import {
  HireInquiryInputDto,
  HireTokenDto,
  PageEventDto,
  PublicPortfolioDto,
} from "./portfolio.dto.js"
import { PortfolioAnalyticsService } from "./portfolio-analytics.service.js"
import { PortfolioFeedbackService } from "./portfolio-feedback.service.js"
import { PortfolioService } from "./portfolio.service.js"

/**
 * Published portfolios, for anyone (the web page at /p/<handle> and its
 * share image). Only published, allowed blocks and the snapshot's bands
 * and badges; 404 for anything unpublished. Not in the public API docs.
 */
@ApiExcludeController()
@Controller({ path: "public/portfolio", version: "1" })
@AllowAnonymous()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class PublicPortfolioController {
  constructor(
    private readonly portfolio: PortfolioService,
    private readonly feedback: PortfolioFeedbackService,
    private readonly analytics: PortfolioAnalyticsService
  ) {}

  @Get(":handle")
  @Header("cache-control", "public, max-age=300")
  @ZodResponse({ status: 200, type: PublicPortfolioDto })
  page(@Param("handle") handle: string) {
    return this.portfolio.publicPage(handle)
  }

  /**
   * The business logo (stable URL, unlike the 15-minute presigned one).
   * Shown on billleaf.com and in link previews, which are other origins:
   * it overrides helmet's same-origin resource policy, or browsers refuse
   * to draw it.
   */
  @Get(":handle/logo")
  async logo(
    @Param("handle") handle: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const logo = await this.portfolio.publicLogo(handle)
    if (!logo) throw new NotFoundException("No logo")
    void reply
      .header("content-type", logo.contentType)
      .header("cache-control", "public, max-age=86400")
      .header("cross-origin-resource-policy", "cross-origin")
    return logo.body
  }

  /** Fetched when the "Hire me" form opens (no caching: it's timed). */
  @Get(":handle/hire-token")
  @Header("cache-control", "no-store")
  @ZodResponse({ status: 200, type: HireTokenDto })
  hireToken(@Param("handle") handle: string) {
    return this.feedback.hireToken(handle)
  }

  /**
   * A "Hire me" request. Always 202 once the page takes requests: spam
   * that's dropped gets the same answer (ADR-0022).
   */
  @Post(":handle/hire")
  @HttpCode(202)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  async hire(
    @Param("handle") handle: string,
    @Body() body: HireInquiryInputDto,
    @Req() req: FastifyRequest
  ) {
    await this.feedback.submitHire(handle, body, {
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    })
  }

  /** The page's view and Hire me beacons (ADR-0023); always 204. */
  @Post(":handle/event")
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async event(
    @Param("handle") handle: string,
    @Body() body: PageEventDto,
    @Req() req: FastifyRequest
  ) {
    await this.analytics.record(handle, body, {
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    })
  }
}
