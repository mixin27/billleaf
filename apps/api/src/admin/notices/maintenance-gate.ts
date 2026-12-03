import type { INestApplication } from "@nestjs/common"
import { MAINTENANCE_ERROR_CODE } from "@workspace/contracts"
import { AuthService } from "@thallesp/nestjs-better-auth"
import { fromNodeHeaders } from "better-auth/node"
import type { FastifyInstance, FastifyRequest } from "fastify"

import { pathOf } from "../../core/http/request-log.js"
import { AdminAccessService } from "../admin-access.service.js"
import { MaintenanceService } from "./maintenance.service.js"

/**
 * Paths that keep working in maintenance mode: health checks, the status
 * endpoint the apps poll, sign-in (so platform admins can get in) and the
 * admin API (which only admins pass anyway).
 */
const EXEMPT = ["/health", "/v1/public/status", "/api/auth", "/v1/admin"]

export function maintenanceExempt(path: string) {
  return EXEMPT.some((p) => path === p || path.startsWith(`${p}/`))
}

/**
 * While maintenance mode is on, everything but the exempt paths and
 * platform admins gets `503 {code: "maintenance"}`. The apps show their
 * maintenance screen on that code. Register after CORS so browsers can
 * read the answer.
 */
export function registerMaintenanceGate(
  fastify: FastifyInstance,
  app: INestApplication
) {
  const maintenance = app.get(MaintenanceService)
  const access = app.get(AdminAccessService, { strict: false })
  const auth = app.get(AuthService, { strict: false })

  const isPlatformAdmin = async (req: FastifyRequest) => {
    if (!req.headers.cookie && !req.headers.authorization) return false
    try {
      const s = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      })
      return Boolean(
        s && !s.session.impersonatedBy && access.isAdminEmail(s.user.email)
      )
    } catch {
      return false
    }
  }

  fastify.addHook("onRequest", async (req, reply) => {
    if (req.method === "OPTIONS" || maintenanceExempt(pathOf(req.url))) return
    const m = await maintenance.get()
    if (!m.on || (await isPlatformAdmin(req))) return
    const detail =
      m.message || "Billleaf is down for maintenance. We'll be back shortly."
    await reply
      .code(503)
      .header("retry-after", "60")
      .header("cache-control", "no-store")
      .type("application/problem+json")
      .send({
        type: "about:blank",
        title: "Down for maintenance",
        status: 503,
        detail,
        code: MAINTENANCE_ERROR_CODE,
        until: m.until,
      })
    return reply
  })
}
