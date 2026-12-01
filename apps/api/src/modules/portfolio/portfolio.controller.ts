import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import { ZodResponse } from "nestjs-zod"

import { RequirePermission } from "../../common/decorators/require-permission.decorator.js"
import {
  CreatePortfolioServiceDto,
  CreatePortfolioWorkDto,
  PortfolioAnalyticsDto,
  PortfolioAnalyticsQueryDto,
  PortfolioDto,
  PortfolioHandleCheckDto,
  PortfolioHandleCheckQueryDto,
  PortfolioInquiryDto,
  PortfolioInquiryListDto,
  PortfolioInquiryListQueryDto,
  PortfolioTestimonialListDto,
  PortfolioServiceDto,
  PortfolioWorkDto,
  PublishPortfolioDto,
  UpdatePortfolioDto,
  UpdatePortfolioServiceDto,
  UpdatePortfolioWorkDto,
} from "./portfolio.dto.js"
import { PortfolioAnalyticsService } from "./portfolio-analytics.service.js"
import { PortfolioFeedbackService } from "./portfolio-feedback.service.js"
import { PortfolioService } from "./portfolio.service.js"

const uuid = new ParseUUIDPipe()

/** The workspace's public portfolio: settings, services, work, publishing. */
@ApiTags("portfolio")
@Controller({ path: "portfolio", version: "1" })
export class PortfolioController {
  constructor(
    private readonly portfolio: PortfolioService,
    private readonly feedback: PortfolioFeedbackService,
    private readonly analyticsService: PortfolioAnalyticsService
  ) {}

  @Get()
  @RequirePermission("portfolio.read")
  @ZodResponse({ status: 200, type: PortfolioDto })
  get() {
    return this.portfolio.get()
  }

  @Get("analytics")
  @RequirePermission("portfolio.read")
  @ZodResponse({ status: 200, type: PortfolioAnalyticsDto })
  analytics(@Query() q: PortfolioAnalyticsQueryDto) {
    return this.analyticsService.analytics(q.days)
  }

  @Put()
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioDto })
  update(@Body() body: UpdatePortfolioDto) {
    return this.portfolio.update(body)
  }

  @Get("handle-check")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioHandleCheckDto })
  checkHandle(@Query() q: PortfolioHandleCheckQueryDto) {
    return this.portfolio.checkHandle(q.handle)
  }

  @Post("publish")
  @HttpCode(200)
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioDto })
  publish(@Body() body: PublishPortfolioDto) {
    return this.portfolio.publish(body.published)
  }

  /** Recompute the leaf, badges and stats now (otherwise daily). */
  @Post("refresh")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioDto })
  refresh() {
    return this.portfolio.refresh()
  }

  @Post("services")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 201, type: PortfolioServiceDto })
  createService(@Body() body: CreatePortfolioServiceDto) {
    return this.portfolio.createService(body)
  }

  @Patch("services/:id")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioServiceDto })
  updateService(
    @Param("id", uuid) id: string,
    @Body() body: UpdatePortfolioServiceDto
  ) {
    return this.portfolio.updateService(id, body)
  }

  @Delete("services/:id")
  @HttpCode(204)
  @RequirePermission("portfolio.manage")
  deleteService(@Param("id", uuid) id: string) {
    return this.portfolio.deleteService(id)
  }

  @Post("work")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 201, type: PortfolioWorkDto })
  createWork(@Body() body: CreatePortfolioWorkDto) {
    return this.portfolio.createWork(body)
  }

  @Patch("work/:id")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioWorkDto })
  updateWork(
    @Param("id", uuid) id: string,
    @Body() body: UpdatePortfolioWorkDto
  ) {
    return this.portfolio.updateWork(id, body)
  }

  @Delete("work/:id")
  @HttpCode(204)
  @RequirePermission("portfolio.manage")
  deleteWork(@Param("id", uuid) id: string) {
    return this.portfolio.deleteWork(id)
  }

  // ── Testimonials (written by clients in the portal) ─────────────────

  @Get("testimonials")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioTestimonialListDto })
  testimonials() {
    return this.feedback.testimonials()
  }

  @Post("testimonials/:id/approve")
  @HttpCode(200)
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioTestimonialListDto })
  approveTestimonial(@Param("id", uuid) id: string) {
    return this.feedback.setTestimonialStatus(id, "approved")
  }

  @Post("testimonials/:id/hide")
  @HttpCode(200)
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioTestimonialListDto })
  hideTestimonial(@Param("id", uuid) id: string) {
    return this.feedback.setTestimonialStatus(id, "hidden")
  }

  @Delete("testimonials/:id")
  @HttpCode(204)
  @RequirePermission("portfolio.manage")
  deleteTestimonial(@Param("id", uuid) id: string) {
    return this.feedback.deleteTestimonial(id)
  }

  // ── Inquiries ("Hire me" requests) ──────────────────────────────────

  @Get("inquiries")
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioInquiryListDto })
  inquiries(@Query() q: PortfolioInquiryListQueryDto) {
    return this.feedback.inquiries(q.status)
  }

  /** Also needs client.create (checked in the service). */
  @Post("inquiries/:id/convert")
  @HttpCode(200)
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioInquiryDto })
  convertInquiry(@Param("id", uuid) id: string) {
    return this.feedback.convert(id)
  }

  @Post("inquiries/:id/archive")
  @HttpCode(200)
  @RequirePermission("portfolio.manage")
  @ZodResponse({ status: 200, type: PortfolioInquiryDto })
  archiveInquiry(@Param("id", uuid) id: string) {
    return this.feedback.archive(id)
  }
}
