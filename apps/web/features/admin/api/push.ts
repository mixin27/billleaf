"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  AdminPushDeliveryQuery,
  AdminPushHealthQuery,
} from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"

/** Push notifications: health, delivery log, a user's devices (ADR-0031). */
export const pushKeys = {
  all: ["admin", "push"] as const,
  health: (q: AdminPushHealthQuery) => ["admin", "push", "health", q] as const,
  deliveries: (q: AdminPushDeliveryQuery) =>
    ["admin", "push", "deliveries", q] as const,
  devices: (userId: string) => ["admin", "push", "devices", userId] as const,
}

export function usePushHealth(q: AdminPushHealthQuery) {
  return useQuery({
    queryKey: pushKeys.health(q),
    queryFn: () =>
      unwrap(
        api.GET("/v1/admin/push/health", { params: { query: q as never } })
      ),
  })
}

export function usePushDeliveries(q: AdminPushDeliveryQuery) {
  return useQuery({
    queryKey: pushKeys.deliveries(q),
    queryFn: () =>
      unwrap(
        api.GET("/v1/admin/push/deliveries", { params: { query: q as never } })
      ),
    placeholderData: (prev) => prev,
  })
}

export function useUserDevices(userId: string) {
  return useQuery({
    queryKey: pushKeys.devices(userId),
    queryFn: () =>
      unwrap(
        api.GET("/v1/admin/users/{id}/devices", {
          params: { path: { id: userId } },
        })
      ),
  })
}

export function useSendTestPush() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (deviceId: string) =>
      unwrap(
        api.POST("/v1/admin/push/devices/{id}/test", {
          params: { path: { id: deviceId } },
        })
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: pushKeys.all }),
  })
}

export function useRemoveDevice(deviceId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) =>
      unwrap(
        api.DELETE("/v1/admin/push/devices/{id}", {
          params: { path: { id: deviceId } },
          body: { reason },
        })
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: pushKeys.all }),
  })
}
