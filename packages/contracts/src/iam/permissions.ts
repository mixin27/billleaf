/**
 * Permission catalog — the single source of truth for every permission key.
 *
 * - Keys follow `<resource>.<action>`.
 * - The API syncs this catalog into the `permissions` table on boot/deploy
 *   (see `apps/api/src/iam/permissions/permission-sync.service.ts`).
 * - Roles (and which permissions they grant) are dynamic per workspace and
 *   live in the database; only the *vocabulary* lives in code.
 *
 * To add a permission: add it here, then (optionally) grant it to the
 * relevant SYSTEM_ROLES below. See `.claude/skills/add-permission`.
 */
export const PERMISSION_CATALOG = {
  workspace: {
    read: "View workspace profile and settings",
    update: "Edit workspace profile, branding and preferences",
    delete: "Delete the workspace",
    export: "Download all workspace data",
  },
  member: {
    read: "View workspace members",
    invite: "Invite new members",
    update: "Change member roles",
    remove: "Remove members",
  },
  role: {
    read: "View roles and permissions",
    create: "Create custom roles",
    update: "Edit roles and their permissions",
    delete: "Delete custom roles",
  },
  webhook: {
    manage: "Manage webhooks and see their deliveries",
  },
  api_key: {
    manage: "Create and revoke API keys",
  },
  billing: {
    read: "View subscription and invoices from Billleaf",
    manage: "Change plan and payment method",
  },
  audit: {
    read: "View the audit log",
  },
  client: {
    read: "View clients",
    create: "Create clients",
    update: "Edit clients",
    delete: "Delete clients",
  },
  quote: {
    read: "View quotes",
    create: "Create quotes",
    update: "Edit draft quotes",
    send: "Send quotes to clients",
    delete: "Delete draft quotes",
  },
  contract: {
    read: "View contracts",
    create: "Create contracts",
    update: "Edit draft contracts and templates",
    send: "Send contracts and record signatures",
    delete: "Delete draft contracts",
  },
  project: {
    read: "View projects",
    create: "Create projects",
    update: "Edit projects and tasks",
    delete: "Delete projects",
  },
  rate: {
    read: "See member rates, costs and profit",
    manage: "Set the default and member hourly rates",
  },
  time: {
    read: "View all time entries",
    track: "Track own time",
    manage: "Edit anyone's time entries",
    approve: "Approve or reject submitted timesheets",
    share: "Share time reports by link",
  },
  invoice: {
    read: "View invoices",
    create: "Create invoices",
    update: "Edit draft invoices",
    send: "Issue and send invoices",
    void: "Void issued invoices",
  },
  expense: {
    read: "View expenses and receipts",
    create: "Record expenses",
    update: "Edit expenses and categories",
    delete: "Delete expenses",
  },
  cashbook: {
    create: "Create cashbooks (and use the ones you're added to)",
    manage: "See and manage every cashbook in the workspace",
  },
  payment: {
    read: "View payments and receipts",
    record: "Record payments and issue receipts",
    refund: "Refund or void payments",
  },
  portfolio: {
    read: "View the workspace's public portfolio settings",
    manage: "Edit, publish and unpublish the public portfolio",
  },
} as const satisfies Record<string, Record<string, string>>

type Catalog = typeof PERMISSION_CATALOG
export type PermissionResource = keyof Catalog
export type Permission = {
  [R in PermissionResource]: `${R}.${Extract<keyof Catalog[R], string>}`
}[PermissionResource]

export interface PermissionDefinition {
  key: Permission
  resource: PermissionResource
  action: string
  description: string
}

export const PERMISSIONS: readonly PermissionDefinition[] = Object.entries(
  PERMISSION_CATALOG
).flatMap(([resource, actions]) =>
  Object.entries(actions).map(([action, description]) => ({
    key: `${resource}.${action}` as Permission,
    resource: resource as PermissionResource,
    action,
    description,
  }))
)

export const ALL_PERMISSION_KEYS: readonly Permission[] = PERMISSIONS.map(
  (p) => p.key
)

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSION_KEYS as readonly string[]).includes(value)
}

const readAll = ALL_PERMISSION_KEYS.filter((k) => k.endsWith(".read"))

/**
 * Role templates cloned into every new workspace. After cloning they are
 * ordinary rows that workspace admins can edit — except `owner`, which is
 * locked and always holds every permission.
 */
export const SYSTEM_ROLES = {
  owner: {
    name: "Owner",
    description: "Full access, including billing and deleting the workspace.",
    permissions: ALL_PERMISSION_KEYS,
    locked: true,
  },
  admin: {
    name: "Admin",
    description:
      "Manage everything except billing, data export and workspace deletion.",
    permissions: ALL_PERMISSION_KEYS.filter(
      (k) =>
        k !== "workspace.delete" &&
        k !== "workspace.export" &&
        k !== "billing.manage"
    ),
    locked: false,
  },
  member: {
    name: "Member",
    description: "Work on clients, projects and time; cannot manage billing.",
    permissions: [
      ...readAll.filter(
        (k) => !["billing.read", "audit.read", "rate.read"].includes(k)
      ),
      "client.create",
      "client.update",
      "contract.create",
      "contract.update",
      "project.create",
      "project.update",
      "quote.create",
      "quote.update",
      "time.track",
      "expense.create",
      "expense.update",
      "cashbook.create",
    ] satisfies Permission[],
    locked: false,
  },
  accountant: {
    name: "Accountant",
    description: "Read-only access plus invoicing and payments.",
    permissions: [
      ...readAll,
      "invoice.create",
      "invoice.update",
      "invoice.send",
      "invoice.void",
      "payment.record",
      "payment.refund",
      "expense.create",
      "expense.update",
      "expense.delete",
      "cashbook.create",
    ] satisfies Permission[],
    locked: false,
  },
} as const satisfies Record<
  string,
  {
    name: string
    description: string
    permissions: readonly Permission[]
    locked: boolean
  }
>

export type SystemRoleSlug = keyof typeof SYSTEM_ROLES
