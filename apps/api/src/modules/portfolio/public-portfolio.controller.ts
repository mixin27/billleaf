import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Res,
} from "@nestjs/common"
import { ApiExcludeController } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { FastifyReply } from "fastify"
import { ZodResponse } from "nestjs-zod"

import { PublicPortfolioDto } from "./portfolio.dto.js"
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
  constructor(private readonly portfolio: PortfolioService) {}

  @Get(":handle")
  @Header("cache-control", "public, max-age=300")
  @ZodResponse({ status: 200, type: PublicPortfolioDto })
  page(@Param("handle") handle: string) {
    return this.portfolio.publicPage(handle)
  }

  /** The business logo (stable URL, unlike the 15-minute presigned one). */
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
    return logo.body
  }
}
