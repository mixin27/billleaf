"use client"

import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"

export const statusKeys = { public: ["public", "status"] as const }

/** Site notices and maintenance mode. Light: polled every minute. */
export function usePublicStatus() {
  return useQuery({
    queryKey: statusKeys.public,
    queryFn: () => unwrap(api.GET("/v1/public/status")),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    retry: false,
  })
}
