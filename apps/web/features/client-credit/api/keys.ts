/** Query keys for client credit (ADR-0029); they include the workspace. */
export const clientCreditKeys = {
  all: (workspaceId: string | undefined) =>
    ["client-credit", workspaceId] as const,
  detail: (workspaceId: string | undefined, clientId: string) =>
    [...clientCreditKeys.all(workspaceId), clientId] as const,
}
