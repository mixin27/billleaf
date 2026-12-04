import { createApiClient } from "@workspace/api-client"
import { CLIENT_HEADER, PUSH_TOKEN_HEADER } from "@workspace/contracts"
import Constants from "expo-constants"
import { Platform } from "react-native"

import { authClient } from "./auth-client"
import { API_URL } from "./config"
import { markSynced } from "./last-synced"
import { noticeMaintenance } from "./maintenance"
import { getPushToken } from "./push-token"
import { requestTimeout } from "./retry"

/** Workspace the app works in (set by the workspace picker). */
let workspaceId: string | null = null
export function setApiWorkspace(id: string | null) {
  workspaceId = id
}

/** No answer in time is a timeout (React Native's fetch would wait forever). */
function fetchWithTimeout(request: Request): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(
    () => controller.abort(),
    requestTimeout(request.method)
  )
  // Still cancel when the caller does (a query that's no longer needed).
  request.signal?.addEventListener("abort", () => controller.abort())
  return fetch(new Request(request, { signal: controller.signal }))
    .then((res) => {
      // Heard from Billleaf ("Last synced" on Account).
      if (res.ok) markSynced()
      return res
    })
    .finally(() => clearTimeout(timer))
}

/**
 * Typed API client. Native fetch has no shared cookie jar, so
 * `credentials: "omit"` and the session cookie from the keychain is sent
 * explicitly (with `expo-origin`, as the auth client does).
 */
export const api = createApiClient({
  baseUrl: API_URL,
  credentials: "omit",
  fetch: fetchWithTimeout,
  getWorkspaceId: () => workspaceId,
})

/** "ios/1.4.0": lets the API target app versions (ADR-0030). */
const CLIENT = `${Platform.OS}/${Constants.expoConfig?.version ?? "0.0.0"}`

/**
 * Headers every API call needs: the session cookie from the keychain,
 * `expo-origin` (as the auth client sends) and the active workspace.
 * Exported for the few calls the typed client can't make (file uploads).
 */
export async function apiHeaders(): Promise<Record<string, string>> {
  const h: Record<string, string> = {
    "expo-origin": "billleaf://",
    [CLIENT_HEADER]: CLIENT,
  }
  const cookie = await authClient.getCookie()
  if (cookie) h.cookie = cookie
  if (workspaceId) h["x-workspace-id"] = workspaceId
  const push = getPushToken()
  if (push) h[PUSH_TOKEN_HEADER] = push
  return h
}

api.use({
  async onRequest({ request }) {
    for (const [k, v] of Object.entries(await apiHeaders()))
      if (k !== "x-workspace-id") request.headers.set(k, v)
    return request
  },
  // Maintenance mode: 503 {code: "maintenance"} shows MaintenanceScreen.
  // Returns nothing: openapi-fetch treats a returned value as a replacement
  // and requires `instanceof Response`, which React Native's fetch
  // responses aren't, so returning it failed every call on the phone.
  async onResponse({ response }) {
    if (response.status === 503) await noticeMaintenance(response)
  },
})

export {
  ApiError,
  errorKind,
  errorMessage,
  isRetryable,
  unwrap,
} from "./api-error"
