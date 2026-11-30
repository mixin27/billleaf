import {
  getHeaderTitle,
  Header,
  HeaderBackButton,
} from "expo-router/react-navigation"
import type { NativeStackHeaderProps } from "expo-router/native-stack"
import * as React from "react"

/**
 * The header of pushed screens (an invoice, a book), drawn in JS rather
 * than natively. The native one on Android 15+ always pads itself for the
 * status bar, so it couldn't sit under the sync strip (see
 * offline-banner.tsx); this one takes its top inset from the screen's
 * safe-area context like everything else. Same options: title, back,
 * `headerRight`, colours.
 */
export function PushedHeader({
  options,
  route,
  navigation,
  back,
}: NativeStackHeaderProps) {
  const title = getHeaderTitle(options, route.name)
  const tint = options.headerTintColor
  return (
    <Header
      title={title}
      headerTitleAlign="left"
      headerTintColor={tint}
      headerTitleStyle={options.headerTitleStyle as never}
      headerStyle={options.headerStyle as never}
      headerShadowVisible={options.headerShadowVisible}
      headerLeft={
        back
          ? (props) => (
              <HeaderBackButton
                {...props}
                tintColor={tint}
                displayMode="minimal"
                onPress={navigation.goBack}
              />
            )
          : undefined
      }
      headerRight={
        options.headerRight
          ? (props) => options.headerRight?.({ ...props, canGoBack: !!back })
          : undefined
      }
    />
  )
}
