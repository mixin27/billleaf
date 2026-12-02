import * as React from "react"
import { StyleSheet, View } from "react-native"
import {
  GestureDetector,
  useLongPressGesture,
} from "react-native-gesture-handler"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"

import {
  Button,
  IconButton,
  IconTile,
  ListGroup,
  ListItem,
  SectionHeader,
  Text,
} from "@/components/ui"
import { DragList } from "@/components/ui/drag-list"
import { Space } from "@/constants/theme"
import { haptic } from "@/lib/haptics"
import { HOME_SECTIONS, moveItem, type SavedSection } from "@/lib/home-sections"

const info = (key: SavedSection["key"]) =>
  HOME_SECTIONS.find((s) => s.key === key)!

/**
 * Hold a Home section to arrange Home in place. Taps still reach the
 * section; only a long press (without moving) starts arranging.
 */
export function HoldToArrange({
  onHold,
  children,
}: {
  onHold: () => void
  children: React.ReactNode
}) {
  const hold = useLongPressGesture({
    minDuration: 450,
    maxDistance: 8,
    runOnJS: true,
    onActivate: () => {
      haptic.selection()
      onHold()
    },
  })
  return (
    <GestureDetector gesture={hold}>
      <View collapsable={false}>{children}</View>
    </GestureDetector>
  )
}

/**
 * Home in arrange mode: the sections shown as rows you drag into order
 * (grip on the left) or hide (eye), with hidden ones listed below to show
 * again. Done saves the layout on the phone; Cancel leaves it as it was.
 */
export function ArrangeHome({
  initial,
  onDone,
  onCancel,
}: {
  initial: SavedSection[]
  onDone: (rows: SavedSection[]) => void
  onCancel: () => void
}) {
  const [rows, setRows] = React.useState(initial)
  const shown = rows.filter((r) => r.visible)
  const hidden = rows.filter((r) => !r.visible)
  const setVisible = (key: SavedSection["key"], visible: boolean) => {
    haptic.selection()
    setRows((list) => {
      const others = list.filter((r) => r.key !== key)
      const row = { key, visible }
      // A section shown again goes to the end of what's shown.
      return visible
        ? [
            ...others.filter((r) => r.visible),
            row,
            ...others.filter((r) => !r.visible),
          ]
        : [...others, row]
    })
  }

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(100)}
      style={styles.wrap}
    >
      <View>
        <Text variant="headline" accessibilityRole="header">
          Arrange Home
        </Text>
        <Text variant="callout" tone="muted">
          Drag a section by its grip to move it. Hide what you don&apos;t need.
        </Text>
      </View>

      <DragList
        data={shown}
        keyOf={(r) => r.key}
        handleLabel={(r) => `Move ${info(r.key).label}`}
        onMove={(from, to) =>
          setRows((list) => [
            ...moveItem(
              list.filter((r) => r.visible),
              from,
              to
            ),
            ...list.filter((r) => !r.visible),
          ])
        }
        renderRow={(r) => {
          const s = info(r.key)
          return (
            <View style={styles.row}>
              <IconTile icon={s.icon} size={32} tone="primary" />
              <Text variant="bodyStrong" style={styles.flex} numberOfLines={2}>
                {s.label}
              </Text>
              <IconButton
                icon="eyeOff"
                label={`Hide ${s.label}`}
                tone="muted"
                disabled={shown.length === 1}
                onPress={() => setVisible(r.key, false)}
              />
            </View>
          )
        }}
      />

      {hidden.length ? (
        <View style={styles.hidden}>
          <SectionHeader title="Hidden" />
          <ListGroup>
            {hidden.map((r) => {
              const s = info(r.key)
              return (
                <ListItem
                  key={r.key}
                  title={s.label}
                  subtitle={s.hint}
                  leading={<IconTile icon={s.icon} size={32} />}
                  trailing={
                    <IconButton
                      icon="eye"
                      label={`Show ${s.label}`}
                      tone="primary"
                      onPress={() => setVisible(r.key, true)}
                    />
                  }
                />
              )
            })}
          </ListGroup>
        </View>
      ) : null}

      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button title="Cancel" variant="secondary" onPress={onCancel} />
        </View>
        <View style={styles.flex}>
          <Button title="Done" onPress={() => onDone(rows)} />
        </View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: Space[4] },
  flex: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space[3],
    minHeight: 60,
    paddingVertical: Space[2],
    paddingRight: Space[2],
  },
  hidden: { gap: Space[2] },
  buttons: { flexDirection: "row", gap: Space[3] },
})
