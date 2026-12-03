import { StyleSheet, View } from "react-native"

import {
  ListGroup,
  SectionHeader,
  SwitchRow,
  Text,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useEmailPreferences, useSetEmailPreferences } from "@/features/me"
import { errorMessage } from "@/lib/api"

/** "Email me product news": the opt-in to marketing email. */
export function EmailSettings() {
  const prefs = useEmailPreferences()
  const set = useSetEmailPreferences()
  return (
    <View>
      <SectionHeader title="Emails from Billleaf" />
      <ListGroup>
        <SwitchRow
          title="Product news and tips"
          subtitle="New features, a few times a year at most"
          value={prefs.data?.marketing ?? false}
          disabled={!prefs.data || set.isPending}
          onValueChange={(marketing) =>
            set.mutate(marketing, {
              onSuccess: (d) =>
                toast.success(
                  d.marketing
                    ? "You'll get product news"
                    : "You won't get product news"
                ),
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        />
      </ListGroup>
      <Text variant="caption" tone="muted" style={styles.hint}>
        Emails about your account and your work, and service announcements such
        as planned maintenance, are always sent.
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  hint: { marginTop: Space[2] },
})
