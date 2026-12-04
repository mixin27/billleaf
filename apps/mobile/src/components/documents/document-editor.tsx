import type { LineItem, Discount } from "@workspace/contracts"
import { toDiscountFormValues, toLineFormValues } from "@workspace/contracts"
import { router, Stack } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import { DocumentForm } from "@/components/documents/document-form"
import { useOnline } from "@/components/nav/offline-banner"
import {
  BottomActionBar,
  Button,
  confirm,
  ErrorState,
  KeyboardAvoid,
  SkeletonRows,
  Text,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useClient } from "@/features/clients"
import { useDashboard } from "@/features/dashboard"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useDiscardGuard } from "@/hooks/use-discard-guard"
import { useTheme } from "@/hooks/use-theme"
import { errorMessage } from "@/lib/api"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { type DocumentBody, documentPayload } from "@/lib/document-payload"
import {
  type DocumentDraft,
  type DocumentKind,
  useDocumentDraft,
} from "@/stores/document-draft"

/** What the editor reads from a saved invoice or quote. */
export type EditableDocument = {
  id: string
  status: string
  clientId: string
  clientName: string
  currency: string
  title: string | null
  issueDate: string
  /** Due date or valid until. */
  endDate: string | null
  notes: string | null
  terms: string | null
  lines: LineItem[]
  discount: Discount | null
  /** Quotes: deposit due on acceptance. */
  deposit?: Discount | null
}

function draftOf(
  kind: DocumentKind,
  d: EditableDocument,
  taxBps: number
): Omit<DocumentDraft, "dirty"> {
  return {
    kind,
    id: d.id,
    clientId: d.clientId,
    clientName: d.clientName,
    currency: d.currency,
    title: d.title ?? "",
    issueDate: d.issueDate,
    endDate: d.endDate ?? "",
    notes: d.notes ?? "",
    terms: d.terms ?? "",
    lines: toLineFormValues(d.lines, d.currency),
    discount: toDiscountFormValues(d.discount, d.currency),
    deposit: toDiscountFormValues(d.deposit, d.currency),
    taxBps,
  }
}

/**
 * Write an invoice or a quote: with `id`, edit that draft; with
 * `clientId`, start one for the client; with neither, pick the client
 * first. Online only (ADR-0020): numbers, defaults and totals are the
 * server's. The screens around it bring the queries and mutations.
 */
export function DocumentEditor({
  kind,
  id,
  clientId,
  existing,
  save,
  saving,
  finish,
  detail,
}: {
  kind: DocumentKind
  id?: string
  clientId?: string
  existing: {
    data: EditableDocument | undefined
    error: Error | null
    isPlaceholderData: boolean
    refetch: () => unknown
  }
  /** Create (no id) or update the draft; resolves with its id. */
  save: (id: string | null, body: DocumentBody) => Promise<{ id: string }>
  saving: boolean
  /** The second button: issue the invoice, or mark the quote as sent. */
  finish: {
    label: string
    confirmTitle: string
    confirmMessage: string
    confirmLabel: string
    done: string
    run: (id: string) => Promise<unknown>
    running: boolean
  } | null
  /** The saved document's screen. */
  detail: "/invoice/[id]" | "/quote/[id]"
}) {
  const t = useTheme()
  const online = useOnline()
  const profile = useWorkspaceProfile()
  // The workspace's today, so a new document shows its issue date.
  const today = useDashboard().data?.today ?? ""
  const client = useClient(clientId)
  const draft = useDocumentDraft((s) => s.draft)
  const start = useDocumentDraft((s) => s.start)
  const reset = useDocumentDraft((s) => s.reset)
  const [problem, setProblem] = React.useState<string | null>(null)
  const { leave } = useDiscardGuard(Boolean(draft?.dirty))
  const busy = saving || Boolean(finish?.running)
  const noun = kind === "invoice" ? "invoice" : "quote"

  // Start the draft once what it needs has loaded; clear it on the way out.
  const [started, setStarted] = React.useState(false)
  const taxBps = profile.data?.defaultTaxRateBps
  React.useEffect(() => {
    if (started || taxBps === undefined) return
    if (id) {
      const doc = existing.data
      if (!doc || existing.isPlaceholderData) return
      start(draftOf(kind, doc, taxBps))
    } else {
      if (clientId && !client.data && !client.error) return
      const c = client.data
      start({
        kind,
        id: null,
        clientId: c?.id ?? null,
        clientName: c?.name ?? null,
        currency: c?.currency ?? profile.data!.defaultCurrency,
        title: "",
        issueDate: today,
        endDate: "",
        notes: "",
        terms: "",
        lines: [],
        discount: { discountType: "none", discountValue: "" },
        deposit: { discountType: "none", discountValue: "" },
        taxBps,
      })
      if (!c) router.push("/client-pick")
    }
    setStarted(true)
  }, [
    started,
    kind,
    taxBps,
    id,
    clientId,
    existing.data,
    existing.isPlaceholderData,
    client.data,
    client.error,
    profile.data,
    today,
    start,
  ])
  React.useEffect(() => reset, [reset])

  const submit = async (andFinish: boolean) => {
    if (!draft) return
    const p = documentPayload(draft)
    if (!p.ok) {
      setProblem(p.problem)
      return
    }
    setProblem(null)
    if (andFinish && finish) {
      const ok = await confirm({
        title: finish.confirmTitle,
        message: finish.confirmMessage,
        confirmLabel: finish.confirmLabel,
      })
      if (!ok) return
    }
    try {
      const saved = await save(draft.id, p.body)
      if (andFinish && finish) await finish.run(saved.id)
      toast.success(andFinish && finish ? finish.done : "Draft saved")
      leave(() => {
        if (draft.id) router.back()
        else router.replace({ pathname: detail, params: { id: saved.id } })
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const loadError = id ? existing.error : null
  const locked = id && existing.data && existing.data.status !== "draft"

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen options={{ title: id ? `Edit ${noun}` : `New ${noun}` }} />
      {loadError ? (
        <View style={styles.pad}>
          <ErrorState
            error={loadError}
            onRetry={() => void existing.refetch()}
          />
        </View>
      ) : locked ? (
        <View style={styles.pad}>
          <Text variant="body">
            {kind === "invoice"
              ? "This invoice is issued, so it can't be edited. Void it or add a credit note on the web."
              : "This quote has been sent, so it can't be edited. Duplicate it to change it."}
          </Text>
        </View>
      ) : !draft || !started ? (
        <View style={styles.pad}>
          <SkeletonRows rows={5} />
        </View>
      ) : (
        <KeyboardAvoid>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
          >
            <DocumentForm draft={draft} />
            {problem ? (
              <Text variant="callout" tone="out" accessibilityRole="alert">
                {problem}
              </Text>
            ) : null}
            {!online ? (
              <Text variant="callout" tone="muted">
                You're offline. Saving needs a connection; your changes stay
                here until you're back.
              </Text>
            ) : null}
          </ScrollView>
          <BottomActionBar>
            <Button
              title="Save draft"
              variant={finish ? "secondary" : "primary"}
              loading={saving && !finish?.running}
              disabled={!online || busy}
              onPress={() => void submit(false)}
            />
            {finish ? (
              <Button
                title={finish.label}
                loading={finish.running}
                disabled={!online || busy}
                onPress={() => void submit(true)}
              />
            ) : null}
          </BottomActionBar>
        </KeyboardAvoid>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: Space[4] },
  content: {
    padding: Space[4],
    paddingBottom: Space[8],
    gap: Space[4],
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
})
