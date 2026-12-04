import helmet from "@fastify/helmet"
import multipart from "@fastify/multipart"
import {
  type INestApplication,
  Logger as NestLogger,
  VersioningType,
} from "@nestjs/common"
import { NestFactory } from "@nestjs/core"
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from "@nestjs/platform-fastify"
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger"
import Fastify from "fastify"
import { Logger } from "nestjs-pino"
import { cleanupOpenApiDoc } from "nestjs-zod"

import { registerMaintenanceGate } from "./admin/notices/maintenance-gate.js"
import { AppModule } from "./app.module.js"
import { ENV, type Env } from "./core/config/env.js"
import { setClientIpHeader, TRUSTED_PROXIES } from "./core/http/client-ip.js"
import {
  pathOf,
  type RequestLogLine,
  requestLogLevel,
} from "./core/http/request-log.js"

export async function createApp() {
  // Client IP = right-most forwarded address that isn't a known proxy.
  const fastify = Fastify({ trustProxy: TRUSTED_PROXIES })
  // Added before Nest mounts Better Auth (as middleware, which runs in the
  // first onRequest hook), so the auth routes see the resolved IP too.
  fastify.addHook("onRequest", (req, _reply, done) => {
    setClientIpHeader(req)
    done()
  })
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(fastify),
    // Better Auth needs the raw body; nestjs-better-auth re-adds parsers.
    { bodyParser: false, bufferLogs: true }
  )
  const env = app.get<Env>(ENV)

  app.useLogger(app.get(Logger))
  app.enableShutdownHooks()
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: undefined })
  app.enableCors({
    origin: [env.WEB_URL, ...env.TRUSTED_ORIGINS],
    credentials: true,
    // @fastify/cors defaults to GET,HEAD,POST only.
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "content-type",
      "x-workspace-id",
      "x-request-id",
      "authorization",
    ],
    // Lets the web read download filenames (e.g. the data export ZIP).
    exposedHeaders: ["content-disposition"],
    maxAge: 600,
  })
  await app.register(helmet, { contentSecurityPolicy: false })
  // Uploads (e.g. workspace logo). Limits are enforced again per endpoint.
  await app.register(multipart, {
    limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 5 },
  })
  // One-click unsubscribe (RFC 8058): mail apps POST a form-encoded body.
  // Only that route takes form bodies; everywhere else they're a 415, so a
  // cross-site HTML form can't reach the JSON API.
  fastify.addHook("onRequest", (req, reply, done) => {
    const type = req.headers["content-type"] ?? ""
    if (
      type.startsWith("application/x-www-form-urlencoded") &&
      !pathOf(req.url).startsWith("/v1/public/email/unsubscribe")
    ) {
      void reply.code(415).send({
        type: "about:blank",
        title: "Unsupported Media Type",
        status: 415,
        detail: "Send JSON",
      })
      return
    }
    done()
  })

  registerMaintenanceGate(fastify, app)

  const http = new NestLogger("HTTP")
  fastify.addHook("onResponse", (req, reply, done) => {
    const header = (name: string) => {
      const v = req.headers[name]
      return typeof v === "string" ? v : undefined
    }
    const line: RequestLogLine = {
      method: req.method,
      path: pathOf(req.url),
      route: req.routeOptions?.url,
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
      reqId: header("x-request-id") ?? String(req.id),
      ray: header("cf-ray"),
    }
    const level = requestLogLevel(line)
    if (level === "error") http.error(line)
    else if (level === "warn") http.warn(line)
    else if (level === "info") http.log(line)
    done()
  })

  return { app, env }
}

export function buildOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle("Billleaf API")
    .setVersion("1")
    .addCookieAuth("billleaf.session_token")
    .addBearerAuth(
      { type: "http", scheme: "bearer", description: "API key (blk_…)" },
      "apiKey"
    )
    .addApiKey(
      { type: "apiKey", in: "header", name: "x-workspace-id" },
      "workspace"
    )
    .build()
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config))
}
