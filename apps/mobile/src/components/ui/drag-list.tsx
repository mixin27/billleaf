import * as React from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

import { Radius } from "@/constants/theme"
import { useTheme } from "@/hooks/use-theme"
import { haptic } from "@/lib/haptics"

import { Icon } from "./text"

type Shared = {
  active: SharedValue<number>
  target: SharedValue<number>
  drag: SharedValue<number>
  heights: SharedValue<number[]>
}

/**
 * A list you reorder by dragging a row's handle: the row follows your
 * finger and the others slide out of its way. `onMove(from, to)` gets the
 * result; screen readers move rows with the row's own actions instead.
 */
export function DragList<T>({
  data,
  keyOf,
  renderRow,
  onMove,
  handleLabel,
}: {
  data: readonly T[]
  keyOf: (item: T) => string
  /** The row's content; the handle is drawn at its start. */
  renderRow: (item: T, index: number) => React.ReactNode
  onMove: (from: number, to: number) => void
  handleLabel: (item: T) => string
}) {
  const t = useTheme()
  const shared: Shared = {
    active: useSharedValue(-1),
    target: useSharedValue(-1),
    drag: useSharedValue(0),
    heights: useSharedValue<number[]>([]),
  }
  const finish = React.useCallback(
    (from: number, to: number) => {
      if (from !== to) {
        haptic.selection()
        onMove(from, to)
      }
      // After React has the new order, put the rows back in place.
      requestAnimationFrame(() => {
        shared.active.value = -1
        shared.target.value = -1
        shared.drag.value = 0
      })
    },
    // Shared values are stable refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onMove]
  )
  return (
    <View
      style={[
        styles.group,
        { backgroundColor: t.surface, borderColor: t.border },
      ]}
    >
      {data.map((item, i) => (
        <Row
          key={keyOf(item)}
          index={i}
          count={data.length}
          shared={shared}
          finish={finish}
          handleLabel={handleLabel(item)}
          divider={i > 0}
          onStep={(d) => {
            const to = i + d
            if (to >= 0 && to < data.length) onMove(i, to)
          }}
        >
          {renderRow(item, i)}
        </Row>
      ))}
    </View>
  )
}

function Row({
  index,
  count,
  shared,
  finish,
  handleLabel,
  divider,
  onStep,
  children,
}: {
  onStep: (d: -1 | 1) => void
  index: number
  count: number
  shared: Shared
  finish: (from: number, to: number) => void
  handleLabel: string
  divider: boolean
  children: React.ReactNode
}) {
  const t = useTheme()
  const { active, target, drag, heights } = shared

  const pan = usePanGesture({
    minDistance: 2,
    onActivate: () => {
      "worklet"
      active.value = index
      target.value = index
      drag.value = 0
      scheduleOnRN(haptic.selection)
    },
    onUpdate: (e) => {
      "worklet"
      drag.value = e.translationY
      const hs = heights.value
      let top = 0
      for (let i = 0; i < index; i++) top += hs[i] ?? 0
      const center = top + (hs[index] ?? 0) / 2 + e.translationY
      let acc = 0
      let to = count - 1
      for (let i = 0; i < count; i++) {
        acc += hs[i] ?? 0
        if (center < acc) {
          to = i
          break
        }
      }
      target.value = Math.max(0, Math.min(count - 1, to))
    },
    onDeactivate: () => {
      "worklet"
      scheduleOnRN(finish, index, target.value)
    },
  })

  const style = useAnimatedStyle(() => {
    const a = active.value
    if (a === index)
      return {
        transform: [{ translateY: drag.value }],
        zIndex: 10,
        opacity: 0.95,
      }
    if (a < 0) return { transform: [{ translateY: 0 }], zIndex: 0, opacity: 1 }
    const to = target.value
    const h = heights.value[a] ?? 0
    let shift = 0
    if (a < to && index > a && index <= to) shift = -h
    if (a > to && index < a && index >= to) shift = h
    return {
      transform: [{ translateY: withTiming(shift, { duration: 150 }) }],
      zIndex: 0,
      opacity: 1,
    }
  })

  return (
    <Animated.View
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height
        const next = [...heights.value]
        next[index] = h
        heights.value = next
      }}
      style={[style, { backgroundColor: t.surface }]}
    >
      {divider ? (
        <View style={[styles.divider, { backgroundColor: t.border }]} />
      ) : null}
      <View style={styles.row}>
        <GestureDetector gesture={pan}>
          <View
            accessible
            accessibilityLabel={handleLabel}
            accessibilityHint="Drag up or down to move"
            accessibilityActions={[
              ...(index > 0 ? [{ name: "up", label: "Move up" }] : []),
              ...(index < count - 1
                ? [{ name: "down", label: "Move down" }]
                : []),
            ]}
            onAccessibilityAction={(e) =>
              onStep(e.nativeEvent.actionName === "up" ? -1 : 1)
            }
            hitSlop={8}
            style={styles.handle}
          >
            <Icon name="drag" size={20} tone="muted" />
          </View>
        </GestureDetector>
        <View style={styles.body}>{children}</View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  group: { borderRadius: Radius.lg - 2, borderWidth: 1, overflow: "hidden" },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 56 },
  row: { flexDirection: "row", alignItems: "center" },
  handle: {
    width: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
  body: { flex: 1 },
})
