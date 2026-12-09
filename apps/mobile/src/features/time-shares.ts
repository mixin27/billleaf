import { useMutation } from "@tanstack/react-query"
import type { CreateTimeShareInput } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"

/**
 * A link to a client's time report (ADR-0026). Links are listed, changed
 * and turned off on the web (Settings → Client time sharing).
 */
export function useCreateTimeShare() {
  return useMutation({
    mutationFn: (body: CreateTimeShareInput) =>
      unwrap(api.POST("/v1/time-shares", { body: body as never })),
  })
}
