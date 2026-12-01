import {
  pageEventSchema,
  portfolioAnalyticsQuerySchema,
  portfolioAnalyticsSchema,
  hireInquiryInputSchema,
  hireTokenSchema,
  portalTestimonialInputSchema,
  portalTestimonialSchema,
  portfolioInquiryListQuerySchema,
  portfolioInquiryListSchema,
  portfolioInquirySchema,
  portfolioTestimonialListSchema,
  createPortfolioServiceSchema,
  createPortfolioWorkSchema,
  portfolioHandleCheckQuerySchema,
  portfolioHandleCheckSchema,
  portfolioSchema,
  portfolioServiceSchema,
  portfolioWorkSchema,
  publicPortfolioSchema,
  publishPortfolioSchema,
  updatePortfolioSchema,
  updatePortfolioServiceSchema,
  updatePortfolioWorkSchema,
} from "@workspace/contracts"
import { createZodDto } from "nestjs-zod"

export class PortfolioDto extends createZodDto(portfolioSchema) {}
export class UpdatePortfolioDto extends createZodDto(updatePortfolioSchema) {}
export class PublishPortfolioDto extends createZodDto(publishPortfolioSchema) {}
export class PortfolioHandleCheckQueryDto extends createZodDto(
  portfolioHandleCheckQuerySchema
) {}
export class PortfolioHandleCheckDto extends createZodDto(
  portfolioHandleCheckSchema
) {}
export class PortfolioServiceDto extends createZodDto(portfolioServiceSchema) {}
export class CreatePortfolioServiceDto extends createZodDto(
  createPortfolioServiceSchema
) {}
export class UpdatePortfolioServiceDto extends createZodDto(
  updatePortfolioServiceSchema
) {}
export class PortfolioWorkDto extends createZodDto(portfolioWorkSchema) {}
export class CreatePortfolioWorkDto extends createZodDto(
  createPortfolioWorkSchema
) {}
export class UpdatePortfolioWorkDto extends createZodDto(
  updatePortfolioWorkSchema
) {}
export class PublicPortfolioDto extends createZodDto(publicPortfolioSchema) {}
export class PortfolioTestimonialListDto extends createZodDto(
  portfolioTestimonialListSchema
) {}
export class PortfolioInquiryDto extends createZodDto(portfolioInquirySchema) {}
export class PortfolioInquiryListDto extends createZodDto(
  portfolioInquiryListSchema
) {}
export class PortfolioInquiryListQueryDto extends createZodDto(
  portfolioInquiryListQuerySchema
) {}
export class HireTokenDto extends createZodDto(hireTokenSchema) {}
export class HireInquiryInputDto extends createZodDto(hireInquiryInputSchema) {}
export class PortalTestimonialDto extends createZodDto(
  portalTestimonialSchema
) {}
export class PortalTestimonialInputDto extends createZodDto(
  portalTestimonialInputSchema
) {}
export class PageEventDto extends createZodDto(pageEventSchema) {}
export class PortfolioAnalyticsDto extends createZodDto(
  portfolioAnalyticsSchema
) {}
export class PortfolioAnalyticsQueryDto extends createZodDto(
  portfolioAnalyticsQuerySchema
) {}
