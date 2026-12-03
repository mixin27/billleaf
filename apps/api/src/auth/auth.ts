import {
  resetPasswordEmail,
  verifyEmail,
  type EmailMessage,
} from "@workspace/emails"
import type { Database } from "@workspace/db"
import * as schema from "@workspace/db/schema"
import { betterAuth } from "better-auth"
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api"
import { drizzleAdapter } from "better-auth/adapters/drizzle"

import type { Env } from "../core/config/env.js"
import { CLIENT_IP_HEADER } from "../core/http/client-ip.js"
import { resetPasswordLink, verifyEmailLink } from "./email-links.js"
import {
  AUTH_ADVANCED_DATABASE,
  USER_ADDITIONAL_FIELDS,
  type AuthPluginDeps,
  buildAuthPlugins,
} from "./auth.plugins.js"

export interface AuthDeps extends Omit<
  AuthPluginDeps,
  "webUrl" | "production"
> {
  env: Env
  db: Database
  /**
   * Gate for Better Auth's impersonate endpoint: true only right after a
   * platform admin started it from the admin portal (2FA + reason + audit).
   */
  allowImpersonation: (
    adminUserId: string,
    targetUserId: string
  ) => Promise<boolean>
  /** Runs before a user deletes their account; throws to refuse. */
  beforeDeleteUser: (user: { id: string; email: string }) => Promise<void>
}

/** Better Auth admin routes we don't expose (the admin portal replaces them). */
const DISABLED_ADMIN_PATHS = [
  "/admin/set-role",
  "/admin/create-user",
  "/admin/update-user",
  "/admin/list-users",
  "/admin/get-user",
  "/admin/list-user-sessions",
  "/admin/ban-user",
  "/admin/unban-user",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/has-permission",
]

/** Origin the mobile app sends (`expo-origin`); matches its `scheme`. */
export const MOBILE_APP_ORIGIN = "billleaf://"

/**
 * Better Auth instance. Billleaf terminology: organization == workspace.
 *
 * Better Auth owns identity (users, sessions, accounts, 2FA, invitations).
 * Authorization inside a workspace is Billleaf's own dynamic RBAC
 * (see src/iam) — Better Auth's `member.role` is only used as the initial
 * role slug when someone joins.
 */
export function createAuth({
  env,
  db,
  allowImpersonation,
  beforeDeleteUser,
  ...hooks
}: AuthDeps) {
  // The mobile app's scheme (apps/mobile, `expo-origin` via the expo plugin).
  // Not a CORS origin: native requests don't go through CORS.
  const trustedOrigins = [
    env.WEB_URL,
    MOBILE_APP_ORIGIN,
    ...env.TRUSTED_ORIGINS,
  ]

  return betterAuth({
    appName: "Billleaf",
    baseURL: env.API_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    advanced: {
      // Better Auth skips its origin (CSRF) check when NODE_ENV=test; keep it
      // on everywhere so tests prove what production enforces.
      disableOriginCheck: false,
      database: AUTH_ADVANCED_DATABASE,
      cookiePrefix: "billleaf",
      // The IP Fastify resolved (see core/http/client-ip.ts): a forwarded
      // chain (a VPN, a proxy) still resolves to the visitor, and a client
      // can't choose its own.
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      ...(env.COOKIE_DOMAIN
        ? {
            crossSubDomainCookies: { enabled: true, domain: env.COOKIE_DOMAIN },
          }
        : {}),
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      // Links go to the web app, not the API (see email-links.ts).
      sendResetPassword: async ({ user, token }) =>
        hooks.sendEmail(
          resetPasswordEmail({
            to: user.email,
            name: user.name,
            url: resetPasswordLink({ webUrl: env.WEB_URL, token }),
          })
        ),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url, token }) =>
        hooks.sendEmail(
          verifyEmail({
            to: user.email,
            name: user.name,
            url: verifyEmailLink({
              webUrl: env.WEB_URL,
              token,
              betterAuthUrl: url,
            }),
          })
        ),
    },
    // Users delete their own account from "Your account" (password, or a
    // recent sign-in for passwordless accounts). Refused while they're the
    // only owner of a workspace.
    user: {
      additionalFields: USER_ADDITIONAL_FIELDS,
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          try {
            await beforeDeleteUser(user)
          } catch (err) {
            throw new APIError("BAD_REQUEST", {
              message: (err as Error).message,
            })
          }
        },
      },
    },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {},
    session: {
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    rateLimit: { enabled: env.NODE_ENV === "production", storage: "memory" },
    // Membership management goes through Billleaf RBAC endpoints
    // (/v1/members, /v1/invitations); Better Auth still handles accepting,
    // rejecting and reading invitations.
    disabledPaths: [
      "/organization/update-member-role",
      "/organization/invite-member",
      "/organization/remove-member",
      "/organization/cancel-invitation",
      ...DISABLED_ADMIN_PATHS,
    ],
    // Record when marketing consent was given or withdrawn (sign-up with the
    // box ticked, or a change through Better Auth's update-user).
    databaseHooks: {
      user: {
        create: {
          before: async (u) => ({
            data: {
              ...u,
              marketingEmailsAt: u.marketingEmails ? new Date() : null,
            },
          }),
        },
        update: {
          before: async (u) =>
            "marketingEmails" in u
              ? { data: { ...u, marketingEmailsAt: new Date() } }
              : { data: u },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/admin/impersonate-user") return
        const session = await getSessionFromCtx(ctx)
        const target = (ctx.body as { userId?: string } | undefined)?.userId
        if (
          !session ||
          !target ||
          !(await allowImpersonation(session.user.id, target))
        )
          throw new APIError("FORBIDDEN", {
            message: "Start impersonation from the admin portal",
          })
      }),
    },
    plugins: buildAuthPlugins({
      webUrl: env.WEB_URL,
      production: env.NODE_ENV === "production",
      ...hooks,
    }),
  })
}

export type Auth = ReturnType<typeof createAuth>
