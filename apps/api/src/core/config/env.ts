import { createEnv, nodeEnvSchema, z } from "@workspace/env"

const csv = z
  .string()
  .default("")
  .transform((v) =>
    v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  )

export const envSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  PORT: z.coerce.number().int().default(4000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),

  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),

  BETTER_AUTH_SECRET: z.string().min(32),
  API_URL: z.url(),
  /** Requests per minute per IP (API keys have their own limit). */
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(300),
  WEB_URL: z.url(),
  TRUSTED_ORIGINS: csv,
  /**
   * Platform admins (comma-separated emails). Synced to user.role on boot;
   * removing an email demotes that user. Never granted from the UI.
   */
  PLATFORM_ADMIN_EMAILS: csv,
  COOKIE_DOMAIN: z
    .string()
    .optional()
    .transform((v) => v || undefined),

  GOOGLE_CLIENT_ID: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .optional()
    .transform((v) => v || undefined),

  // Optional observability (read directly by src/instrument.ts; listed for docs/validation)
  SENTRY_DSN: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  SENTRY_ENVIRONMENT: z.string().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),

  // S3-compatible object storage (SeaweedFS locally, Cloudflare R2 in prod)
  S3_ENDPOINT: z.url().default("http://localhost:8333"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("billleaf-dev"),
  S3_ACCESS_KEY_ID: z.string().default("dev"),
  S3_SECRET_ACCESS_KEY: z.string().default("dev"),
  /** Path-style URLs (required by SeaweedFS/MinIO; R2 works either way). */
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),

  // SaaS billing. "test" is a built-in provider for local development and
  // CI (refused in production). "manual": workspaces pay by bank transfer or
  // mobile wallet and a platform admin approves the proof (ADR-0013).
  BILLING_PROVIDER: z.enum(["test", "manual"]).default("test"),
  /** Shared secret for webhook signatures (min 32 chars outside development). */
  BILLING_WEBHOOK_SECRET: z
    .string()
    .min(16)
    .default("dev-only-billing-webhook-secret"),

  /**
   * Cloudflare Turnstile on the portfolio's Hire me form (ADR-0023). Both
   * set = the form shows the check and the API verifies it; unset = off.
   * The site key is public; the secret only ever lives in the environment.
   */
  TURNSTILE_SITE_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  TURNSTILE_SECRET_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),

  /** Enables GET /health/deep when sent as `x-health-token` (unset = disabled). */
  HEALTH_CHECK_TOKEN: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.string().min(24).optional()),
  /** The hosted status page (status.billleaf.com), sent to the apps by /v1/public/status. */
  STATUS_URL: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.url().optional()),
  /** Build version (git sha), baked into the image; shown by /health/live. */
  APP_VERSION: z.string().default("dev"),

  /**
   * Let webhooks reach http:// and private/local addresses. Defaults to on
   * outside production (local testing) and off in production.
   */
  WEBHOOKS_ALLOW_PRIVATE_URLS: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),

  // Push notifications to the mobile app (ADR-0018). "log" writes them to
  // the worker log instead of sending (development, CI); "expo" sends them
  // through Expo's push service.
  PUSH_PROVIDER: z.enum(["log", "expo"]).default("log"),
  /** Expo access token, when the Expo project requires one for sending. */
  EXPO_ACCESS_TOKEN: z
    .string()
    .optional()
    .transform((v) => v || undefined),

  // Receipt scanning with AI (ADR-0028). "off" hides the feature; "fake"
  // returns fixed results (tests, CI); "anthropic" reads receipts with Claude.
  RECEIPT_SCANNER: z.enum(["off", "fake", "anthropic"]).default("off"),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Claude model for receipts (e.g. claude-haiku-5-5 for lower cost). */
  RECEIPT_SCAN_MODEL: z.string().min(1).default("claude-opus-5-5"),

  SMTP_URL: z.string().default("smtp://127.0.0.1:1025"),
  EMAIL_FROM: z.string().default("Billleaf <no-reply@billleaf.local>"),
  /**
   * Admin broadcasts (announcements, product news) sent per second, to stay
   * under the email provider's rate limit (Resend: 2/s by default).
   */
  BROADCAST_RATE_PER_SECOND: z.coerce.number().int().min(1).max(100).default(2),
})

export type Env = z.infer<typeof envSchema>

export const ENV = Symbol("ENV")

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return createEnv(envSchema, source)
}
