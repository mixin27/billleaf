import { deviceTimeZone, sameClock, timeZoneLabel } from "@workspace/contracts"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import * as React from "react"
import { StyleSheet, View } from "react-native"

import { Button, Icon, Text, toast } from "@/components/ui"
import { Radius, Space } from "@/constants/theme"
import { useMe } from "@/features/me"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { api, errorMessage, unwrap } from "@/lib/api"
import { useTzPromptStore } from "@/stores/tz-prompt-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

/**
 * Workspaces made before time zones were set at sign-up show UTC times.
 * Offers this phone's zone once, to people who can change it.
 */
export function TimeZonePrompt() {
  const t = useTheme()
  const qc = useQueryClient()
  const ws = useWorkspaceStore((s) => s.workspace)
  const profile = useWorkspaceProfile()
  const me = useMe()
  const answered = useTzPromptStore((s) => s.answered)
  const answer = useTzPromptStore((s) => s.answer)
  const device = React.useMemo(deviceTimeZone, [])
  const update = useMutation({
    mutationFn: (timezone: string) =>
      unwrap(api.PATCH("/v1/workspace", { body: { timezone } })),
    onSuccess: (p) => {
      qc.setQueryData(["workspace", ws?.id, "profile"], p)
      // Days and times in lists follow the new zone.
      void qc.invalidateQueries()
      toast.success(`Times now show in ${timeZoneLabel(p.timezone)}`)
      if (ws) answer(ws.id)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  if (
    !ws ||
    !device ||
    answered.includes(ws.id) ||
    profile.data?.timezone !== "UTC" ||
    sameClock(device, "UTC") ||
    !me.data?.permissions.includes("workspace.update")
  )
    return null
  return (
    <View
      accessibilityRole="summary"
      style={[
        styles.card,
        { backgroundColor: t.infoSoft, borderColor: t.border },
      ]}
    >
      <Icon name="clock" size={18} tone="info" />
      <View style={styles.text}>
        <Text variant="bodyStrong">{ws.name} shows times in UTC</Text>
        <Text variant="callout" tone="muted">
          Switch to your time zone, {timeZoneLabel(device)}? Everyone in the
          workspace sees times in it.
        </Text>
        <View style={styles.actions}>
          <Button
            title="Switch"
            size="sm"
            fullWidth={false}
            loading={update.isPending}
            onPress={() => update.mutate(device)}
          />
          <Button
            title="Keep UTC"
            size="sm"
            variant="ghost"
            fullWidth={false}
            onPress={() => answer(ws.id)}
          />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Space[3],
    padding: Space[3],
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: Space[1] },
  actions: { flexDirection: "row", gap: Space[2], marginTop: Space[1] },
})
