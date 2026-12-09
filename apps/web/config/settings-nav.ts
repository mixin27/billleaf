import {
  Briefcase01Icon,
  Building03Icon,
  Clock01Icon,
  CreditCardIcon,
  MoneyReceive01Icon,
  SourceCodeIcon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import type { Permission } from "@workspace/contracts"

export interface SettingsItem {
  title: string
  /** Path relative to /[workspaceSlug]. */
  href: string
  permission?: Permission
  /** Under the page title. */
  description?: string
  /** Extra words for the command menu. */
  keywords?: string[]
  /** The page draws its own header (e.g. Your account). */
  ownHeader?: boolean
}

export interface SettingsGroup {
  /** Stable id, for remembering whether it's open. */
  id: string
  label: string
  icon: IconSvgElement
  items: SettingsItem[]
}

/**
 * The settings sidebar (shown instead of the app's while in settings).
 * Items the member can't use are hidden; empty groups disappear.
 */
export const settingsNav: SettingsGroup[] = [
  {
    id: "workspace",
    label: "Workspace",
    icon: Building03Icon,
    items: [
      {
        title: "General",
        href: "/settings/general",
        permission: "workspace.read",
        description:
          "Your business details, logo, currency and time zone. They appear on every document.",
        keywords: [
          "business profile",
          "logo",
          "branding",
          "time zone",
          "currency",
          "tax",
        ],
      },
      {
        title: "Members",
        href: "/settings/members",
        permission: "member.read",
        description: "Who's in this workspace, and invitations.",
        keywords: ["team", "invite", "users"],
      },
      {
        title: "Roles & permissions",
        href: "/settings/roles",
        permission: "role.read",
        description: "What each role can see and do.",
        keywords: ["access", "rbac"],
      },
    ],
  },
  {
    id: "time",
    label: "Time",
    icon: Clock01Icon,
    items: [
      {
        title: "Time rules & approvals",
        href: "/settings/time",
        permission: "workspace.read",
        description:
          "Rounding, locking past time, and whether weeks need an approver's sign-off.",
        keywords: ["rounding", "lock", "timesheet approvals"],
      },
      {
        title: "Client time sharing",
        href: "/settings/time-sharing",
        permission: "workspace.read",
        description: "What clients see of your time in the client portal.",
        keywords: ["portal", "share time"],
      },
      {
        title: "Rates",
        href: "/settings/rates",
        permission: "rate.read",
        description: "Billable and cost rates for members and projects.",
        keywords: ["hourly rate", "cost"],
      },
    ],
  },
  {
    id: "paid",
    label: "Getting paid",
    icon: MoneyReceive01Icon,
    items: [
      {
        title: "Payment methods",
        href: "/settings/payment-methods",
        permission: "workspace.read",
        description: "Bank accounts and wallets clients pay you with.",
        keywords: ["bank", "kbzpay", "wave"],
      },
      {
        title: "Invoice reminders",
        href: "/settings/reminders",
        permission: "workspace.read",
        description:
          "Emails that remind clients before and after an invoice is due.",
        keywords: ["overdue", "dunning"],
      },
    ],
  },
  {
    id: "portfolio",
    label: "Portfolio",
    icon: Briefcase01Icon,
    items: [
      {
        title: "Portfolio",
        href: "/settings/portfolio",
        permission: "portfolio.read",
        keywords: ["public page", "testimonials", "hire me"],
      },
    ],
  },
  {
    id: "developers",
    label: "Developers",
    icon: SourceCodeIcon,
    items: [
      {
        title: "API keys",
        href: "/settings/api-keys",
        permission: "api_key.manage",
        description:
          "Keys for scripts and integrations to use the Billleaf API.",
        keywords: ["token", "integration"],
      },
      {
        title: "Webhooks",
        href: "/settings/webhooks",
        permission: "webhook.manage",
        description:
          "Tell your own systems when something happens in Billleaf.",
        keywords: ["events", "integration"],
      },
    ],
  },
  {
    id: "plan",
    label: "Plan & data",
    icon: CreditCardIcon,
    items: [
      {
        title: "Billing",
        href: "/settings/billing",
        permission: "billing.read",
        description: "Your plan, what it includes, and paying for it.",
        keywords: ["plan", "subscription", "upgrade", "pricing"],
      },
      {
        title: "Labs",
        href: "/settings/labs",
        permission: "workspace.read",
        description: "Try features before everyone else gets them.",
        keywords: ["beta", "experiments"],
      },
      {
        title: "Audit log",
        href: "/settings/audit",
        permission: "audit.read",
        description: "Who changed what in this workspace.",
        keywords: ["history", "activity", "security"],
      },
      {
        title: "Data",
        href: "/settings/data",
        permission: "workspace.export",
        description: "Export or import your data, or delete this workspace.",
        keywords: ["export", "import", "delete workspace", "backup"],
      },
    ],
  },
  {
    id: "you",
    label: "You",
    icon: UserCircleIcon,
    items: [
      {
        title: "Your account",
        href: "/account",
        keywords: ["profile", "two-factor", "2fa", "password", "email"],
        ownHeader: true,
      },
    ],
  },
]

/** Whether `pathname` is a settings screen (they get the settings sidebar). */
export function isSettingsPath(pathname: string, base: string) {
  return (
    pathname.startsWith(`${base}/settings`) || pathname === `${base}/account`
  )
}
