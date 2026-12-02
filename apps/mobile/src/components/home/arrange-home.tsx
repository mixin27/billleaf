import * as React from "react"
import { View } from "react-native"
import {
  GestureDetector,
  useLongPressGesture,
} from "react-native-gesture-handler"

import { haptic } from "@/lib/haptics"

/**
 * Hold a Home section to start editing Home (HomeEditor). Taps still reach
 * the section; only a long press without moving starts editing.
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
