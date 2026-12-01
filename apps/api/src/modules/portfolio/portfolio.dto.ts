import {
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
