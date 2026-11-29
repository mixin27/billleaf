import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query"
import * as Network from "expo-network"
import { AppState, type AppStateStatus, Platform } from "react-native"

import { queryRetryDelay, shouldRetryQuery } from "./retry"

/** Refetch active queries when the app returns to the foreground. */
function onAppStateChange(status: AppStateStatus) {
  if (Platform.OS !== "web") focusManager.setFocused(status === "active")
}
AppState.addEventListener("change", onAppStateChange)

/**
 * Online means a connection that reaches the internet. While offline,
 * queries pause (screens keep what they last loaded, no error) and refetch
 * when the connection is back.
 */
const reachable = (s: Network.NetworkState) =>
  s.isConnected !== false && s.isInternetReachable !== false
onlineManager.setEventListener((setOnline) => {
  void Network.getNetworkStateAsync()
    .then((s) => setOnline(reachable(s)))
    .catch(() => {})
  const sub = Network.addNetworkStateListener((s) => setOnline(reachable(s)))
  return () => sub.remove()
})

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Kept a week so the saved copy (lib/query-persist.ts) can open the
      // app offline.
      gcTime: 7 * 24 * 3600_000,
      // A stalled or failed read gets two quiet retries (1 s, then 2 s
      // apart); what won't change (auth, permission, not found, input)
      // fails at once. See lib/retry.ts.
      retry: shouldRetryQuery,
      retryDelay: queryRetryDelay,
    },
    // Saving offline fails at once with "You're offline" rather than
    // waiting on a spinner for the connection to come back.
    mutations: { networkMode: "always" },
  },
})
