import { testDatabaseUrl } from "./test-db.js"

// Environment for the Nest app under test (no .env file is read).
process.env.NODE_ENV = "test"
process.env.LOG_LEVEL = "error"
process.env.DATABASE_URL = testDatabaseUrl()
// Own Valkey database: the dev API and worker (db 0) neither see nor take
// these tests' keys and jobs.
process.env.REDIS_URL ??= "redis://localhost:6379/6"
process.env.BETTER_AUTH_SECRET =
  "integration-test-secret-integration-test-secret"
process.env.API_URL = "http://localhost:4000"
process.env.WEB_URL = "http://localhost:3000"
process.env.TRUSTED_ORIGINS = ""
process.env.SMTP_URL = "smtp://127.0.0.1:1025"
process.env.SENTRY_DSN = ""
process.env.PLATFORM_ADMIN_EMAILS =
  "platform.admin@example.test,billing.admin@example.test,broadcast.admin@example.test,notices.admin@example.test,features.admin@example.test,push.admin@example.test,announce.admin@example.test"
process.env.HEALTH_CHECK_TOKEN = "integration-health-token-0123456789"
process.env.APP_VERSION = "test-build"
process.env.S3_BUCKET = "billleaf-test"
process.env.S3_ENDPOINT ??= "http://localhost:8333"
process.env.RECEIPT_SCANNER = "fake"
