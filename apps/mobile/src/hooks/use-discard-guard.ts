import { useNavigation, usePreventRemove } from "expo-router"
import * as React from "react"

import { confirm } from "@/components/ui"

/**
 * Asks "Discard changes?" when you leave a form with unsaved changes
 * (back button, swipe, header back). Call `leave(go)` to navigate away
 * after saving without the question.
 */
export function useDiscardGuard(dirty: boolean) {
  const navigation = useNavigation()
  const [leaving, setLeaving] = React.useState(false)
  usePreventRemove(dirty && !leaving, ({ data }) => {
    void confirm({
      title: "Discard changes?",
      message: "What you've changed here isn't saved.",
      confirmLabel: "Discard",
      destructive: true,
    }).then((ok) => {
      if (!ok) return
      setLeaving(true)
      // Let the guard turn off before leaving.
      setTimeout(() => navigation.dispatch(data.action), 0)
    })
  })
  return {
    leave: (go: () => void) => {
      setLeaving(true)
      setTimeout(go, 0)
    },
  }
}
