import { router } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  Button,
  confirm,
  KeyboardAvoid,
  PasswordField,
  SheetFooter,
  SheetHeader,
  Text,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useTheme } from "@/hooks/use-theme"
import { errorMessage } from "@/lib/api"
import { authClient } from "@/lib/auth-client"
import { WEB_URL } from "@/lib/config"
import { signOut } from "@/lib/session"
import { useWorkspaceStore } from "@/stores/workspace-store"

/**
 * Account → Delete account, as both app stores require: delete your
 * account from the app. Refused while you're a workspace's only owner (the
 * API says which); that workspace is deleted, or handed over, on the web.
 */
export default function AccountDeleteScreen() {
  const t = useTheme()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const [password, setPassword] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [blocked, setBlocked] = React.useState<string | null>(null)

  const openWeb = (path: string) =>
    void WebBrowser.openBrowserAsync(`${WEB_URL}${path}`).catch((e) =>
      toast.error(errorMessage(e))
    )

  const submit = async () => {
    const ok = await confirm({
      title: "Delete your account?",
      message:
        "You're signed out everywhere and can't sign in again. This can't be undone.",
      confirmLabel: "Delete account",
      destructive: true,
    })
    if (!ok) return
    setBusy(true)
    setBlocked(null)
    const { error } = await authClient.deleteUser(password ? { password } : {})
    if (error) {
      setBusy(false)
      const message = error.message ?? "Couldn't delete your account"
      if (/only owner/i.test(message)) setBlocked(message)
      else toast.error(message)
      return
    }
    // The account is gone: clear what it left on this phone.
    await signOut().catch(() => {})
    toast.success("Your account was deleted")
    router.replace("/sign-in")
  }

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Delete account" onClose={() => router.back()} />
      <KeyboardAvoid>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="body">
            Deleting your account signs you out on every device and removes your
            name, email, password, notification settings and your membership of
            every workspace. It can&apos;t be undone.
          </Text>
          <Text variant="callout" tone="muted">
            Workspaces you share with others stay with them, including time and
            documents you added there. If you&apos;re the only owner of a
            workspace, delete it or make someone else an owner first, on the
            web.
          </Text>
          <Button
            title="What's deleted and kept"
            variant="ghost"
            icon="external"
            onPress={() => openWeb("/account-deletion")}
          />
          {blocked ? (
            <View
              style={[
                styles.blocked,
                { backgroundColor: t.surfaceMuted, borderColor: t.border },
              ]}
              accessibilityRole="alert"
            >
              <Text variant="bodyStrong">Not yet</Text>
              <Text variant="callout">{blocked}</Text>
              <Button
                title="Open workspace settings on the web"
                variant="secondary"
                size="sm"
                icon="external"
                onPress={() =>
                  openWeb(slug ? `/${slug}/settings/data` : "/app")
                }
              />
            </View>
          ) : null}
          <PasswordField
            label="Your password"
            hint="To confirm it's you. Leave it empty if you only sign in with Google."
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            textContentType="password"
          />
        </ScrollView>
        <SheetFooter>
          <Button
            title="Delete account"
            variant="danger"
            loading={busy}
            onPress={() => void submit()}
          />
        </SheetFooter>
      </KeyboardAvoid>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], gap: Space[4], paddingBottom: Space[8] },
  blocked: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Space[4],
    gap: Space[2],
  },
})
