import { router } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  Button,
  IconButton,
  IconTile,
  SheetFooter,
  SheetHeader,
  Text,
  Toggle,
} from "@/components/ui"
import { DragList } from "@/components/ui/drag-list"
import { Space } from "@/constants/theme"
import { useMe } from "@/features/me"
import { useTheme } from "@/hooks/use-theme"
import {
  HOME_SECTIONS,
  homeSections,
  moveItem,
  type SavedSection,
} from "@/lib/home-sections"
import { useHomeStore } from "@/stores/home-store"

/**
 * Edit Home: drag sections into the order you want and turn off the ones
 * you don't need. Kept on this phone; sections your role can't use don't
 * appear.
 */
export default function HomeLayoutScreen() {
  const t = useTheme()
  const me = useMe()
  const saved = useHomeStore((s) => s.sections)
  const setSections = useHomeStore((s) => s.setSections)
  const [rows, setRows] = React.useState<SavedSection[]>(() =>
    homeSections(me.data, saved)
  )
  const shown = rows.filter((r) => r.visible).length

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Edit Home" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="callout" tone="muted">
          Drag a section by its handle to move it. Turn off what you don&apos;t
          need; you can turn it back on here any time.
        </Text>
        <DragList
          data={rows}
          keyOf={(r) => r.key}
          handleLabel={(r) => `Move ${label(r.key)}`}
          onMove={(from, to) => setRows((list) => moveItem(list, from, to))}
          renderRow={(r) => {
            const s = HOME_SECTIONS.find((x) => x.key === r.key)!
            return (
              <View style={styles.row}>
                <IconTile
                  icon={s.icon}
                  size={32}
                  tone={r.visible ? "primary" : "neutral"}
                />
                <View style={styles.text}>
                  <Text
                    variant="bodyStrong"
                    tone={r.visible ? "default" : "muted"}
                  >
                    {s.label}
                  </Text>
                  <Text variant="caption" tone="muted" numberOfLines={2}>
                    {s.hint}
                  </Text>
                </View>
                {r.key === "quickActions" ? (
                  <IconButton
                    icon="edit"
                    label="Choose quick actions"
                    tone="muted"
                    onPress={() => router.push("/home-actions")}
                  />
                ) : null}
                <Toggle
                  label={`Show ${s.label}`}
                  value={r.visible}
                  disabled={r.visible && shown === 1}
                  onValueChange={(v) =>
                    setRows((list) =>
                      list.map((x) =>
                        x.key === r.key ? { ...x, visible: v } : x
                      )
                    )
                  }
                />
              </View>
            )
          }}
        />
      </ScrollView>
      <SheetFooter>
        <Button
          title="Reset"
          variant="secondary"
          onPress={() => {
            setSections(null)
            router.back()
          }}
        />
        <Button
          title="Done"
          onPress={() => {
            setSections(rows)
            router.back()
          }}
        />
      </SheetFooter>
    </View>
  )
}

function label(key: SavedSection["key"]) {
  return HOME_SECTIONS.find((s) => s.key === key)?.label ?? key
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], gap: Space[3], paddingBottom: Space[8] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space[3],
    minHeight: 64,
    paddingVertical: Space[2],
    paddingRight: Space[3],
  },
  text: { flex: 1, gap: 2 },
})
