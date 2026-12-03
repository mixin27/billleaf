import { useQuery } from "@tanstack/react-query"
import * as WebBrowser from "expo-web-browser"

import { api, unwrap } from "@/lib/api"
import { STATUS_URL } from "@/lib/config"

export const statusKey = ["public", "status"] as const

/**
 * Billleaf-wide notices and maintenance mode. Refetched every few minutes
 * and whenever the app comes back to the front (focusManager).
 */
export function usePublicStatus() {
  return useQuery({
    queryKey: statusKey,
    queryFn: () => unwrap(api.GET("/v1/public/status")),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  })
}

/** The status page: from the build, else what the API last said. */
export function useStatusUrl() {
  const status = usePublicStatus()
  return STATUS_URL ?? status.data?.statusUrl ?? null
}

export function openStatusPage(url: string) {
  void WebBrowser.openBrowserAsync(url).catch(() => undefined)
}
