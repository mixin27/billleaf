import { useQuery } from "@tanstack/react-query"
import type { Portfolio } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"
import { useWorkspaceStore } from "@/stores/workspace-store"

/**
 * The workspace's public portfolio (set up on the web). Same key as the
 * web. Only for members who can read it.
 */
export function usePortfolio(enabled: boolean) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: ["portfolio", ws, "page"],
    queryFn: async () => (await unwrap(api.GET("/v1/portfolio"))) as Portfolio,
    enabled: Boolean(ws) && enabled,
    staleTime: 60_000,
  })
}
