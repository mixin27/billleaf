import {
  type Invoice,
  toDiscountFormValues,
  toLineFormValues,
} from "@workspace/contracts"
import {
  router,
  Stack,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
} from "expo-router"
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
import {
  useCreateInvoice,
  useInvoice,
  useIssueInvoice,
  useUpdateInvoice,
} from "@/features/invoices"
import { useCan } from "@/features/me"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { errorMessage } from "@/lib/api"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { documentPayload } from "@/lib/document-payload"
import { type DocumentDraft, useDocumentDraft } from "@/stores/document-draft"

/** The draft as stored for an invoice that's being edited. */
function draftOf(inv: Invoice, taxBps: number): Omit<DocumentDraft, "dirty"> {
  return {
    kind: "invoice",
    id: inv.id,
    clientId: inv.clientId,
    clientName: inv.clientName,
    currency: inv.currency,
    title: inv.title ?? "",
    issueDate: inv.issueDate,
    endDate: inv.dueDate ?? "",
    notes: inv.notes ?? "",
    terms: inv.terms ?? "",
    lines: toLineFormValues(inv.lines, inv.currency),
    discount: toDiscountFormValues(inv.discount, inv.currency),
    taxBps,
  }
}

/**
 * Write an invoice: `?id=` edits a draft, `?clientId=` starts one for a
 * client, and with neither you pick the client first. Online only
 * (ADR-0020): numbers, defaults and totals are the server's.
 */
export default function InvoiceEditScreen() {
  const params = useLocalSearchParams<{ id?: string; clientId?: string }>()
  const t = useTheme()
  const navigation = useNavigation()
  const can = useCan()
  const online = useOnline()
  const profile = useWorkspaceProfile()
  // The workspace's today, so a new invoice shows its issue date.
  const today = useDashboard().data?.today ?? ""
  const existing = useInvoice(params.id ?? "")
  const client = useClient(params.clientId)
  const draft = useDocumentDraft((s) => s.draft)
  const start = useDocumentDraft((s) => s.start)
  const reset = useDocumentDraft((s) => s.reset)
  const create = useCreateInvoice()
  const update = useUpdateInvoice(params.id ?? "")
  const issue = useIssueInvoice()
  const [problem, setProblem] = React.useState<string | null>(null)
  const [leaving, setLeaving] = React.useState(false)
  const saving = create.isPending || update.isPending || issue.isPending

  // Start the draft once what it needs has loaded; clear it on the way out.
  const started = React.useRef(false)
  const taxBps = profile.data?.defaultTaxRateBps
  React.useEffect(() => {
    if (started.current || taxBps === undefined) return
    if (params.id) {
      const inv = existing.data
      if (!inv || existing.isPlaceholderData) return
      start(draftOf(inv, taxBps))
    } else {
      if (params.clientId && !client.data && !client.error) return
      const c = client.data
      start({
        kind: "invoice",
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
        taxBps,
      })
      if (!c) router.push("/client-pick")
    }
    started.current = true
  }, [
    taxBps,
    params.id,
    params.clientId,
    existing.data,
    existing.isPlaceholderData,
    client.data,
    client.error,
    profile.data,
    today,
    start,
  ])
  React.useEffect(() => reset, [reset])

  usePreventRemove(Boolean(draft?.dirty) && !leaving, ({ data }) => {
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

  const save = async (andIssue: boolean) => {
    if (!draft) return
    const p = documentPayload(draft)
    if (!p.ok) {
      setProblem(p.problem)
      return
    }
    setProblem(null)
    if (andIssue) {
      const ok = await confirm({
        title: "Issue this invoice?",
        message: "It gets its number and can't be edited after this.",
        confirmLabel: "Issue",
      })
      if (!ok) return
    }
    try {
      const saved = draft.id
        ? await update.mutateAsync(p.body)
        : await create.mutateAsync(p.body)
      if (andIssue) await issue.mutateAsync(saved.id)
      toast.success(andIssue ? "Invoice issued" : "Draft saved")
      setLeaving(true)
      setTimeout(() => {
        if (draft.id) router.back()
        else
          router.replace({
            pathname: "/invoice/[id]",
            params: { id: saved.id },
          })
      }, 0)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const loadError = params.id ? existing.error : null
  const notDraft =
    params.id && existing.data && existing.data.status !== "draft"

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen
        options={{ title: params.id ? "Edit invoice" : "New invoice" }}
      />
      {loadError ? (
        <View style={styles.pad}>
          <ErrorState
            error={loadError}
            onRetry={() => void existing.refetch()}
          />
        </View>
      ) : notDraft ? (
        <View style={styles.pad}>
          <Text variant="body">
            This invoice is issued, so it can't be edited. Void it or add a
            credit note on the web.
          </Text>
        </View>
      ) : !draft || !started.current ? (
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
                You're offline. Invoices are saved online; your changes stay
                here until you're back.
              </Text>
            ) : null}
          </ScrollView>
          <BottomActionBar>
            <Button
              title="Save draft"
              variant={can("invoice.send") ? "secondary" : "primary"}
              loading={saving && !issue.isPending}
              disabled={!online || saving}
              onPress={() => void save(false)}
            />
            {can("invoice.send") ? (
              <Button
                title="Save and issue"
                loading={issue.isPending}
                disabled={!online || saving}
                onPress={() => void save(true)}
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
