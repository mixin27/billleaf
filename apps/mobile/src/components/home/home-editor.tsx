import * as React from "react"
import { BackHandler, Pressable, StyleSheet, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  FadeIn,
  FadeOut,
  measure,
  scrollTo,
  type SharedValue,
  useAnimatedRef,
  useAnimatedStyle,
  useFrameCallback,
  useScrollOffset,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { scheduleOnRN } from "react-native-worklets"

import { Icon, showActions, Text, toast } from "@/components/ui"
import { Radius, Space } from "@/constants/theme"
import { useTheme } from "@/hooks/use-theme"
import { haptic } from "@/lib/haptics"
import { useChrome } from "@/stores/chrome-store"
import {
  HOME_SECTIONS,
  type HomeSectionKey,
  moveItem,
  type SavedSection,
} from "@/lib/home-sections"

/** A section in edit mode shows at most this much of itself. */
const PREVIEW_HEIGHT = 168
const GAP = Space[4]
/** Hold this long before a card lifts (shorter swipes scroll). */
const HOLD_MS = 220
/** Within this distance of the top or bottom, a dragged card scrolls. */
const EDGE = 96
const MAX_SPEED = 14

const label = (key: HomeSectionKey) =>
  HOME_SECTIONS.find((s) => s.key === key)?.label ?? key

type Drag = {
  active: SharedValue<number>
  target: SharedValue<number>
  /** The finger's move, plus how far the list scrolled meanwhile. */
  drag: SharedValue<number>
  pan: SharedValue<number>
  fingerY: SharedValue<number>
  startScroll: SharedValue<number>
  heights: SharedValue<number[]>
  count: SharedValue<number>
}

/** Which slot a dragged card is over, from its centre. */
function slotFor(d: Drag) {
  "worklet"
  const a = d.active.value
  const hs = d.heights.value
  let top = 0
  for (let i = 0; i < a; i++) top += (hs[i] ?? 0) + GAP
  const centre = top + (hs[a] ?? 0) / 2 + d.drag.value
  let acc = 0
  for (let i = 0; i < d.count.value; i++) {
    acc += (hs[i] ?? 0) + GAP
    if (centre < acc) return i
  }
  return d.count.value - 1
}

/**
 * Home in edit mode, like a trading app's widget board: the sections stay
 * on screen as they are (trimmed, and not tappable), each with a − to take
 * it off Home. Hold a section, then drag it to a new place; near the top or
 * bottom the page scrolls along. + adds back what you took off, ✓ saves.
 * Back saves too, as you see it. Screen readers get Move up, Move down and
 * Remove on each section.
 */
export function HomeEditor({
  initial,
  render,
  onDone,
}: {
  initial: SavedSection[]
  /** The section as it shows on Home (null when it has nothing to show). */
  render: (key: HomeSectionKey) => React.ReactNode
  onDone: (rows: SavedSection[]) => void
}) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const [rows, setRows] = React.useState(initial)
  const shown = rows.filter((r) => r.visible)
  const hidden = rows.filter((r) => !r.visible)
  const rowsRef = React.useRef(rows)
  rowsRef.current = rows

  const scroller = useAnimatedRef<Animated.ScrollView>()
  const scrollY = useScrollOffset(scroller)
  const viewportH = useSharedValue(0)
  const contentH = useSharedValue(0)
  const d: Drag = {
    active: useSharedValue(-1),
    target: useSharedValue(-1),
    drag: useSharedValue(0),
    pan: useSharedValue(0),
    fingerY: useSharedValue(0),
    startScroll: useSharedValue(0),
    heights: useSharedValue<number[]>([]),
    count: useSharedValue(shown.length),
  }
  d.count.value = shown.length

  const save = React.useCallback(() => {
    haptic.success()
    onDone(rowsRef.current)
  }, [onDone])

  // The editor has the screen to itself, like a widget board.
  React.useEffect(() => {
    useChrome.getState().setTabsHidden(true)
    return () => useChrome.getState().setTabsHidden(false)
  }, [])

  // Android back: leave edit mode, keeping what's on screen.
  React.useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      save()
      return true
    })
    return () => sub.remove()
  }, [save])

  // Scroll while a card is held near an edge.
  useFrameCallback(() => {
    if (d.active.value < 0) return
    const m = measure(scroller)
    if (!m) return
    const y = d.fingerY.value - m.pageY
    let dy = 0
    if (y < EDGE) dy = -MAX_SPEED * (1 - Math.max(0, y) / EDGE)
    else if (y > m.height - EDGE)
      dy = MAX_SPEED * (1 - Math.max(0, m.height - y) / EDGE)
    if (!dy) return
    const max = Math.max(0, contentH.value - viewportH.value)
    const next = Math.max(0, Math.min(max, scrollY.value + dy))
    if (next === scrollY.value) return
    scrollTo(scroller, 0, next, false)
    d.drag.value = d.pan.value + (next - d.startScroll.value)
    d.target.value = slotFor(d)
  }, true)

  const move = (from: number, to: number) => {
    if (from === to) return
    haptic.selection()
    setRows((list) => [
      ...moveItem(
        list.filter((r) => r.visible),
        from,
        to
      ),
      ...list.filter((r) => !r.visible),
    ])
  }
  const finish = (from: number, to: number) => {
    move(from, to)
    requestAnimationFrame(() => {
      d.active.value = -1
      d.target.value = -1
      d.drag.value = 0
    })
  }
  const setVisible = (key: HomeSectionKey, visible: boolean) => {
    if (!visible && shown.length === 1)
      return void toast.info("Keep at least one section on Home")
    haptic.selection()
    setRows((list) => {
      const others = list.filter((r) => r.key !== key)
      const row = { key, visible }
      return visible
        ? [
            ...others.filter((r) => r.visible),
            row,
            ...others.filter((r) => !r.visible),
          ]
        : [...others, row]
    })
  }
  const add = () => {
    if (!hidden.length) return void toast.info("Everything is already on Home")
    showActions(
      hidden.map((r) => ({
        label: label(r.key),
        icon: HOME_SECTIONS.find((s) => s.key === r.key)?.icon,
        onPress: () => setVisible(r.key, true),
      })),
      "Add to Home"
    )
  }

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(120)}
      style={styles.flex}
    >
      <Animated.ScrollView
        ref={scroller}
        contentContainerStyle={styles.content}
        onLayout={(e) => {
          viewportH.value = e.nativeEvent.layout.height
        }}
        onContentSizeChange={(_, h) => {
          contentH.value = h
        }}
      >
        <Text variant="callout" tone="muted" style={styles.hint}>
          Hold a section and drag it to move it. Tap − to take it off Home.
        </Text>
        {shown.map((r, i) => (
          <EditableSection
            key={r.key}
            index={i}
            count={shown.length}
            sectionKey={r.key}
            d={d}
            scrollY={scrollY}
            onDrop={finish}
            onStep={(dir) => {
              const to = i + dir
              if (to >= 0 && to < shown.length) move(i, to)
            }}
            onRemove={() => setVisible(r.key, false)}
          >
            {render(r.key) ?? (
              <View
                style={[
                  styles.placeholder,
                  { borderColor: t.border, backgroundColor: t.surface },
                ]}
              >
                <Text variant="bodyStrong">{label(r.key)}</Text>
                <Text variant="caption" tone="muted">
                  Nothing to show right now
                </Text>
              </View>
            )}
          </EditableSection>
        ))}
      </Animated.ScrollView>

      <View
        style={[styles.bar, { bottom: insets.bottom + Space[4] }]}
        pointerEvents="box-none"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            hidden.length
              ? `Add a section to Home, ${hidden.length} available`
              : "Add a section to Home"
          }
          onPress={add}
          style={({ pressed }) => [
            styles.round,
            { backgroundColor: t.primary, shadowColor: t.shadow },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="plus" size={26} color={t.onPrimary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Done, save Home"
          onPress={save}
          style={({ pressed }) => [
            styles.round,
            {
              backgroundColor: t.surface,
              borderColor: t.border,
              borderWidth: 1,
              shadowColor: t.shadow,
            },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="check" size={26} />
        </Pressable>
      </View>
    </Animated.View>
  )
}

function EditableSection({
  index,
  count,
  sectionKey,
  d,
  scrollY,
  onDrop,
  onStep,
  onRemove,
  children,
}: {
  index: number
  count: number
  sectionKey: HomeSectionKey
  d: Drag
  scrollY: SharedValue<number>
  onDrop: (from: number, to: number) => void
  onStep: (dir: -1 | 1) => void
  onRemove: () => void
  children: React.ReactNode
}) {
  const t = useTheme()
  const name = label(sectionKey)
  // Some sections render nothing when there's nothing to show.
  const [empty, setEmpty] = React.useState(false)

  const pan = usePanGesture({
    activateAfterLongPress: HOLD_MS,
    onActivate: (e) => {
      "worklet"
      d.active.value = index
      d.target.value = index
      d.pan.value = 0
      d.drag.value = 0
      d.startScroll.value = scrollY.value
      d.fingerY.value = e.absoluteY
      scheduleOnRN(haptic.selection)
    },
    onUpdate: (e) => {
      "worklet"
      if (d.active.value !== index) return
      d.pan.value = e.translationY
      d.fingerY.value = e.absoluteY
      d.drag.value = e.translationY + (scrollY.value - d.startScroll.value)
      d.target.value = slotFor(d)
    },
    onDeactivate: () => {
      "worklet"
      if (d.active.value === index) scheduleOnRN(onDrop, index, d.target.value)
    },
  })

  const style = useAnimatedStyle(() => {
    const a = d.active.value
    if (a === index)
      return {
        transform: [
          { translateY: d.drag.value },
          { scale: withSpring(1.03, { damping: 18, stiffness: 260 }) },
        ],
        zIndex: 10,
        opacity: 1,
      }
    if (a < 0)
      return {
        transform: [{ translateY: 0 }, { scale: 1 }],
        zIndex: 0,
        opacity: 1,
      }
    const to = d.target.value
    const h = (d.heights.value[a] ?? 0) + GAP
    let shift = 0
    if (a < to && index > a && index <= to) shift = -h
    if (a > to && index < a && index >= to) shift = h
    return {
      transform: [
        { translateY: withTiming(shift, { duration: 160 }) },
        { scale: 1 },
      ],
      zIndex: 0,
      opacity: 0.75,
    }
  })
  const ring = useAnimatedStyle(() => ({
    borderColor: d.active.value === index ? t.primary : "transparent",
    // Sections without a card of their own (Your books) lift cleanly.
    backgroundColor: d.active.value === index ? t.canvas : "transparent",
  }))

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(140)}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height
          const next = [...d.heights.value]
          next[index] = h
          d.heights.value = next
        }}
        style={[styles.item, style]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${name}, ${index + 1} of ${count}`}
        accessibilityHint="Hold and drag to move"
        accessibilityActions={[
          ...(index > 0 ? [{ name: "up", label: "Move up" }] : []),
          ...(index < count - 1 ? [{ name: "down", label: "Move down" }] : []),
          { name: "remove", label: `Take ${name} off Home` },
        ]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName
          if (a === "up" || a === "increment") onStep(-1)
          else if (a === "down" || a === "decrement") onStep(1)
          else if (a === "remove") onRemove()
        }}
      >
        <Animated.View style={[styles.frame, ring]}>
          <View pointerEvents="none" style={styles.clip}>
            <View onLayout={(e) => setEmpty(e.nativeEvent.layout.height < 4)}>
              {children}
            </View>
            {empty ? (
              <View
                style={[
                  styles.placeholder,
                  { borderColor: t.border, backgroundColor: t.surface },
                ]}
              >
                <Text variant="bodyStrong">{name}</Text>
                <Text variant="caption" tone="muted">
                  Nothing to show right now. It appears on Home when there is.
                </Text>
              </View>
            ) : null}
          </View>
        </Animated.View>
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onPress={onRemove}
          hitSlop={10}
          style={({ pressed }) => [
            styles.remove,
            { backgroundColor: t.surfaceMuted, borderColor: t.border },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="minus" size={18} strokeWidth={2.4} />
        </Pressable>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Space[4],
    paddingTop: Space[3],
    gap: GAP,
    paddingBottom: 120,
  },
  hint: { textAlign: "center", paddingBottom: Space[1] },
  item: { paddingTop: 6, paddingLeft: 6 },
  frame: {
    borderRadius: Radius.xl + 4,
    borderWidth: 2,
    overflow: "hidden",
  },
  clip: { maxHeight: PREVIEW_HEIGHT, overflow: "hidden" },
  placeholder: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space[4],
    gap: 2,
  },
  remove: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: Space[16],
  },
  round: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pressed: { opacity: 0.8 },
})
